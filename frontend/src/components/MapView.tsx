import { useEffect, useMemo, useRef } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { MapboxOverlay } from '@deck.gl/mapbox'
import { PathLayer, SolidPolygonLayer } from '@deck.gl/layers'
import type { Analisis, Parcela, Pixel, Variable } from '../lib/types'
import { VARIABLES, color } from '../lib/colors'
import { estiloBase } from '../lib/mapa'

export const ALTURA_MAX = 46 // metros de exageración vertical de las columnas
const LADO = 10 // píxel Sentinel-2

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
  // Modo «Buscar» de Agrofriends: avatares de agricultores sobre el mapa
  personas?: PersonaMapa[]
  personaSel?: string | null
  onPersona?: (id: string) => void
  // Orden de cámara: encuadrar varios puntos o centrar en uno (cambia el token para repetir)
  camara?: { token: number; puntos?: [number, number][]; centro?: [number, number]; zoom?: number; pitch?: number; bearing?: number }
}

export interface PersonaMapa { id: string; lon: number; lat: number; nombre: string; iniciales: string; foto_url: string | null; yo?: boolean }

export interface Celda { pol: number[][]; orden: number; px: Pixel }

export function celdas(px: Pixel[]): Celda[] {
  if (!px.length) return []
  const lat0 = px[0].lat
  const dx = (LADO / (111320 * Math.cos((lat0 * Math.PI) / 180))) * 0.42 // medio lado con hueco entre columnas
  const dy = (LADO / 111320) * 0.42
  const proy = px.map((p) => p.lon * Math.cos((lat0 * Math.PI) / 180) + p.lat)
  const min = Math.min(...proy), max = Math.max(...proy)
  return px.map((p, i) => ({
    px: p,
    orden: (proy[i] - min) / (max - min || 1),
    pol: [[p.lon - dx, p.lat - dy], [p.lon + dx, p.lat - dy], [p.lon + dx, p.lat + dy], [p.lon - dx, p.lat + dy]],
  }))
}

export const anillo = (p: Parcela | null): number[][] =>
  !p ? [] : p.geometry.type === 'Polygon' ? p.geometry.coordinates[0] : p.geometry.coordinates[0][0]

export default function MapView(props: Props) {
  const { analisis, parcela, colorVar, alturaVar, progreso, vista3d, cinematica, interactivo = true, inicio } = props
  const caja = useRef<HTMLDivElement>(null)
  const mapa = useRef<maplibregl.Map | null>(null)
  const capa = useRef<MapboxOverlay | null>(null)
  const clickRef = useRef(props.onClick)
  clickRef.current = props.onClick
  const zoomRef = useRef(props.onZoom)
  zoomRef.current = props.onZoom
  const moverRef = useRef(props.onMover)
  moverRef.current = props.onMover
  const personaRef = useRef(props.onPersona)
  personaRef.current = props.onPersona
  const pines = useRef(new Map<string, { marca: maplibregl.Marker; el: HTMLElement }>())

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
      getTooltip: ({ object }: any) =>
        object?.px && {
          html: `<b>${VARIABLES.ndvi.formato(object.px.ndvi)}</b> NDVI` +
            (object.px.ndmi != null ? ` · humedad ${VARIABLES.ndmi.formato(object.px.ndmi)}` : '') +
            '<br><span>Píxel de 10 × 10 m</span>',
          className: 'tooltip-mapa',
          style: { background: '#fbf8f1', color: '#1B2A2F', borderRadius: '10px', padding: '8px 10px', boxShadow: '0 6px 20px rgba(27,42,47,.18)' },
        },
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
  const borde = anillo(analisis?.parcela ?? parcela)

  useEffect(() => {
    if (!capa.current) return
    const vC = VARIABLES[colorVar], vA = VARIABLES[alturaVar]
    const a = analisis
    const crecer = (orden: number) => {
      const t = Math.max(0, Math.min(1, (progreso - orden) / 0.28))
      return 1 - (1 - t) ** 3
    }
    const layers: any[] = []

    if (props.recintos?.length) {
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
        const min = Math.min(...proy), max = Math.max(...proy)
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
  }, [analisis, lista, borde, colorVar, alturaVar, progreso, vista3d, props.recintos])

  // ------------------------------------------------------------- personas (modo Buscar)
  useEffect(() => {
    const m = mapa.current
    if (!m) return
    pines.current.forEach(({ marca }) => marca.remove())
    pines.current.clear()
    if (!props.personas?.length) return
    // Varias personas en el mismo municipio se reparten en corro alrededor del punto
    const grupos = new Map<string, PersonaMapa[]>()
    props.personas.forEach((p) => { const k = `${p.lon.toFixed(2)},${p.lat.toFixed(2)}`; grupos.set(k, [...(grupos.get(k) ?? []), p]) })
    grupos.forEach((g) => g.forEach((p, i) => {
      const el = document.createElement('button')
      el.className = `pin ${p.yo ? 'pin--yo' : ''}`
      el.setAttribute('aria-label', p.yo ? 'Tu municipio' : p.nombre)
      el.innerHTML = '<span class="pin__cara"></span><span class="pin__punta"></span>'
      const cara = el.firstChild as HTMLElement
      if (p.foto_url) { const img = document.createElement('img'); img.src = p.foto_url; img.alt = ''; cara.appendChild(img) }
      else cara.textContent = p.yo ? 'Tú' : p.iniciales
      if (!p.yo) el.onclick = (e) => { e.stopPropagation(); personaRef.current?.(p.id) }
      const ang = (2 * Math.PI * i) / g.length - Math.PI / 2
      const r = g.length > 1 ? 30 : 0
      const marca = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [r * Math.cos(ang), r * Math.sin(ang)] })
        .setLngLat([p.lon, p.lat]).addTo(m)
      pines.current.set(p.id, { marca, el })
    }))
  }, [props.personas])

  useEffect(() => {
    pines.current.forEach(({ el }, id) => el.classList.toggle('pin--sel', id === props.personaSel))
  }, [props.personaSel, props.personas])

  useEffect(() => {
    const m = mapa.current, c = props.camara
    if (!m || !c) return
    const padding = props.margen?.() ?? { top: 60, bottom: 40, left: 40, right: 40 }
    if (c.puntos?.length) {
      const b = new maplibregl.LngLatBounds(c.puntos[0], c.puntos[0])
      c.puntos.forEach((p) => b.extend(p))
      m.fitBounds(b, { padding: { top: padding.top + 70, bottom: padding.bottom + 50, left: padding.left + 50, right: padding.right + 50 },
        maxZoom: 11.5, pitch: 0, bearing: 0, duration: 1800 })
    } else if (c.centro) {
      m.flyTo({ center: c.centro, zoom: c.zoom ?? 12, pitch: c.pitch ?? 0, bearing: c.bearing ?? 0, padding, duration: 1400, essential: true })
    }
  }, [props.camara?.token])

  return <div ref={caja} className="mapa" />
}
