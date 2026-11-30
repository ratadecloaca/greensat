import { useEffect, useMemo, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { MapboxOverlay } from '@deck.gl/mapbox'
import { PathLayer, SolidPolygonLayer } from '@deck.gl/layers'
import { ALTURA_MAX, celdas, type Celda } from './MapView'
import { Logo, Simbolo } from './Logo'
import { VARIABLES, color, gradiente, numero } from '../lib/colors'
import { estiloBase } from '../lib/mapa'
import { cargarDemo } from '../lib/api'
import type { Analisis, Geometry, Pixel, Variable } from '../lib/types'

// ------------------------------------------------------------------ datos de la portada
interface Zona {
  id: string; zona: string; cultivo: string; referencia: string; sistema: string
  geometry: Geometry; pixeles: Pixel[]; centroide: [number, number]; ndvi: number
  agricultor: { nombre: string; iniciales: string; texto: string }
}
interface DatosPortada { fecha: string; zonas: Zona[]; aviso: string }

// ------------------------------------------------------------------ guion de cámara
// t va de 0 (arriba del todo) a 1 (final del recorrido). La cámara está pegada al scroll.
type Cam = { c: [number, number]; z: number; p: number; b: number }
const ESP: [number, number] = [-3.7, 40.1]
const ARA: [number, number] = [-3.5577, 40.0462]
const VAL: [number, number] = [-0.44252, 39.11147]
const JAE: [number, number] = [-3.4075, 37.96903]
const RIO: [number, number] = [-2.80058, 42.53794]
const medio = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

const GUION: [number, Cam][] = [
  [0.0, { c: ESP, z: 5.0, p: 0, b: 0 }],
  [0.06, { c: ESP, z: 5.1, p: 0, b: 0 }],
  [0.16, { c: ARA, z: 12.4, p: 38, b: -12 }],
  [0.25, { c: ARA, z: 16.0, p: 58, b: -28 }],
  [0.34, { c: ARA, z: 16.3, p: 66, b: -6 }],
  [0.45, { c: ARA, z: 16.55, p: 70, b: 24 }],
  [0.55, { c: ARA, z: 16.3, p: 62, b: 52 }],
  [0.59, { c: medio(ARA, VAL), z: 7.0, p: 25, b: 30 }],
  [0.64, { c: VAL, z: 17.0, p: 60, b: 40 }],
  [0.69, { c: VAL, z: 17.25, p: 62, b: 58 }],
  [0.72, { c: medio(VAL, JAE), z: 7.0, p: 25, b: 60 }],
  [0.76, { c: JAE, z: 16.0, p: 58, b: 72 }],
  [0.81, { c: JAE, z: 16.25, p: 62, b: 88 }],
  [0.84, { c: medio(JAE, RIO), z: 6.6, p: 25, b: 95 }],
  [0.88, { c: RIO, z: 17.1, p: 60, b: 100 }],
  [0.925, { c: RIO, z: 17.3, p: 62, b: 115 }],
  [0.97, { c: [-2.6, 40.2], z: 5.5, p: 0, b: 0 }],
  [1.0, { c: [-2.6, 40.2], z: 5.5, p: 0, b: 0 }],
]
const suave = (x: number) => x * x * (3 - 2 * x)
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const tramo = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)))

function camara(t: number, movil: boolean): Cam {
  let i = 0
  while (i < GUION.length - 2 && t > GUION[i + 1][0]) i++
  const [ta, A] = GUION[i], [tb, B] = GUION[i + 1]
  const k = suave(tramo(t, ta, tb))
  return {
    c: [lerp(A.c[0], B.c[0], k), lerp(A.c[1], B.c[1], k)],
    z: lerp(A.z, B.z, k) - (movil ? 0.8 : 0),
    p: lerp(A.p, B.p, k),
    b: lerp(A.b, B.b, k),
  }
}

/** Hueco que dejan las tarjetas: la parcela se desplaza al lado libre de la pantalla. */
function margen(t: number, movil: boolean) {
  const pasos = Math.min(tramo(t, 0.25, 0.29), 1 - tramo(t, 0.555, 0.59))
  const zonas = Math.min(tramo(t, 0.6, 0.63), 1 - tramo(t, 0.925, 0.96))
  const final = tramo(t, 0.935, 0.97) * window.innerHeight * 0.42
  if (movil) return { top: final, bottom: Math.max(pasos, zonas) * window.innerHeight * 0.42, left: 0, right: 0 }
  const w = Math.min(470, window.innerWidth * 0.36)
  return { top: final, bottom: 0, left: pasos * w, right: zonas * w }
}

/** Opacidad de un texto que aparece entre a y b (con fundidos cortos en los bordes). */
const visible = (t: number, a: number, b: number, f = 0.015) =>
  Math.min(tramo(t, a - f, a), 1 - tramo(t, b - f, b))

// Progreso del escaneo de cada zona (0 → 1.35) según el scroll
const ESCANEO: Record<string, [number, number]> = {
  aranjuez: [0.36, 0.46], valencia: [0.6, 0.655], jaen: [0.725, 0.775], rioja: [0.845, 0.895],
}

function altitud(z: number, lat: number) {
  const mpp = (156543.03 * Math.cos((lat * Math.PI) / 180)) / 2 ** z
  const m = mpp * window.innerHeight * 1.5
  return m > 10000 ? `${Math.round(m / 1000).toLocaleString('es-ES')} km` : `${Math.round(m / 10) * 10} m`
}

// ------------------------------------------------------------------ componente
export default function Portada({ onEntrar, onCuenta }: { onEntrar: () => void; onCuenta: () => void }) {
  const caja = useRef<HTMLDivElement>(null)
  const relato = useRef<HTMLDivElement>(null)
  const mapa = useRef<maplibregl.Map | null>(null)
  const capa = useRef<MapboxOverlay | null>(null)
  const marcadores = useRef<maplibregl.Marker[]>([])
  const [t, setT] = useState(0)
  const [datos, setDatos] = useState<DatosPortada | null>(null)
  const [analisis, setAnalisis] = useState<Analisis | null>(null)
  const movil = typeof window !== 'undefined' && window.innerWidth <= 860

  useEffect(() => {
    fetch('./demo/portada.json').then((r) => r.json()).then(setDatos)
    cargarDemo().then(setAnalisis)
  }, [])

  // Mapa fijo de fondo
  useEffect(() => {
    const c0 = camara(0, movil)
    const m = new maplibregl.Map({
      container: caja.current!, style: estiloBase(), center: c0.c, zoom: c0.z, pitch: c0.p, bearing: c0.b,
      interactive: false, maxPitch: 75, attributionControl: { compact: true }, fadeDuration: 0,
    })
    const ov = new MapboxOverlay({ interleaved: true, layers: [] })
    m.addControl(ov as unknown as maplibregl.IControl)
    m.on('load', () => m.getContainer().querySelector('.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show'))
    mapa.current = m
    capa.current = ov
    return () => m.remove()
  }, [])

  // Scroll → t → cámara
  useEffect(() => {
    let raf = 0
    const leer = () => {
      raf = 0
      const r = relato.current!
      const total = r.offsetHeight - window.innerHeight
      const nt = Math.max(0, Math.min(1, -r.getBoundingClientRect().top / total))
      setT(nt)
      const c = camara(nt, movil)
      mapa.current?.jumpTo({ center: c.c, zoom: c.z, pitch: c.p, bearing: c.b, padding: margen(nt, movil) })
    }
    const alScroll = () => { if (!raf) raf = requestAnimationFrame(leer) }
    window.addEventListener('scroll', alScroll, { passive: true })
    window.addEventListener('resize', alScroll)
    leer()
    return () => { window.removeEventListener('scroll', alScroll); window.removeEventListener('resize', alScroll); cancelAnimationFrame(raf) }
  }, [])

  // Marcadores de agricultores (vista final de España)
  useEffect(() => {
    const m = mapa.current
    if (!m || !datos) return
    marcadores.current = datos.zonas.map((z) => {
      const el = document.createElement('div')
      el.className = 'marcador'
      el.textContent = z.agricultor.iniciales
      el.title = `${z.agricultor.nombre} · ${z.zona}`
      return new maplibregl.Marker({ element: el }).setLngLat(z.centroide).setOpacity('0').addTo(m)
    })
    return () => marcadores.current.forEach((mk) => mk.remove())
  }, [datos])
  useEffect(() => {
    const o = String(visible(t, 0.955, 1.2))
    marcadores.current.forEach((mk) => mk.setOpacity(o, o))
  }, [t, datos])

  // Celdas de cada zona (se calculan una vez)
  const zonas = useMemo(() => (datos?.zonas ?? []).map((z) => ({ z, celdas: celdas(z.pixeles) })), [datos])

  // Capas deck.gl según t
  useEffect(() => {
    if (!capa.current || !zonas.length) return
    const layers: any[] = []
    const comparar = t > 0.475 && t < 0.57 // paso 3: frente a las vecinas
    for (const { z, celdas: cs } of zonas) {
      const [a, b] = ESCANEO[z.id]
      const prog = tramo(t, a, b) * 1.35
      const anillo = z.geometry.coordinates[0] as number[][]
      layers.push(new PathLayer({
        id: `borde-${z.id}`, data: [{ path: anillo }], getPath: (d: any) => d.path,
        getColor: [255, 250, 235, 235], getWidth: 2, widthUnits: 'pixels', jointRounded: true,
      }))
      if (prog <= 0) continue
      const usaAnalisis = z.id === 'aranjuez' && analisis && comparar
      const vC = VARIABLES[(usaAnalisis ? 'vecinas' : 'ndvi') as Variable]
      const vA = VARIABLES[(usaAnalisis ? 'maximo' : 'ndvi') as Variable]
      const crecer = (o: number) => { const k = Math.max(0, Math.min(1, (prog - o) / 0.28)); return 1 - (1 - k) ** 3 }
      layers.push(new SolidPolygonLayer<Celda>({
        id: `col-${z.id}`, data: cs, extruded: true,
        getPolygon: (d) => d.pol as any,
        getElevation: (d) => vA.altura(vA.valor(d.px, analisis!)) * ALTURA_MAX * crecer(d.orden) + 0.5,
        getFillColor: (d) => [...color(vC.rampa, vC.valor(d.px, analisis!)), Math.round(240 * crecer(d.orden))] as any,
        material: { ambient: 0.62, diffuse: 0.55, shininess: 24, specularColor: [255, 255, 240] },
        updateTriggers: { getElevation: [prog, usaAnalisis], getFillColor: [prog, usaAnalisis] },
        transitions: { getFillColor: 600, getElevation: 600 },
      }))
      if (prog < 1.1) {
        // línea de escaneo
        const c = z.centroide, k = Math.cos((c[1] * Math.PI) / 180)
        const proy = cs.map((q) => q.px.lon * k + q.px.lat)
        const mn = Math.min(...proy), mx = Math.max(...proy)
        const s = mn + (mx - mn) * Math.min(1, prog)
        const t0 = (s - (c[0] * k + c[1])) / (k * k + 1)
        const p = [c[0] + t0 * k, c[1] + t0], n = Math.hypot(1, k), L = (mx - mn) * 0.75
        const linea = [[p[0] - L / n, p[1] + (L * k) / n, 3], [p[0] + L / n, p[1] - (L * k) / n, 3]]
        layers.push(
          new PathLayer({ id: `sh-${z.id}`, data: [{ path: linea }], getPath: (d: any) => d.path, getColor: [227, 178, 60, 70], getWidth: 26, widthUnits: 'pixels' }),
          new PathLayer({ id: `s-${z.id}`, data: [{ path: linea }], getPath: (d: any) => d.path, getColor: [255, 244, 214, 250], getWidth: 2.5, widthUnits: 'pixels' }),
        )
      }
    }
    capa.current.setProps({ layers })
  }, [t, zonas, analisis])

  const cam = camara(t, movil)
  const zonaDe = (id: string) => datos?.zonas.find((z) => z.id === id)
  const tarjetas: [string, number, number][] = [['valencia', 0.62, 0.7], ['jaen', 0.745, 0.815], ['rioja', 0.865, 0.93]]

  return (
    <div className="portada">
      <div ref={caja} className="relato__mapa" />
      <div className="relato__velo" style={{ opacity: Math.max(1 - tramo(t, 0.05, 0.13), 0.55 * tramo(t, 0.93, 0.98)) }} />

      <nav className="nav">
        <Logo size={24} inverso />
        <div className="nav__enlaces">
          <button className="boton boton--fantasma" onClick={onCuenta}>Entrar</button>
          <button className="boton boton--oro" onClick={onEntrar}>Abrir el visor</button>
        </div>
      </nav>

      {/* HUD de coordenadas: refuerza la sensación de estar mirando desde el satélite */}
      <div className="hud" aria-hidden="true">
        <span>{Math.abs(cam.c[1]).toFixed(4).replace('.', ',')}° N · {Math.abs(cam.c[0]).toFixed(4).replace('.', ',')}° {cam.c[0] < 0 ? 'O' : 'E'}</span>
        <span>Altitud {altitud(cam.z, cam.c[1])}</span>
      </div>

      <div ref={relato} className="relato">
        {/* 1 · Del espacio a la parcela */}
        <section className="capitulo capitulo--titulo" style={{ opacity: visible(t, -1, 0.085), pointerEvents: t < 0.08 ? 'auto' : 'none' }}>
          <h1>El vigor de tu parcela,<br />visto desde el satélite.</h1>
          <p>Compara tu cultivo con el de tus vecinas y descubre cuánto le queda para llegar a su máximo.</p>
          <div className="acciones">
            <button className="boton boton--oro boton--grande" onClick={onEntrar}>Analizar mi parcela</button>
          </div>
          <span className="desliza">Desliza para descender</span>
        </section>

        <section className="rotulo" style={{ opacity: visible(t, 0.14, 0.27) }}>
          <span className="rotulo__lugar">Vega de Aranjuez · Madrid</span>
          <span className="rotulo__ref">Recinto SIGPAC 28 · 13 · 11 · 14 · 2</span>
        </section>

        {/* 2 · Cómo funciona */}
        {[
          [0.28, 0.36, 'Paso 1 de 3', 'Elige tu parcela', 'Tócala en el mapa o escribe su referencia SIGPAC, la misma de tu declaración de la PAC.'],
          [0.36, 0.475, 'Paso 2 de 3', 'El satélite la escanea', 'Cada cuadrado de 10 × 10 m de Sentinel-2 se levanta como una columna: cuanto más alta y verde, más vigor.'],
          [0.475, 0.565, 'Paso 3 de 3', 'Compárate con tu zona', 'Te decimos cómo vas frente a las parcelas con tu mismo cultivo y cuánto te queda para tu máximo.'],
        ].map(([a, b, eti, tit, txt]) => (
          <section key={tit as string} className="tarjeta tarjeta--izq" style={{ opacity: visible(t, a as number, b as number) }}>
            <span className="tarjeta__eti">{eti}</span>
            <h2>{tit}</h2>
            <p>{txt}</p>
            {tit === 'Compárate con tu zona' && analisis && (
              <div className="tarjeta__datos">
                <div><b>{Math.round(analisis.pct_max_propio ?? 0)} %</b><span>de su máximo</span></div>
                <div><b>{Math.round(analisis.vecinas.percentil ?? 0)} %</b><span>de vecinas superadas</span></div>
                <div className="leyenda"><i style={{ background: gradiente(VARIABLES.vecinas.rampa) }} /><span>Peor</span><span>Mejor que sus vecinas</span></div>
              </div>
            )}
          </section>
        ))}

        {/* 3 · Agrofriends */}
        <section className="tarjeta tarjeta--centro" style={{ opacity: visible(t, 0.565, 0.61) }}>
          <span className="tarjeta__eti">Agrofriends</span>
          <h2>Agricultores como tú, en toda España</h2>
          <p>Mira qué cultivan, cómo van sus campos y síguelos. Tu ubicación siempre aparece aproximada.</p>
        </section>
        {tarjetas.map(([id, a, b]) => {
          const z = zonaDe(id)
          if (!z) return null
          return (
            <section key={id} className="tarjeta tarjeta--der perfil" style={{ opacity: visible(t, a, b) }}>
              <div className="perfil__cab">
                <span className="avatar">{z.agricultor.iniciales}</span>
                <div><b>{z.agricultor.nombre}</b><span>{z.zona}</span></div>
                <button className="boton boton--contorno" onClick={onCuenta} style={{ pointerEvents: visible(t, a, b) > 0.5 ? 'auto' : 'none' }}>Seguir</button>
              </div>
              <p className="perfil__post">“{z.agricultor.texto}”</p>
              <div className="perfil__datos">
                <span>{z.cultivo}</span><span>{z.sistema === 'R' ? 'Regadío' : 'Secano'}</span>
                <span>NDVI <b>{numero(z.ndvi)}</b></span>
              </div>
              <span className="perfil__nota">Agricultor ficticio · parcela real del SIGPAC {z.referencia}</span>
            </section>
          )
        })}

        {/* Final */}
        <section className="capitulo capitulo--final" style={{ opacity: visible(t, 0.95, 1.2), pointerEvents: t > 0.94 ? 'auto' : 'none' }}>
          <h2>Empieza por tu parcela.</h2>
          <p>Gratis, con datos oficiales del SIGPAC y del satélite Sentinel-2.</p>
          <div className="acciones">
            <button className="boton boton--oro boton--grande" onClick={onEntrar}>Analizar mi parcela</button>
            <button className="boton boton--fantasma boton--grande" onClick={onCuenta}>Crear mi cuenta</button>
          </div>
        </section>
      </div>

      <footer className="pie">
        <Simbolo size={30} />
        <p>
          <b>GreenSat</b> · Trabajo académico de Ingeniería GIS, Universidad Politécnica de Madrid.<br />
          {datos?.aviso ?? ''} Recintos y cultivos © FEGA O.A. (CC BY 4.0) · Copernicus Sentinel-2 · Ortofoto PNOA © IGN · Sentinel-2 cloudless © EOX.
        </p>
      </footer>
    </div>
  )
}
