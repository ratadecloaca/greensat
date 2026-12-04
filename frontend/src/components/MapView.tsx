import { useEffect, useMemo, useRef } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { MapboxOverlay } from '@deck.gl/mapbox'
import { GeoJsonLayer, PathLayer, SolidPolygonLayer } from '@deck.gl/layers'
import type { AlturaPot, Analisis, ColorPot, Parcela, ParcelaCat, Pixel, PixelPot, Potencial, Variable } from '../lib/types'
import { VARIABLES, color, rangoNdvi } from '../lib/colors'
import { estiloBase } from '../lib/mapa'
import { COLOR_ESTADO, GRIS_SIN_MODELO, RAMPA_VERDE, RAMPA_ZONAS, type InfoCultivo } from '../lib/capas'

export const ALTURA_MAX = 46 // metros de exageración vertical de las columnas
const LADO = 10 // píxel Sentinel-2
// Capas planas del diagnóstico: se pintan en el orden de la lista, sin pelearse por la profundidad
const PLANO = { depthCompare: 'always', depthWriteEnabled: false } as any

interface Props {
  analisis: Analisis | null
  parcela: Parcela | null
  colorVar: Variable
  alturaVar: Variable
  progreso: number // 0 → 1.35: animación de escaneo
  vista3d: boolean
  cinematica?: boolean // giro lento de cámara (portada)
  interactivo?: boolean
  inicio?: { centro: [number, number]; zoom: number }
  // Hueco que dejan los paneles: la parcela se centra en la parte visible del mapa
  margen?: () => { top: number; bottom: number; left: number; right: number }
  onClick?: (lon: number, lat: number) => void
  onZoom?: (zoom: number) => void
  // Lindes de los recintos SIGPAC de la zona visible (modo real)
  recintos?: { ref: string; anillo: number[][] }[]
  onMover?: (bbox: [number, number, number, number], zoom: number) => void
  // Mi explotación: parcelas del Catastro de la vista, las elegidas y su análisis
  catastro?: ParcelaCat[]
  explotacion?: ParcelaCat[]
  anadiendo?: boolean
  potencial?: Potencial | null
  colorPot?: ColorPot
  alturaPot?: AlturaPot
  cultivos?: Map<number, InfoCultivo>
  enfocar?: { ref: string; n: number } | null
}

export interface Celda<P = Pixel> { pol: number[][]; orden: number; px: P }

const n2 = (v: number) => v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
function tooltip({ object }: any) {
  if (!object) return null
  let html = ''
  if (object.refcat) {
    const c = object as ParcelaCat
    const ha = (c.area_m2 / 10000).toLocaleString('es-ES', { maximumFractionDigits: 2 })
    html = `<b>${c.refcat}</b><br><span>${c.tipo === 'rustica' ? 'Rústica' : 'Urbana'} · ${ha} ha</span><br>` +
      (c.estado === 'urbano' ? 'Suelo urbano · sin uso agrícola en el SIGPAC'
        : c.estado === 'declarado' ? `Cultivo declarado en SIGPAC: ${c.cultivos.join(', ')}`
          : 'Sin cultivo declarado en el SIGPAC')
  } else if (object.properties?.clase_nombre) {
    const z = object.properties
    html = `<b>Zona de mejora · brecha ${Math.round(z.brecha_media)} %</b><br>${n2(z.ha)} ha · NDVI ${n2(z.ndvi_medio)} de ${n2(z.potencial_medio)} posible`
  } else if (object.px?.potencial != null) {
    const p = object.px as PixelPot & { cultivo?: string }
    html = (p.cultivo ? `<b>${p.cultivo}</b><br>` : '') + `<b>Brecha ${Math.round(p.brecha)} %</b><br>NDVI de verano ${n2(p.ndvi_medio)} · potencial ${n2(p.potencial)}` +
      `<br><span>Pendiente ${p.pendiente.toLocaleString('es-ES')}° · ${Math.round(p.altitud)} m</span>`
  } else if (object.px) {
    html = `<b>${VARIABLES.ndvi.formato(object.px.ndvi)}</b> NDVI` +
      (object.px.ndmi != null ? ` · humedad ${VARIABLES.ndmi.formato(object.px.ndmi)}` : '') + '<br><span>Píxel de 10 × 10 m</span>'
  } else return null
  return { html, className: 'tooltip-mapa',
    style: { background: '#fbf8f1', color: '#1B2A2F', borderRadius: '10px', padding: '8px 10px', boxShadow: '0 6px 20px rgba(27,42,47,.18)' } }
}

export function celdas<P extends { lon: number; lat: number } = Pixel>(px: P[]): Celda<P>[] {
  if (!px.length) return []
  const lat0 = px[0].lat
  const dx = (LADO / (111320 * Math.cos((lat0 * Math.PI) / 180))) * 0.42 // medio lado con hueco entre columnas
  const dy = (LADO / 111320) * 0.42
  const proy = px.map((p) => p.lon * Math.cos((lat0 * Math.PI) / 180) + p.lat)
  let min = Infinity, max = -Infinity
  for (const v of proy) { if (v < min) min = v; if (v > max) max = v }
  return px.map((p, i) => ({
    px: p,
    orden: (proy[i] - min) / (max - min || 1),
    pol: [[p.lon - dx, p.lat - dy], [p.lon + dx, p.lat - dy], [p.lon + dx, p.lat + dy], [p.lon - dx, p.lat + dy]],
  }))
}

/** Línea luminosa que barre los píxeles mientras crecen las columnas (la «pasada»). */
function escaneo(lista: Celda<{ lon: number; lat: number }>[], progreso: number): any[] {
  if (!(progreso > 0 && progreso < 1.15) || !lista.length) return []
  let sx = 0, sy = 0
  for (const c of lista) { sx += c.px.lon; sy += c.px.lat }
  const c0 = [sx / lista.length, sy / lista.length]
  const k = Math.cos((c0[1] * Math.PI) / 180)
  let min = Infinity, max = -Infinity, w = 0
  for (const c of lista) {
    const v = c.px.lon * k + c.px.lat
    if (v < min) min = v; if (v > max) max = v
    w = Math.max(w, Math.abs(c.px.lon - c0[0]) * k, Math.abs(c.px.lat - c0[1]))
  }
  const s = min + (max - min) * Math.min(1, progreso)
  const largo = Math.max(0.004, w * 1.6)
  // recta lon*k + lat = s  →  dirección perpendicular a (k, 1)
  const t0 = (s - (c0[0] * k + c0[1])) / (k * k + 1)
  const p = [c0[0] + t0 * k, c0[1] + t0]
  const dir = [1 / Math.hypot(1, k), -k / Math.hypot(1, k)]
  const linea = [[p[0] - dir[0] * largo, p[1] - dir[1] * largo, 3], [p[0] + dir[0] * largo, p[1] + dir[1] * largo, 3]]
  return [
    new PathLayer({ id: 'scan-halo', data: [{ path: linea }], getPath: (d: any) => d.path,
      getColor: [190, 255, 170, 70], getWidth: 26, widthUnits: 'pixels', capRounded: true }),
    new PathLayer({ id: 'scan', data: [{ path: linea }], getPath: (d: any) => d.path,
      getColor: [245, 255, 235, 250], getWidth: 2.5, widthUnits: 'pixels', capRounded: true }),
  ]
}

export const anillo = (p: Parcela | null): number[][] =>
  !p ? [] : p.geometry.type === 'Polygon' ? p.geometry.coordinates[0] : p.geometry.coordinates[0][0]

export default function MapView(props: Props) {
  const { analisis, parcela, colorVar, alturaVar, progreso, vista3d, cinematica, interactivo = true, inicio,
    catastro, explotacion, anadiendo = false, potencial, colorPot = 'cultivo', alturaPot = 'actual', cultivos, enfocar } = props
  const caja = useRef<HTMLDivElement>(null)
  const mapa = useRef<maplibregl.Map | null>(null)
  const capa = useRef<MapboxOverlay | null>(null)
  const clickRef = useRef(props.onClick)
  clickRef.current = props.onClick
  const zoomRef = useRef(props.onZoom)
  zoomRef.current = props.onZoom
  const moverRef = useRef(props.onMover)
  moverRef.current = props.onMover

  // ------------------------------------------------------------- creación del mapa
  useEffect(() => {
    const m = new maplibregl.Map({
      container: caja.current!,
      style: estiloBase(),
      center: inicio?.centro ?? [-3.5568, 40.0462],
      zoom: inicio?.zoom ?? 15.6,
      pitch: 58,
      bearing: -28,
      maxPitch: 75,
      interactive: interactivo,
      attributionControl: { compact: true },
    })
    const ov = new MapboxOverlay({
      interleaved: true,
      layers: [],
      getCursor: ({ isHovering }: { isHovering: boolean }) => (isHovering ? 'pointer' : 'grab'),
      getTooltip: tooltip,
    })
    m.addControl(ov as unknown as maplibregl.IControl)
    if (interactivo) m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right')
    if (props.margen) m.setPadding(props.margen())
    m.on('load', () => m.getContainer().querySelector('.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show'))
    m.on('click', (e) => clickRef.current?.(e.lngLat.lng, e.lngLat.lat))
    m.on('zoom', () => zoomRef.current?.(m.getZoom()))
    // Zona de ~2,5 × 2,5 km alrededor del centro: con el mapa inclinado los límites de la
    // vista llegan hasta el horizonte y serían demasiado grandes para pedir recintos.
    const avisarMovimiento = () => {
      const c = m.getCenter(), dLat = 0.0115, dLon = dLat / Math.cos((c.lat * Math.PI) / 180)
      moverRef.current?.([c.lng - dLon, c.lat - dLat, c.lng + dLon, c.lat + dLat], m.getZoom())
    }
    m.on('moveend', avisarMovimiento)
    m.once('load', avisarMovimiento)
    mapa.current = m
    capa.current = ov
    return () => m.remove()
  }, [])

  // ------------------------------------------------------------- cámara
  useEffect(() => {
    const m = mapa.current
    const c = analisis?.parcela.centroide
    if (!m || !c || cinematica) return
    m.flyTo({ center: c, zoom: window.innerWidth <= 860 ? 15.5 : 16.25, pitch: vista3d ? 60 : 0, bearing: vista3d ? -30 : 0, duration: 2200, essential: true,
      padding: props.margen?.() })
  }, [analisis?.parcela.referencia_texto])

  useEffect(() => {
    const m = mapa.current
    if (!m || cinematica) return
    m.easeTo({ pitch: vista3d ? 60 : 0, bearing: vista3d ? -30 : 0, duration: 900 })
  }, [vista3d])

  // Potencial: encuadra todas las parcelas calculadas
  useEffect(() => {
    const m = mapa.current
    if (!m || !potencial?.parcelas.length) return
    let [x0, y0, x1, y1] = [180, 90, -180, -90]
    for (const p of potencial.parcelas) {
      if (!p.geometry) continue
      for (const [x, y] of anillo(p as Parcela)) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
    }
    if (x0 > x1) return
    if (props.margen) m.setPadding(props.margen())
    m.fitBounds([[x0, y0], [x1, y1]], { padding: 30, pitch: vista3d ? 55 : 0, bearing: vista3d ? -30 : 0, maxZoom: 16.8, duration: 1800 })
  }, [potencial])

  // Lista o tabla: al pulsar una parcela (referencia catastral o recinto SIGPAC), el mapa va a ella
  useEffect(() => {
    const m = mapa.current
    if (!m || !enfocar) return
    let an: number[][] | undefined = explotacion?.find((q) => q.refcat === enfocar.ref)?.anillos.flat()
    if (!an) {
      const p = potencial?.parcelas.find((q) => q.referencia_texto === enfocar.ref)
      if (p?.geometry) an = anillo(p as Parcela)
    }
    if (!an?.length) return
    let [x0, y0, x1, y1] = [180, 90, -180, -90]
    for (const [x, y] of an) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
    if (props.margen) m.setPadding(props.margen())
    m.fitBounds([[x0, y0], [x1, y1]], { padding: 60, maxZoom: 17.3, duration: 1200 })
  }, [enfocar])

  useEffect(() => {
    if (!cinematica) return
    let raf = 0
    const reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const giro = () => {
      const m = mapa.current
      if (m && !reducido) m.setBearing(m.getBearing() + 0.035)
      raf = requestAnimationFrame(giro)
    }
    raf = requestAnimationFrame(giro)
    return () => cancelAnimationFrame(raf)
  }, [cinematica])

  // ------------------------------------------------------------- capas deck.gl
  const lista = useMemo(() => celdas(analisis?.pixeles ?? []), [analisis])
  const borde = useMemo(() => anillo(analisis?.parcela ?? parcela), [analisis, parcela])
  // Píxeles del análisis como columnas («rectángulos») con el cultivo de su recinto
  const listaPot = useMemo(() => {
    if (!potencial) return []
    const prodParcela = potencial.parcelas.map((p) => {
      const g = p.potencial.grupo != null ? potencial.grupos[p.potencial.grupo] : undefined
      return g?.producto ?? Number(p.propiedades?.parc_producto)
    })
    return celdas(potencial.pixeles.map((px) => {
      const prod = prodParcela[px.p]
      return { ...px, producto: prod, cultivo: cultivos?.get(prod)?.nombre }
    }))
  }, [potencial, cultivos])
  const polCat = useMemo(() => (catastro ?? []).flatMap((c) => c.anillos.map((an) => ({ c, an }))), [catastro])
  const elegidas = useMemo(() => new Set((explotacion ?? []).map((c) => c.refcat)), [explotacion])
  const polElegidas = useMemo(() => (explotacion ?? []).flatMap((c) => c.anillos.map((an) => ({ c, an }))), [explotacion])
  const rango = useMemo(() => rangoNdvi(potencial?.pixeles ?? []), [potencial])

  useEffect(() => {
    if (!capa.current) return
    const vC = VARIABLES[colorVar], vA = VARIABLES[alturaVar]
    const a = analisis
    const crecer = (orden: number) => {
      const t = Math.max(0, Math.min(1, (progreso - orden) / 0.28))
      return 1 - (1 - t) ** 3
    }
    const layers: any[] = []

    // ---- Mi explotación: todas las parcelas del Catastro; las elegidas, con su análisis en columnas
    if (polCat.length) {
      layers.push(new SolidPolygonLayer<{ c: ParcelaCat; an: number[][] }>({
        id: 'catastro', data: polCat, getPolygon: (d) => d.an as any, pickable: true, parameters: PLANO,
        autoHighlight: true, highlightColor: anadiendo ? [255, 236, 170, 120] : [255, 255, 255, 60],
        getFillColor: (d) => {
          if (elegidas.has(d.c.refcat)) return potencial ? [255, 255, 255, 18] : [255, 236, 170, 70]
          return [...COLOR_ESTADO[d.c.estado], d.c.estado === 'urbano' ? 95 : d.c.estado === 'sin_declarar' ? 40 : 10] as any
        },
        updateTriggers: { getFillColor: [elegidas, !!potencial] },
      }))
      layers.push(new PathLayer<{ c: ParcelaCat; an: number[][] }>({
        id: 'catastro-borde', data: polCat, getPath: (d) => d.an as any, parameters: PLANO,
        getColor: [255, 255, 255, 120], getWidth: 1, widthUnits: 'pixels',
      }))
    }
    if (polElegidas.length) {
      layers.push(new PathLayer<{ c: ParcelaCat; an: number[][] }>({
        id: 'mis-halo', data: polElegidas, getPath: (d) => d.an as any, parameters: PLANO,
        getColor: [20, 30, 30, 120], getWidth: 6, widthUnits: 'pixels', jointRounded: true,
      }))
      layers.push(new PathLayer<{ c: ParcelaCat; an: number[][] }>({
        id: 'mis-borde', data: polElegidas, getPath: (d) => d.an as any, parameters: PLANO,
        getColor: [255, 222, 120, 255], getWidth: 2.4, widthUnits: 'pixels', jointRounded: true,
      }))
    }
    if (potencial && listaPot.length) {
      const [lo, hi] = rango
      const verde = RAMPA_VERDE(lo, hi)
      const norm = (v: number) => Math.max(0, Math.min(1, (v - lo) / (hi - lo || 0.1)))
      const altura = (p: PixelPot) => alturaPot === 'brecha' ? Math.min(1, p.brecha / 65)
        : alturaPot === 'potencial' ? norm(p.potencial) : norm(p.ndvi_medio)
      const rgb = (p: PixelPot & { producto?: number }): number[] => colorPot === 'cultivo'
        ? (p.producto != null ? cultivos?.get(p.producto)?.color : undefined) ?? GRIS_SIN_MODELO
        : colorPot === 'brecha' ? color(RAMPA_ZONAS, p.brecha)
          : colorPot === 'potencial' ? color(verde, p.potencial) : color(verde, p.ndvi_medio)
      const en3d = alturaPot !== 'plano'
      if (colorPot === 'zonas') {
        layers.push(new GeoJsonLayer({
          id: 'zonas', data: potencial.zonas as any, pickable: true, filled: true, stroked: true,
          extruded: en3d, getElevation: (f: any) => (en3d ? Math.min(1, f.properties.brecha_media / 65) * ALTURA_MAX * crecer(0) + 1 : 0),
          getFillColor: (f: any) => [...color(RAMPA_ZONAS, f.properties.brecha_media), Math.round(235 * crecer(0))] as any,
          getLineColor: [255, 255, 255, 200], getLineWidth: 1, lineWidthUnits: 'pixels',
          material: { ambient: 0.62, diffuse: 0.55, shininess: 24, specularColor: [255, 255, 240] },
          updateTriggers: { getFillColor: [progreso], getElevation: [progreso, alturaPot] },
        }))
      } else {
        layers.push(new SolidPolygonLayer<Celda<PixelPot & { producto?: number }>>({
          id: 'columnas-pot', data: listaPot, extruded: en3d, pickable: true, getPolygon: (d) => d.pol as any,
          getElevation: (d) => (altura(d.px) * 0.9 + 0.1) * ALTURA_MAX * crecer(d.orden) + 0.6,
          getFillColor: (d) => [...rgb(d.px), Math.round(240 * crecer(d.orden))] as any,
          material: { ambient: 0.62, diffuse: 0.55, shininess: 24, specularColor: [255, 255, 240] },
          updateTriggers: { getElevation: [progreso, alturaPot, lo, hi], getFillColor: [progreso, colorPot, cultivos, lo, hi] },
        }))
      }
      layers.push(...escaneo(listaPot, progreso))
    }

    if (props.recintos?.length) {
      // relleno casi invisible que se ilumina al pasar el ratón: se ve qué parcela se va a elegir
      layers.push(new SolidPolygonLayer({
        id: 'recintos-relleno', data: props.recintos, getPolygon: (d: any) => d.anillo, pickable: true,
        getFillColor: [255, 255, 255, 14], autoHighlight: true, highlightColor: [255, 255, 255, 80],
      }))
      layers.push(new PathLayer({
        id: 'recintos', data: props.recintos, getPath: (d: any) => d.anillo,
        getColor: [255, 250, 235, 150], getWidth: 1.2, widthUnits: 'pixels', pickable: true,
        autoHighlight: true, highlightColor: [227, 178, 60, 255],
      }))
    }
    if (borde.length) {
      layers.push(
        new SolidPolygonLayer({
          id: 'parcela-relleno', data: [{ pol: borde }], getPolygon: (d: any) => d.pol,
          getFillColor: [255, 255, 255, a ? 26 : 60],
        }),
        new PathLayer({
          id: 'parcela-halo', data: [{ path: borde }], getPath: (d: any) => d.path,
          getColor: [255, 255, 255, 90], getWidth: 9, widthUnits: 'pixels', jointRounded: true,
        }),
        new PathLayer({
          id: 'parcela-borde', data: [{ path: borde }], getPath: (d: any) => d.path,
          getColor: [255, 255, 255, 245], getWidth: 2.2, widthUnits: 'pixels', jointRounded: true,
        }),
      )
    }

    if (a && lista.length) {
      layers.push(
        new SolidPolygonLayer<Celda>({
          id: 'columnas',
          data: lista,
          extruded: vista3d,
          pickable: true,
          getPolygon: (d) => d.pol as any,
          getElevation: (d) => vA.altura(vA.valor(d.px, a)) * ALTURA_MAX * crecer(d.orden) + 0.6,
          getFillColor: (d) => [...color(vC.rampa, vC.valor(d.px, a)), Math.round(240 * crecer(d.orden))] as any,
          material: { ambient: 0.62, diffuse: 0.55, shininess: 24, specularColor: [255, 255, 240] },
          updateTriggers: { getElevation: [progreso, alturaVar], getFillColor: [progreso, colorVar] },
        }),
      )
      layers.push(...escaneo(lista, progreso))
    }
    capa.current.setProps({ layers })
  }, [analisis, lista, borde, colorVar, alturaVar, progreso, vista3d, props.recintos,
    polCat, polElegidas, elegidas, anadiendo, potencial, listaPot, rango, colorPot, alturaPot, cultivos])

  return <div ref={caja} className="mapa" />
}
