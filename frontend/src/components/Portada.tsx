import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
import { MapboxOverlay } from '@deck.gl/mapbox'
import { PathLayer, SolidPolygonLayer } from '@deck.gl/layers'
import { ALTURA_MAX, celdas, type Celda } from './MapView'
import { Logo, Simbolo } from './Logo'
import { BotonCuenta } from './Cuenta'
import { VARIABLES, color, gradiente, hex, numero, type RGB } from '../lib/colors'
import { RAMPA_ZONAS } from '../lib/capas'
import { estiloBase } from '../lib/mapa'
import { capasBarrido, lineaBarrido } from '../lib/barrido'
import { Satelite } from '../lib/satelite'
import { cargarDemo } from '../lib/api'
import type { Analisis, Geometry, Pixel, Variable } from '../lib/types'

// ------------------------------------------------------------------ datos de la portada
interface Zona {
  id: string; zona: string; cultivo: string; referencia: string; sistema: string
  geometry: Geometry; pixeles: Pixel[]; centroide: [number, number]; ndvi: number
  agricultor: { nombre: string; iniciales: string; texto: string }
}
interface DatosPortada { fecha: string; zonas: Zona[]; aviso: string }
// Recintos SIGPAC reales alrededor de la parcela de Aranjuez, con su cultivo declarado y la brecha
// que calcula el motor de GreenSat (public/portada/aranjuez_vecindario.json)
interface RecintoVecino { ref: string; producto: number | null; cultivo: string | null; brecha: number | null; pct: number | null; anillo: number[][] }
interface Vecindario { fuente: string; recintos: RecintoVecino[] }

// Paleta de cultivos en armonía con la marca: tonos bien distintos entre sí y de la rampa de zonas
const PALETA_CULTIVOS = ['#e3b23c', '#3fb59c', '#5b8fb0', '#c4673a', '#8e7cc3', '#9bb54a', '#d98fa3'].map(hex)
const COLOR_OTROS: RGB = hex('#bdb39c')
const SIN_DATO: RGB = hex('#9aa3a6')
const ZONA_ALTA = 30 // % de brecha a partir del que una parcela tiene mucho margen (misma clase que el motor)
const nombreCultivo = (c: string | null) => (c ? c.charAt(0).toUpperCase() + c.slice(1).toLowerCase() : 'Sin cultivo')

// ------------------------------------------------------------------ guion de cámara
// t va de 0 (arriba del todo) a 1 (final del recorrido). La cámara está pegada al scroll.
type Cam = { c: [number, number]; z: number; p: number; b: number }
const ESP: [number, number] = [-3.7, 40.1]
const ARA: [number, number] = [-3.5577, 40.0462]
const ESP_FIN: [number, number] = [-2.6, 39.95] // vista final de España con todos los agricultores

// Guion sin viajes bruscos: la cámara baja una vez, se queda casi quieta sobre Aranjuez mientras se
// leen los pasos y sube una sola vez hasta España, donde se presentan los agricultores sin moverse.
const Z_ESP = 5.75 // zoom de referencia de la vista de España (luego se ajusta a cada pantalla)
const GUION: [number, Cam][] = [
  // 1 · del espacio a la parcela
  [0.0, { c: ESP, z: 5.0, p: 0, b: 0 }],
  [0.035, { c: ESP, z: 5.15, p: 0, b: 0 }],
  [0.12, { c: ARA, z: 11.8, p: 30, b: -8 }],
  [0.18, { c: ARA, z: 16.0, p: 58, b: -28 }],
  // 2 · cómo funciona: casi quieta sobre la parcela mientras se leen los pasos y pasa el satélite...
  [0.265, { c: ARA, z: 16.25, p: 64, b: -14 }],
  [0.37, { c: ARA, z: 16.45, p: 68, b: 6 }],
  [0.455, { c: ARA, z: 16.3, p: 64, b: 18 }],
  // ...y se aleja un poco para ver los cultivos y las zonas de mejora de alrededor
  [0.5, { c: ARA, z: 14.25, p: 52, b: 30 }],
  [0.56, { c: ARA, z: 14.3, p: 54, b: 38 }],
  [0.655, { c: ARA, z: 14.2, p: 56, b: 48 }],
  // 3 · Agrofriends: una única subida suave hasta ver toda España, y ahí se queda
  [0.7, { c: ARA, z: 10.6, p: 30, b: 24 }],
  [0.745, { c: ESP_FIN, z: Z_ESP, p: 0, b: 0 }],
  [1.0, { c: ESP_FIN, z: Z_ESP + 0.15, p: 0, b: 0 }],
]
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const tramo = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)))

// Interpolación cúbica monótona (PCHIP): la velocidad de la cámara es continua entre
// fotogramas clave (sin frenazos ni acelerones) y nunca se pasa de un valor clave.
const TS = GUION.map(([t]) => t)
function pchip(ys: number[]) {
  const n = ys.length, h = TS.slice(1).map((t, i) => t - TS[i]), d = h.map((hi, i) => (ys[i + 1] - ys[i]) / hi)
  const m = ys.map((_, i) => {
    if (i === 0) return d[0]
    if (i === n - 1) return d[n - 2]
    if (d[i - 1] * d[i] <= 0) return 0
    const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]
    return (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
  })
  return (t: number) => {
    let i = 0
    while (i < n - 2 && t > TS[i + 1]) i++
    const k = Math.max(0, Math.min(1, (t - TS[i]) / h[i])), k2 = k * k, k3 = k2 * k
    return (2 * k3 - 3 * k2 + 1) * ys[i] + (k3 - 2 * k2 + k) * h[i] * m[i] + (-2 * k3 + 3 * k2) * ys[i + 1] + (k3 - k2) * h[i] * m[i + 1]
  }
}
const CURVAS = {
  lon: pchip(GUION.map(([, c]) => c.c[0])), lat: pchip(GUION.map(([, c]) => c.c[1])),
  z: pchip(GUION.map(([, c]) => c.z)), p: pchip(GUION.map(([, c]) => c.p)), b: pchip(GUION.map(([, c]) => c.b)),
}
// Zoom con el que España entera cabe en la parte libre de la pantalla (depende del tamaño de cada pantalla)
const mercY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
function zoomEspana(movil: boolean) {
  const [o, e, s, n] = [-9.4, 4.4, 35.9, 43.9] // península, Baleares y los agricultores
  // (MapLibre mide el zoom con teselas de 512 px: el mundo entero ocupa 512 · 2^z píxeles)
  const m = margen(1, movil)
  const ancho = pantalla.w - m.left - m.right - 40
  const alto = pantalla.h - m.top - m.bottom - 60
  const zx = Math.log2((ancho * 360) / (512 * (e - o)))
  const zy = Math.log2((alto * 2 * Math.PI) / (512 * (mercY(n) - mercY(s))))
  return Math.max(3.5, Math.min(zx, zy) - 0.05)
}
function camara(t: number, movil: boolean): Cam {
  // en el descenso y sobre Aranjuez, en móvil se aleja un poco; en España, el zoom se ajusta a la pantalla
  const k = tramo(t, 0.665, 0.745), kk = k * k * (3 - 2 * k)
  const z = CURVAS.z(t) - (movil ? 0.8 : 0) * (1 - kk) + (zoomEspana(movil) - Z_ESP) * kk
  return { c: [CURVAS.lon(t), CURVAS.lat(t)], z, p: Math.max(0, CURVAS.p(t)), b: CURVAS.b(t) }
}

// Alto de pantalla ESTABLE. En móviles (iOS y Android) la barra del navegador aparece y desaparece
// al hacer scroll y cambia window.innerHeight unos 60-110 px: si el relato dependiera de ese valor,
// la cámara y los textos darían saltos. Solo se actualiza al girar el dispositivo o al cambiar de
// verdad el tamaño de la ventana.
const pantalla = { w: 0, h: 0 }
function medirPantalla(): boolean {
  const w = window.innerWidth, h = window.innerHeight
  if (w !== pantalla.w || Math.abs(h - pantalla.h) > 160) { pantalla.w = w; pantalla.h = h; return true }
  return false
}
const PANTALLAS_RELATO = 10 // largo total del relato, en pantallas

// El primer capítulo (del espacio a la parcela) ocupa algo más de una pantalla de scroll;
// el resto del relato se reparte por igual en el scroll restante.
const FIN_DESCENSO = 0.18
const PANTALLAS_DESCENSO = 1.2
function scrollAT(px: number, total: number) {
  const a = pantalla.h * PANTALLAS_DESCENSO
  const t = px <= a ? FIN_DESCENSO * (px / a) : FIN_DESCENSO + (1 - FIN_DESCENSO) * ((px - a) / (total - a))
  return Math.max(0, Math.min(1, t))
}
function tAScroll(t: number, total: number) {
  const a = pantalla.h * PANTALLAS_DESCENSO
  return t <= FIN_DESCENSO ? (t / FIN_DESCENSO) * a : a + ((t - FIN_DESCENSO) / (1 - FIN_DESCENSO)) * (total - a)
}

// Capítulos para la guía de progreso
const CAPITULOS: [string, number, number][] = [
  ['Desde el espacio', 0, 0.18], ['Cómo funciona', 0.18, 0.665], ['Agrofriends', 0.665, 0.945], ['Empieza', 0.945, 1],
]

/** Hueco que dejan las tarjetas: la escena se centra en la parte de la pantalla que queda libre. */
function margen(t: number, movil: boolean) {
  const suav = (x: number) => x * x * (3 - 2 * x)
  const izq = suav(Math.min(tramo(t, 0.16, 0.195), 1 - tramo(t, 0.655, 0.7))) // pasos, a la izquierda
  const der = suav(tramo(t, 0.68, 0.73)) // Agrofriends y final, a la derecha (hasta el final, sin cambios)
  // arriba, en la vista de España, se deja libre la franja de la cabecera y la guía
  if (movil) return { top: der * 110, bottom: Math.max(izq, der) * pantalla.h * 0.46, left: 0, right: 0 }
  const borde = Math.max(pantalla.w * 0.04, 18) + 28
  return { top: der * 120, bottom: 0, left: izq * (borde + Math.min(420, pantalla.w - 36)), right: der * (borde + Math.min(440, pantalla.w - 36)) }
}

/**
 * Escena de texto (título, tarjeta, rótulo) visible mientras t está entre a y b.
 * El texto NO depende del scroll de forma continua: o se ve entero o no se ve, y el paso de un
 * estado a otro es una transición CSS con duración fija. Así, pare donde pare la rueda o el dedo,
 * nunca se queda una tarjeta a medio fundir ni a medio desplazar.
 */
function escena(t: number, a: number, b: number, base = 'translate(0, 0)', extra = '') {
  const fase = t < a ? 'antes' : t >= b ? 'despues' : 'activa'
  return {
    activa: fase === 'activa',
    props: {
      className: `escena escena--${fase} ${extra}`,
      style: { ['--base' as string]: base } as CSSProperties,
      'aria-hidden': fase !== 'activa',
    },
  }
}

// Progreso del escaneo de cada zona (0 → 1.35) según el scroll
const ESCANEO: Record<string, [number, number]> = { aranjuez: [0.275, 0.345] }

function altitud(z: number, lat: number) {
  const mpp = (78271.52 * Math.cos((lat * Math.PI) / 180)) / 2 ** z // teselas de 512 px
  const m = mpp * pantalla.h * 1.5
  return m > 10000 ? `${Math.round(m / 1000).toLocaleString('es-ES')} km` : `${Math.round(m / 10) * 10} m`
}

/** Densidad de píxeles del mapa: en móviles con pantallas de 3× se limita para que el relato vaya fluido. */
const densidad = (movil: boolean) => Math.min(window.devicePixelRatio || 1, movil ? 1.75 : 2)

const salidaSuave = (k: number) => 1 - (1 - k) ** 3
const vaiven = (k: number) => 1 - (1 - k) ** 4 // easeOutQuart
/** Subida con un pequeño rebote al final (easeOutBack): las columnas «brotan» al pasar el satélite. */
const brote = (k: number) => { const c1 = 1.45, c3 = c1 + 1; return k <= 0 ? 0 : k >= 1 ? 1 : 1 + c3 * (k - 1) ** 3 + c1 * (k - 1) ** 2 }
// Tarjetas de los agricultores (en la vista de España, sin mover la cámara)
const TARJETAS_AGRO: [string, number, number][] = [['valencia', 0.75, 0.81], ['jaen', 0.815, 0.875], ['rioja', 0.88, 0.94]]

const easeInOutCubic = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2)

/** Cifra que cuenta desde 0 cuando su tarjeta aparece. */
function Cifra({ valor, activa, decimales = 0, sufijo = '' }: { valor: number; activa: boolean; decimales?: number; sufijo?: string }) {
  const [v, setV] = useState(0)
  useEffect(() => {
    if (!activa) { setV(0); return }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(valor); return }
    let raf = 0
    const t0 = performance.now() + 260, dur = 1100
    const f = (ahora: number) => {
      const k = Math.max(0, Math.min(1, (ahora - t0) / dur))
      setV(valor * vaiven(k))
      if (k < 1) raf = requestAnimationFrame(f)
    }
    raf = requestAnimationFrame(f)
    return () => cancelAnimationFrame(raf)
  }, [activa, valor])
  return <>{decimales ? numero(v, decimales) : Math.round(v)}{sufijo}</>
}

// ------------------------------------------------------------------ componente
export default function Portada({ onEntrar, onCuenta }: { onEntrar: () => void; onCuenta: () => void }) {
  const caja = useRef<HTMLDivElement>(null)
  const relato = useRef<HTMLDivElement>(null)
  const mapa = useRef<maplibregl.Map | null>(null)
  const capa = useRef<MapboxOverlay | null>(null)
  const satelite = useRef<Satelite | null>(null)
  const marcadores = useRef<maplibregl.Marker[]>([])
  const tActual = useRef(-1)
  const lenis = useRef<Lenis | null>(null)
  // false durante el primer instante: así la entrada de la portada se anima al cargar
  const [listo, setListo] = useState(false)
  const [t, setT] = useState(0)
  // posición real del scroll (sin inercia): decide qué textos se ven, al instante y sin titubeos
  const [tm, setTm] = useState(0)
  const [alto, setAlto] = useState(() => { medirPantalla(); return pantalla.h })
  const [movil, setMovil] = useState(() => pantalla.w <= 860)
  const movilRef = useRef(movil)
  movilRef.current = movil
  const [datos, setDatos] = useState<DatosPortada | null>(null)
  const [analisis, setAnalisis] = useState<Analisis | null>(null)
  const [vecindario, setVecindario] = useState<Vecindario | null>(null)

  useEffect(() => {
    // Datos de demostración (se generan con «python -m greensat.demo»): si faltan, la portada se ve igual sin ellos
    fetch('./demo/portada.json').then((r) => r.json()).then((d) => { if (Array.isArray(d?.zonas)) setDatos(d) }).catch(() => {})
    cargarDemo().then((a) => { if (a?.parcela) setAnalisis(a) }).catch(() => {})
    fetch('./portada/aranjuez_vecindario.json').then((r) => r.json()).then((v) => { if (Array.isArray(v?.recintos)) setVecindario(v) }).catch(() => {})
  }, [])

  // Mapa fijo de fondo
  useEffect(() => {
    const c0 = camara(0, movilRef.current)
    const m = new maplibregl.Map({
      container: caja.current!, style: estiloBase(), center: c0.c, zoom: c0.z, pitch: c0.p, bearing: c0.b,
      interactive: false, maxPitch: 75, attributionControl: { compact: true }, fadeDuration: 0,
      pixelRatio: densidad(movilRef.current), refreshExpiredTiles: false,
    })
    const ov = new MapboxOverlay({ interleaved: true, layers: [] })
    m.addControl(ov as unknown as maplibregl.IControl)
    m.on('load', () => m.getContainer().querySelector('.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show'))
    mapa.current = m
    capa.current = ov
    satelite.current = new Satelite(m)
    return () => { satelite.current?.quitar(); satelite.current = null; m.remove() }
  }, [])

  // Desplazamiento suave con inercia para rueda y trackpad (Lenis). En pantallas táctiles se deja el
  // scroll nativo del sistema (iOS y Android ya tienen inercia propia), y si la persona tiene activado
  // «reducir movimiento» no se usa.
  useEffect(() => {
    const entrada = window.setTimeout(() => setListo(true), 150)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return () => clearTimeout(entrada)
    const l = new Lenis({
      autoRaf: true, smoothWheel: true, syncTouch: false, lerp: 0.08, wheelMultiplier: 0.9,
      allowNestedScroll: true, anchors: false,
      // los menús y ventanas con scroll propio (acceso, cuenta, listas) se desplazan solos
      prevent: (n) => !!n.closest?.('.modal, .cuenta__menu, .combo__lista, [data-lenis-prevent]'),
    })
    lenis.current = l
    return () => { clearTimeout(entrada); l.destroy(); lenis.current = null }
  }, [])

  // Scroll → t objetivo; la cámara lo persigue con inercia (amortiguación exponencial), así cada golpe
  // de rueda se convierte en un movimiento continuo. Funciona igual con rueda, trackpad, teclado,
  // barra de desplazamiento y dedo (iOS, Android, Windows, macOS, Linux): solo se lee window.scrollY.
  useEffect(() => {
    let raf = 0, previo = performance.now()
    const reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    // En pantallas táctiles el navegador ya aporta inercia: se amortigua menos para no ir a remolque del dedo
    // (con la rueda, Lenis ya suaviza el scroll: aquí basta un amortiguado corto que quite micro-saltos)
    const tau = window.matchMedia('(pointer: coarse)').matches ? 110 : 90
    // Geometría del relato medida una vez (leerla en cada fotograma obligaría a recalcular el diseño)
    let inicio = 0, recorrido = 1
    const medir = () => {
      const r = relato.current
      if (r) { inicio = r.offsetTop; recorrido = Math.max(1, r.offsetHeight - pantalla.h) }
    }
    const paso = (ahora: number) => {
      const meta = scrollAT(window.scrollY - inicio, recorrido)
      // sin recortar demasiado dt: en equipos lentos (fotogramas largos) la cámara no debe quedarse rezagada
      const dt = Math.min(250, Math.max(0, ahora - previo))
      previo = ahora
      let a = tActual.current
      a = a < 0 || reducido ? meta : a + (meta - a) * (1 - Math.exp(-dt / tau))
      if (Math.abs(meta - a) < 0.00004) a = meta
      tActual.current = a
      setT(a)
      setTm(meta)
      const c = camara(a, movilRef.current)
      mapa.current?.jumpTo({ center: c.c, zoom: c.z, pitch: c.p, bearing: c.b, padding: margen(a, movilRef.current) })
      raf = a !== meta ? requestAnimationFrame(paso) : 0
    }
    const despertar = () => { if (!raf) { previo = performance.now(); raf = requestAnimationFrame(paso) } }
    const redimensionar = () => {
      if (medirPantalla()) { setAlto(pantalla.h); setMovil(pantalla.w <= 860) } // el efecto se vuelve a montar con el nuevo alto
      else { medir(); despertar() }
    }
    medir()
    despertar()
    window.addEventListener('scroll', despertar, { passive: true })
    window.addEventListener('resize', redimensionar)
    window.addEventListener('orientationchange', redimensionar)
    window.addEventListener('pageshow', despertar) // volver con «atrás» (caché del navegador)
    return () => {
      window.removeEventListener('scroll', despertar)
      window.removeEventListener('resize', redimensionar)
      window.removeEventListener('orientationchange', redimensionar)
      window.removeEventListener('pageshow', despertar)
      cancelAnimationFrame(raf)
    }
  }, [alto])

  const irA = (x: number) => {
    const r = relato.current!
    const top = r.offsetTop + tAScroll(x, r.offsetHeight - pantalla.h) + 2
    if (lenis.current) lenis.current.scrollTo(top, { duration: 1.9, easing: easeInOutCubic })
    else window.scrollTo({ top, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }

  // Marcadores de agricultores (vista final de España)
  useEffect(() => {
    const m = mapa.current
    if (!m || !datos) return
    marcadores.current = datos.zonas.map((z, i) => {
      // el elemento exterior lo posiciona MapLibre; el interior es el que aparece con un saltito
      const el = document.createElement('div')
      el.className = 'marcador-pin'
      el.title = `${z.agricultor.nombre} · ${z.zona}`
      const cara = document.createElement('span')
      cara.className = 'marcador marcador--portada'
      cara.textContent = z.agricultor.iniciales
      cara.style.transitionDelay = `${180 + i * 120}ms`
      const nombre = document.createElement('span')
      nombre.className = 'marcador__nombre'
      nombre.textContent = z.zona
      el.append(cara, nombre)
      el.dataset.id = z.id
      return new maplibregl.Marker({ element: el }).setLngLat(z.centroide).addTo(m)
    })
    return () => marcadores.current.forEach((mk) => mk.remove())
  }, [datos])
  const pinesVisibles = tm >= 0.73
  const agricultorActivo = TARJETAS_AGRO.find(([, a, b]) => tm >= a && tm < b)?.[0] ?? null
  useEffect(() => {
    marcadores.current.forEach((mk) => {
      const el = mk.getElement()
      el.classList.toggle('marcador-pin--on', pinesVisibles)
      el.classList.toggle('marcador-pin--sel', pinesVisibles && el.dataset.id === agricultorActivo)
    })
  }, [pinesVisibles, agricultorActivo, datos])

  // Celdas de cada zona (se calculan una vez)
  const zonas = useMemo(() => (datos?.zonas ?? []).map((z) => ({ z, celdas: celdas(z.pixeles) })), [datos])

  // Vecindario: color de cultivo (los 7 más frecuentes; el resto, «otros»), color y altura de la brecha,
  // y distancia a la parcela para que todo aparezca en onda desde ella
  const vecinos = useMemo(() => {
    if (!vecindario) return null
    const cuenta = new Map<string, number>()
    for (const r of vecindario.recintos) { const c = nombreCultivo(r.cultivo); cuenta.set(c, (cuenta.get(c) ?? 0) + 1) }
    cuenta.set('Maíz', (cuenta.get('Maíz') ?? 0) + 1) // la parcela del relato (maíz) es un recinto más
    const orden = [...cuenta.entries()].sort((a, b) => b[1] - a[1])
    const colorDe = new Map(orden.map(([c], i) => [c, i < PALETA_CULTIVOS.length ? PALETA_CULTIVOS[i] : COLOR_OTROS]))
    const k = Math.cos((ARA[1] * Math.PI) / 180)
    const lista = vecindario.recintos.map((r) => {
      let sx = 0, sy = 0
      for (const [x, y] of r.anillo) { sx += x; sy += y }
      const cx = sx / r.anillo.length, cy = sy / r.anillo.length
      return { ...r, dist: Math.hypot((cx - ARA[0]) * k, cy - ARA[1]), colorCultivo: colorDe.get(nombreCultivo(r.cultivo))!,
        colorZona: r.brecha == null ? SIN_DATO : color(RAMPA_ZONAS, r.brecha), alto: r.brecha == null ? 0 : Math.min(1, r.brecha / 65) }
    })
    const dmax = Math.max(...lista.map((r) => r.dist), 1e-9)
    lista.forEach((r) => { r.dist /= dmax })
    const conBrecha = lista.filter((r) => r.brecha != null)
    return {
      lista,
      leyenda: orden.slice(0, 6).map(([c, n]) => ({ nombre: c, n, color: colorDe.get(c)! })),
      total: lista.length,
      altas: conBrecha.filter((r) => r.brecha! >= ZONA_ALTA).length,
      media: conBrecha.length ? conBrecha.reduce((s, r) => s + r.brecha!, 0) / conBrecha.length : 0,
    }
  }, [vecindario])
  const colorMaiz = vecinos?.leyenda.find((c) => c.nombre === 'Maíz')?.color ?? PALETA_CULTIVOS[0]

  // Capas deck.gl y mini satélite según t
  useEffect(() => {
    if (!capa.current || !zonas.length) return
    const layers: any[] = []
    const comparar = t > 0.372 && t < 0.46 // paso 3: frente a las vecinas
    // paso 4: cultivos · paso 5: zonas de mejora (con aparición en onda desde la parcela)
    const kCult = tramo(t, 0.465, 0.53), kZona = tramo(t, 0.57, 0.635), salir = 1 - tramo(t, 0.67, 0.705)
    const modo: 'ndvi' | 'vecinas' | 'cultivo' | 'zonas' = t >= 0.565 && t < 0.7 ? 'zonas' : t >= 0.46 && t < 0.7 ? 'cultivo' : comparar ? 'vecinas' : 'ndvi'
    if (vecinos && kCult > 0 && salir > 0) {
      const onda = (k: number, d: number) => { const x = Math.max(0, Math.min(1, (k - d * 0.55) / 0.45)); return x * x * (3 - 2 * x) }
      const mezcla = (a: RGB, b: RGB, k: number) => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * k))
      layers.push(new SolidPolygonLayer({
        id: 'vecindario', data: vecinos.lista, extruded: true, getPolygon: (d: any) => d.anillo,
        getFillColor: (d: any) => [...mezcla(d.colorCultivo, d.colorZona, onda(kZona, d.dist)), Math.round((205 + 35 * kZona) * onda(kCult, d.dist) * salir)] as any,
        getElevation: (d: any) => 1.5 + d.alto * 120 * brote(onda(kZona, d.dist)),
        material: { ambient: 0.6, diffuse: 0.55, shininess: 16, specularColor: [255, 250, 235] },
        updateTriggers: { getFillColor: [kCult, kZona, salir], getElevation: [kZona] },
      }))
      // En el paso de los cultivos la parcela del relato se mimetiza con las demás: plana, del color de su
      // cultivo y con la misma linde fina (sus columnas bajan mientras tanto y vuelven en las zonas de mejora)
      const propia = zonas.find(({ z }) => z.id === 'aranjuez')?.z
      const kPropia = onda(kCult, 0) * (1 - tramo(t, 0.562, 0.59)) * salir
      if (propia && kPropia > 0) {
        layers.push(new SolidPolygonLayer({
          id: 'propia-cultivo', data: [{ pol: propia.geometry.coordinates[0] }], extruded: true, getPolygon: (d: any) => d.pol,
          getFillColor: [...colorMaiz, Math.round(205 * kPropia)] as any, getElevation: 1.5,
          material: { ambient: 0.6, diffuse: 0.55, shininess: 16, specularColor: [255, 250, 235] },
          updateTriggers: { getFillColor: [kPropia, colorMaiz] },
        }))
      }
      layers.push(new PathLayer({
        id: 'vecindario-lindes', data: vecinos.lista, getPath: (d: any) => d.anillo, widthUnits: 'pixels', getWidth: 1,
        getColor: (d: any) => [247, 242, 231, Math.round(150 * onda(kCult, d.dist) * salir * (1 - kZona))] as any,
        updateTriggers: { getColor: [kCult, kZona, salir] }, parameters: { depthCompare: 'always', depthWriteEnabled: false } as any,
      }))
    }
    let pasada: ReturnType<typeof lineaBarrido> = null
    const cam = camara(t, movilRef.current)
    for (const { z, celdas: cs } of zonas) {
      if (!ESCANEO[z.id]) continue // las demás zonas se ven solo como agricultores en el mapa de España
      const [a, b] = ESCANEO[z.id]
      const prog = tramo(t, a, b) * 1.35
      const anillo = z.geometry.coordinates[0] as number[][]
      // Con la cámara muy inclinada, las zonas lejanas caen más allá del horizonte y deck.gl las
      // proyecta como rayas sueltas, y desde muy lejos serían motas: solo se dibuja la zona cercana.
      const cerca = cam.z > 9 && Math.hypot(z.centroide[0] - cam.c[0], z.centroide[1] - cam.c[1]) < 0.5
      if (!cerca) continue
      layers.push(new PathLayer({
        id: `borde-${z.id}`, data: [{ path: anillo }], getPath: (d: any) => d.path,
        getColor: [247, 242, 231, modo === 'cultivo' ? 150 : 235], getWidth: modo === 'cultivo' ? 1 : 2, widthUnits: 'pixels', jointRounded: true,
        updateTriggers: { getColor: [modo] },
        // pegado al suelo: sin prueba de profundidad, si no «pelea» con el mapa y se ve a trazos
        parameters: { depthCompare: 'always', depthWriteEnabled: false } as any,
      }))
      if (prog <= 0) continue
      const usaAnalisis = z.id === 'aranjuez' && analisis && modo !== 'ndvi'
      const vC = VARIABLES[(usaAnalisis && modo === 'vecinas' ? 'vecinas' : 'ndvi') as Variable]
      const vA = VARIABLES[(usaAnalisis && modo === 'vecinas' ? 'maximo' : 'ndvi') as Variable]
      // brecha de cada píxel frente al máximo de la parcela: lo que le falta para llegar (en %)
      const brechaPx = (px: Pixel) => Math.max(0, Math.min(100, 100 * (1 - px.ndvi / (analisis?.maximo_propio ?? 0.85))))
      const colorPx = (px: Pixel): RGB => !usaAnalisis ? color(vC.rampa, vC.valor(px, analisis!))
        : modo === 'zonas' ? color(RAMPA_ZONAS, brechaPx(px)) : modo === 'cultivo' ? colorMaiz : color(vC.rampa, vC.valor(px, analisis!))
      const oculta = usaAnalisis && modo === 'cultivo' // la parcela se ve como un recinto plano más
      const altoPx = (px: Pixel) => oculta ? 0 : usaAnalisis && modo === 'zonas' ? 0.08 + Math.min(1, brechaPx(px) / 45) * 0.92 : vA.altura(vA.valor(px, analisis!))
      const avance = (o: number) => Math.max(0, Math.min(1, (prog - o) / 0.3))
      const crecer = (o: number) => salidaSuave(avance(o))
      // Mientras la pasada avanza las columnas siguen al scroll fotograma a fotograma: sin transiciones,
      // que se reiniciarían en cada fotograma y harían que todo fuera a trompicones.
      const enPasada = prog < 1.35
      layers.push(new SolidPolygonLayer<Celda>({
        id: `col-${z.id}`, data: cs, extruded: true,
        getPolygon: (d) => d.pol as any,
        getElevation: (d) => altoPx(d.px) * ALTURA_MAX * brote(avance(d.orden)) + 0.5,
        getFillColor: (d) => [...colorPx(d.px), oculta ? 0 : Math.round(240 * crecer(d.orden))] as any,
        material: { ambient: 0.62, diffuse: 0.55, shininess: 24, specularColor: [255, 255, 240] },
        updateTriggers: { getElevation: [enPasada ? prog : 1.35, modo, !!usaAnalisis], getFillColor: [enPasada ? prog : 1.35, modo, !!usaAnalisis, colorMaiz] },
        transitions: enPasada ? undefined : { getFillColor: 700, getElevation: 900 },
      }))
      layers.push(...capasBarrido(`b-${z.id}`, cs, z.centroide[1], prog))
      if (prog < 1.02) pasada = lineaBarrido(cs, z.centroide[1], prog) ?? pasada
    }
    capa.current.setProps({ layers })
    satelite.current?.mover(pasada)
  }, [t, zonas, analisis, vecinos, colorMaiz])

  const cam = camara(t, movil)
  const zonaDe = (id: string) => datos?.zonas?.find((z) => z.id === id)
  const T = listo ? tm : -2 // antes de la entrada todo está «por llegar»
  const escaneando = zonas.filter(({ z }) => ESCANEO[z.id]).map(({ z }) => ({ z, p: tramo(t, ...ESCANEO[z.id]) * 1.35 })).find(({ p }) => p > 0 && p < 1.02)
  const titulo = escena(T, -1, 0.065, undefined, 'capitulo capitulo--titulo')
  const der = movil ? undefined : 'translateY(-50%)'
  const final = escena(T, 0.945, 1.2, der, 'tarjeta tarjeta--der tarjeta--cta')

  return (
    <div className={`portada ${listo ? 'portada--lista' : ''}`}>
      <div ref={caja} className="relato__mapa" />
      <div className="relato__velo" style={{ opacity: Math.max(1 - tramo(t, 0.035, 0.12), 0.5 * tramo(t, 0.7, 0.745)) }} />

      <nav className="nav">
        <Logo size={24} inverso />
        <div className="nav__enlaces">
          <BotonCuenta oscuro onAgrofriends={() => { location.hash = 'agrofriends' }} />
          <button className="boton boton--oro" onClick={onEntrar}>Abrir el visor</button>
        </div>
      </nav>

      {/* Guía de progreso: dónde estás en el relato y salto directo a cada capítulo */}
      <nav className="guia" aria-label="Capítulos">
        {CAPITULOS.map(([nombre, a, b]) => {
          const k = tramo(t, a, b)
          const activo = t >= a && (t < b || b === 1)
          return (
            <button key={nombre} className={`guia__cap ${activo ? 'guia__cap--activo' : ''}`} onClick={() => irA(a + 0.001)}>
              <span className="guia__barra"><i style={{ ['--k' as string]: k }} /></span>
              <span className="guia__nombre">{nombre}</span>
            </button>
          )
        })}
      </nav>

      {/* HUD de coordenadas: refuerza la sensación de estar mirando desde el satélite */}
      <div className="hud" aria-hidden="true">
        <span>{Math.abs(cam.c[1]).toFixed(4).replace('.', ',')}° N · {Math.abs(cam.c[0]).toFixed(4).replace('.', ',')}° {cam.c[0] < 0 ? 'O' : 'E'}</span>
        <span>Altitud {altitud(cam.z, cam.c[1])}</span>
        <span className={`hud__estado ${escaneando ? 'hud__estado--on' : ''}`}>
          <i />Sentinel-2 · escaneando {escaneando?.z.pixeles.length ?? 0} píxeles
        </span>
      </div>

      <div ref={relato} className="relato" style={{ height: alto * PANTALLAS_RELATO }}>
        {/* 1 · Del espacio a la parcela */}
        <section {...titulo.props}>
          <h1 className="titular">
            <span className="linea"><span>El vigor de tu parcela,</span></span>
            <span className="linea"><span>visto desde el satélite.</span></span>
          </h1>
          <p>Compara tu cultivo con el de tus vecinas y descubre cuánto le queda para llegar a su máximo.</p>
          <div className="acciones">
            <button className="boton boton--oro boton--grande" onClick={onEntrar} tabIndex={titulo.activa ? 0 : -1}>Analizar mi parcela</button>
          </div>
          <span className="desliza">Desliza para descender</span>
        </section>

        <section {...escena(T, 0.06, 0.185, undefined, 'rotulo').props}>
          <span className="rotulo__lugar">Vega de Aranjuez · Madrid</span>
          <span className="rotulo__ref">Recinto SIGPAC 28 · 13 · 11 · 14 · 2</span>
        </section>

        {/* 2 · Cómo funciona */}
        {([
          [0.19, 0.265, 'Elige tu parcela', 'Tócala en el mapa o escribe su referencia SIGPAC, la misma de tu declaración de la PAC.'],
          [0.27, 0.37, 'El satélite la escanea', 'Un satélite pasa por encima y cada cuadrado de 10 × 10 m de Sentinel-2 se levanta como una columna: cuanto más alta y verde, más vigor.'],
          [0.375, 0.455, 'Compárate con tu zona', 'Te decimos cómo vas frente a las parcelas con tu mismo cultivo y cuánto te queda para tu máximo.'],
          [0.46, 0.56, 'Distingue cada cultivo', 'Cada recinto del SIGPAC toma el color de su cultivo declarado: ves de un vistazo qué se siembra a tu alrededor.'],
          [0.565, 0.66, 'Encuentra las zonas de mejora', 'La red neuronal estima el vigor que podría alcanzar cada parcela. Cuanto más alta y más roja, más margen de mejora.'],
        ] as [number, number, string, string][]).map(([a, b, tit, txt], i) => {
          const e = escena(T, a, b, der, 'tarjeta tarjeta--izq')
          return (
          <section key={tit} {...e.props}>
            <span className="tarjeta__eti">Paso {i + 1} de 5</span>
            <h2>{tit}</h2>
            <p>{txt}</p>
            {i === 1 && (
              <div className="tarjeta__datos">
                <div className="leyenda"><i style={{ background: gradiente(VARIABLES.ndvi.rampa) }} /><span>Suelo</span><span>Mucho vigor</span></div>
              </div>
            )}
            {i === 2 && analisis && (
              <div className="tarjeta__datos">
                <div><b><Cifra valor={analisis.pct_max_propio ?? 0} activa={e.activa} sufijo=" %" /></b><span>de su máximo</span></div>
                <div><b><Cifra valor={analisis.vecinas?.percentil ?? 0} activa={e.activa} sufijo=" %" /></b><span>de vecinas superadas</span></div>
                <div className="leyenda"><i style={{ background: gradiente(VARIABLES.vecinas.rampa) }} /><span>Peor</span><span>Mejor que sus vecinas</span></div>
              </div>
            )}
            {i === 3 && vecinos && (
              <ul className="cultivos-ley">
                {vecinos.leyenda.map((c) => (
                  <li key={c.nombre}><i style={{ background: `rgb(${c.color.join(',')})` }} />{c.nombre}<small>{c.n}</small></li>
                ))}
              </ul>
            )}
            {i === 4 && (
              <div className="tarjeta__datos">
                {vecinos && <>
                  <div><b><Cifra valor={vecinos.altas} activa={e.activa} /></b><span>parcelas con más del {ZONA_ALTA} % de margen</span></div>
                  <div><b><Cifra valor={vecinos.media} activa={e.activa} sufijo=" %" /></b><span>de margen medio en la zona</span></div>
                </>}
                <div className="leyenda"><i style={{ background: gradiente(RAMPA_ZONAS) }} /><span>Cerca de su máximo</span><span>65 % o más</span></div>
              </div>
            )}
          </section>
          )
        })}

        {/* 3 · Agrofriends */}
        <section {...escena(T, 0.67, 0.745, der, 'tarjeta tarjeta--der').props}>
          <span className="tarjeta__eti">Agrofriends</span>
          <h2>Agricultores como tú, en toda España</h2>
          <p>Mira qué cultivan, cómo van sus campos y síguelos. Tu ubicación siempre aparece aproximada.</p>
        </section>
        {TARJETAS_AGRO.map(([id, a, b]) => {
          const z = zonaDe(id)
          if (!z) return null
          const e = escena(T, a, b, der, 'tarjeta tarjeta--der perfil')
          return (
            <section key={id} {...e.props}>
              <div className="perfil__cab">
                <span className="avatar">{z.agricultor.iniciales}</span>
                <div><b>{z.agricultor.nombre}</b><span>{z.zona}</span></div>
                <button className="boton boton--contorno" onClick={onCuenta} tabIndex={e.activa ? 0 : -1}>Seguir</button>
              </div>
              <p className="perfil__post">“{z.agricultor.texto}”</p>
              <div className="perfil__datos">
                <span>{z.cultivo}</span><span>{z.sistema === 'R' ? 'Regadío' : 'Secano'}</span>
                <span>NDVI <b><Cifra valor={z.ndvi} activa={e.activa} decimales={2} /></b></span>
              </div>
              <span className="perfil__nota" title={`Recinto SIGPAC ${z.referencia}`}>Agricultor ficticio sobre una parcela real del SIGPAC</span>
            </section>
          )
        })}

        {/* Final */}
        <section {...final.props}>
          <span className="tarjeta__eti">Empieza</span>
          <h2>Empieza por tu parcela.</h2>
          <p>Gratis, con datos oficiales del SIGPAC y del satélite Sentinel-2.</p>
          <div className="acciones">
            <button className="boton boton--oro boton--grande" onClick={onEntrar} tabIndex={final.activa ? 0 : -1}>Analizar mi parcela</button>
            <button className="boton boton--suave boton--grande" onClick={onCuenta} tabIndex={final.activa ? 0 : -1}>Crear mi cuenta</button>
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
