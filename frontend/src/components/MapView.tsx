import { useEffect, useMemo, useRef } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { MapboxOverlay } from '@deck.gl/mapbox'
import { GeoJsonLayer, PathLayer, SolidPolygonLayer, TextLayer } from '@deck.gl/layers'
import type { Analisis, Parcela, Pixel, PixelPot, Potencial, RecintoMapa, Variable } from '../lib/types'
import { VARIABLES, color, rangoNdvi } from '../lib/colors'
import { estiloBase } from '../lib/mapa'
import { CAPAS_INICIO, GRIS_SIN_MODELO, RAMPA_VERDE, RAMPA_ZONAS, centroAnillo, type Capas, type InfoCultivo } from '../lib/capas'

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
  // Modo potencial (motor rápido): recintos coloreados por brecha, selección y resultado
  recintosPot?: RecintoMapa[]
  seleccion?: string[]
  potencial?: Potencial | null
  capas?: Capas
  cultivos?: Map<number, InfoCultivo>
  enfocar?: { ref: string; n: number } | null
}

export interface Celda<P = Pixel> { pol: number[][]; orden: number; px: P }

const n2 = (v: number) => v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
function tooltip({ object }: any) {
  if (!object) return null
  let html = ''
  if (object.properties?.clase_nombre) {
    const z = object.properties
    html = `<b>Zona de mejora · brecha ${Math.round(z.brecha_media)} %</b><br>${n2(z.ha)} ha · NDVI ${n2(z.ndvi_medio)} de ${n2(z.potencial_medio)} posible`
  } else if (object.px?.potencial != null) {
    const p = object.px as PixelPot
    html = `<b>Brecha ${Math.round(p.brecha)} %</b><br>NDVI de verano ${n2(p.ndvi_medio)} · potencial ${n2(p.potencial)}` +
      `<br><span>Pendiente ${p.pendiente.toLocaleString('es-ES')}° · ${Math.round(p.altitud)} m</span>`
  } else if (object.px) {
    html = `<b>${VARIABLES.ndvi.formato(object.px.ndvi)}</b> NDVI` +
      (object.px.ndmi != null ? ` · humedad ${VARIABLES.ndmi.formato(object.px.ndmi)}` : '') + '<br><span>Píxel de 10 × 10 m</span>'
  } else if (object.anillo && 'brecha' in object) {
    html = `<b>${object.cultivo ?? 'Cultivo ' + object.producto}</b><br><span>${object.ref}</span><br>` +
      (object.brecha == null ? 'Sin modelo para este cultivo' : `Brecha media ${Math.round(object.brecha)} % · ${Math.round(object.pct)} % del potencial`)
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

/** Píxeles como ráster: cuadrados de 10 m sin hueco, en el orden de barrido de la animación. */
function rejilla(px: PixelPot[]): Celda<PixelPot>[] {
  return celdas(px).map((c) => {
    const [[x0, y0], [x1, , ], [, y2]] = [c.pol[0], c.pol[1], c.pol[2]]
    const kx = (x1 - x0) * 0.5 / 0.84 * 0.16, ky = (y2 - y0) * 0.5 / 0.84 * 0.16
    return { ...c, pol: [[x0 - kx, y0 - ky], [x1 + kx, y0 - ky], [x1 + kx, y2 + ky], [x0 - kx, y2 + ky]] }
  })
}

export const anillo = (p: Parcela | null): number[][] =>
  !p ? [] : p.geometry.type === 'Polygon' ? p.geometry.coordinates[0] : p.geometry.coordinates[0][0]

export default function MapView(props: Props) {
  const { analisis, parcela, colorVar, alturaVar, progreso, vista3d, cinematica, interactivo = true, inicio,
    recintosPot, seleccion, potencial, capas = CAPAS_INICIO, cultivos, enfocar } = props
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

  // Tabla: al pulsar una fila, el mapa va a esa parcela
  useEffect(() => {
    const m = mapa.current
    if (!m || !enfocar) return
    const p = potencial?.parcelas.find((q) => q.referencia_texto === enfocar.ref)
    const an = p?.geometry ? anillo(p as Parcela) : recintosPot?.find((r) => r.ref === enfocar.ref)?.anillo
    if (!an?.length) return
    let [x0, y0, x1, y1] = [180, 90, -180, -90]
    for (const [x, y] of an) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
    if (props.margen) m.setPadding(props.margen())
    m.fitBounds([[x0, y0], [x1, y1]], { padding: 60, maxZoom: 17.5, duration: 1200 })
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
  const listaPot = useMemo(() => rejilla(potencial?.pixeles ?? []), [potencial])
  const etiquetasZonas = useMemo(() => (potencial?.zonas.features ?? [])
    .filter((f) => f.properties.ha >= 0.08)
    .map((f) => {
      const g = f.geometry as any
      const an = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates.reduce((a: any, b: any) => (b[0].length > a[0].length ? b : a))[0]
      return { pos: centroAnillo(an), texto: `${Math.round(f.properties.brecha_media)} %` }
    }), [potencial])
  const estadoParcela = useMemo(() => new Map((potencial?.parcelas ?? []).map((p) => [p.referencia_texto, p.potencial.estado])), [potencial])
  const rango = useMemo(() => rangoNdvi(potencial?.pixeles ?? []), [potencial])
  const elegidos = useMemo(() => new Set(seleccion ?? []), [seleccion])

  useEffect(() => {
    if (!capa.current) return
    const vC = VARIABLES[colorVar], vA = VARIABLES[alturaVar]
    const a = analisis
    const crecer = (orden: number) => {
      const t = Math.max(0, Math.min(1, (progreso - orden) / 0.28))
      return 1 - (1 - t) ** 3
    }
    const layers: any[] = []

    // ---- modo potencial: capas como en el Experience Builder (se encienden y apagan desde el panel)
    if (recintosPot?.length) {
      const conPot = !!potencial
      const colorRecinto = (d: RecintoMapa): any => {
        const elegido = elegidos.has(d.ref)
        if (conPot && elegido && estadoParcela.get(d.ref) && estadoParcela.get(d.ref) !== 'ok') return [...GRIS_SIN_MODELO, 200]
        if (capas.cultivos) {
          const c = cultivos?.get(d.producto)?.color ?? [150, 150, 150]
          return [...c, elegido ? 215 : conPot ? 70 : 150]
        }
        if (capas.zonas && !conPot) return d.brecha == null ? [...GRIS_SIN_MODELO, 150] : [...color(RAMPA_ZONAS, d.brecha), 200]
        return [255, 255, 255, elegido ? 60 : 18]
      }
      layers.push(new SolidPolygonLayer<RecintoMapa>({
        id: 'recintos-pot', parameters: PLANO, data: recintosPot, getPolygon: (d) => d.anillo as any, pickable: true,
        autoHighlight: true, highlightColor: [255, 255, 255, 110], getFillColor: colorRecinto,
        updateTriggers: { getFillColor: [conPot, capas.cultivos, capas.zonas, seleccion, cultivos, estadoParcela] },
      }))
      layers.push(new PathLayer<RecintoMapa>({
        id: 'recintos-pot-borde', parameters: PLANO, data: recintosPot, getPath: (d) => d.anillo as any,
        getColor: [70, 70, 70, 150], getWidth: 0.8, widthUnits: 'pixels',
      }))
    }
    if (potencial && listaPot.length) {
      const [lo, hi] = rango
      const verde = RAMPA_VERDE(lo, hi)
      const pixel = (id: string, valor: (p: PixelPot) => number, rampa: any) => new SolidPolygonLayer<Celda<PixelPot>>({
        id, data: listaPot, parameters: PLANO, pickable: true, getPolygon: (d) => d.pol as any,
        getFillColor: (d) => [...color(rampa, valor(d.px)), Math.round(245 * crecer(d.orden))] as any,
        updateTriggers: { getFillColor: [progreso, lo, hi] },
      })
      if (capas.actual) layers.push(pixel('pot-actual', (p) => p.ndvi_medio, verde))
      if (capas.potencial) layers.push(pixel('pot-potencial', (p) => p.potencial, verde))
      if (capas.brecha) layers.push(pixel('pot-brecha', (p) => p.brecha, RAMPA_ZONAS))
      if (capas.zonas) {
        layers.push(new GeoJsonLayer({
          id: 'zonas', parameters: PLANO, data: potencial.zonas as any, pickable: true, filled: true, stroked: true,
          getFillColor: (f: any) => [...color(RAMPA_ZONAS, f.properties.brecha_media), Math.round(235 * crecer(0))] as any,
          getLineColor: [255, 255, 255, 200], getLineWidth: 1, lineWidthUnits: 'pixels',
          updateTriggers: { getFillColor: [progreso] },
        }))
        layers.push(new TextLayer({
          id: 'zonas-texto', parameters: PLANO, data: etiquetasZonas, getPosition: (d: any) => d.pos, getText: (d: any) => d.texto,
          getSize: 15, getColor: [30, 30, 30, 255], fontWeight: 700, fontFamily: 'system-ui, sans-serif',
          fontSettings: { sdf: true }, outlineWidth: 3, outlineColor: [255, 255, 255, 230],
          billboard: true, characterSet: '0123456789 %',
        }))
      }
    }
    if (capas.parcelas && recintosPot?.length && elegidos.size) {
      const sel = recintosPot.filter((r) => elegidos.has(r.ref))
      layers.push(new PathLayer<RecintoMapa>({
        id: 'parcelas-halo', parameters: PLANO, data: sel, getPath: (d) => d.anillo as any,
        getColor: [255, 255, 255, 200], getWidth: 5, widthUnits: 'pixels', jointRounded: true,
      }))
      layers.push(new PathLayer<RecintoMapa>({
        id: 'parcelas-cliente', parameters: PLANO, data: sel, getPath: (d) => d.anillo as any,
        getColor: [45, 50, 55, 255], getWidth: 2, widthUnits: 'pixels', jointRounded: true,
      }))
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
      // Línea de escaneo que barre la parcela
      if (progreso > 0 && progreso < 1.15) {
        const lat0 = a.parcela.centroide?.[1] ?? 40
        const k = Math.cos((lat0 * Math.PI) / 180)
        const proy = lista.map((c) => c.px.lon * k + c.px.lat)
        let min = Infinity, max = -Infinity
        for (const v of proy) { if (v < min) min = v; if (v > max) max = v }
        const s = min + (max - min) * Math.min(1, progreso)
        const largo = 0.006
        // recta lon*k + lat = s  →  dirección perpendicular a (k, 1)
        const c0 = a.parcela.centroide!
        const t0 = (s - (c0[0] * k + c0[1])) / (k * k + 1)
        const p = [c0[0] + t0 * k, c0[1] + t0]
        const dir = [1 / Math.hypot(1, k), -k / Math.hypot(1, k)]
        const linea = [[p[0] - dir[0] * largo, p[1] - dir[1] * largo, 3], [p[0] + dir[0] * largo, p[1] + dir[1] * largo, 3]]
        layers.push(
          new PathLayer({ id: 'scan-halo', data: [{ path: linea }], getPath: (d: any) => d.path,
            getColor: [190, 255, 170, 70], getWidth: 26, widthUnits: 'pixels', capRounded: true }),
          new PathLayer({ id: 'scan', data: [{ path: linea }], getPath: (d: any) => d.path,
            getColor: [245, 255, 235, 250], getWidth: 2.5, widthUnits: 'pixels', capRounded: true }),
        )
      }
    }
    capa.current.setProps({ layers })
  }, [analisis, lista, borde, colorVar, alturaVar, progreso, vista3d, props.recintos,
    recintosPot, elegidos, potencial, listaPot, rango, capas, cultivos, etiquetasZonas, estadoParcela])

  return <div ref={caja} className="mapa" />
}
