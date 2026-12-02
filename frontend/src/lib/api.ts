import type { Analisis, Parcela } from './types'

// Sin VITE_API_URL la web funciona en MODO DEMOSTRACIÓN con datos simulados
// (generados por backend/greensat/demo.py sobre un recinto real de Aranjuez).
// Para usar datos REALES desde la web publicada con el backend en vuestro ordenador:
//   https://ratadecloaca.github.io/greensat/?api=http://localhost:8000   (se recuerda)
//   https://ratadecloaca.github.io/greensat/?api=demo                     (vuelve a la demo)
function urlApi(): string | undefined {
  const env = import.meta.env.VITE_API_URL as string | undefined
  try {
    const q = new URLSearchParams(location.search).get('api')
    if (q === 'demo') localStorage.removeItem('greensat-api')
    else if (q) localStorage.setItem('greensat-api', q)
    return (q && q !== 'demo' ? q : localStorage.getItem('greensat-api')) || env || undefined
  } catch {
    return env
  }
}
const API = urlApi()?.replace(/\/$/, '')
export const MODO_DEMO = !API

async function pedir<T>(ruta: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API}${ruta}`, init)
  if (!r.ok) {
    const txt = await r.json().then((j) => j.detail).catch(() => r.statusText)
    throw new Error(txt || `Error ${r.status}`)
  }
  return r.json()
}

let demo: Promise<Analisis> | null = null
export const cargarDemo = () => (demo ??= fetch('./demo/analisis.json').then((r) => r.json()))

export async function parcelaPorPunto(lon: number, lat: number): Promise<Parcela | null> {
  if (MODO_DEMO) {
    const d = await cargarDemo()
    return dentro([lon, lat], d.parcela.geometry.coordinates[0]) ? d.parcela : null
  }
  return pedir<Parcela>(`/api/parcela/punto?lon=${lon}&lat=${lat}`).catch(() => null)
}

export async function parcelaPorReferencia(ref: Record<string, number>): Promise<Parcela | null> {
  if (MODO_DEMO) {
    const d = await cargarDemo()
    const ok = Object.entries(ref).every(([k, v]) => (d.parcela.referencia[k] ?? 0) === v)
    return ok ? d.parcela : null
  }
  const q = new URLSearchParams(Object.entries(ref).map(([k, v]) => [k, String(v)]))
  return pedir<Parcela>(`/api/parcela/referencia?${q}`).catch(() => null)
}

export async function analizar(p: Parcela, radio_km?: number): Promise<Analisis> {
  if (MODO_DEMO) return cargarDemo()
  return pedir<Analisis>('/api/analisis', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ referencia: p.referencia, geometry: p.geometry, propiedades: p.propiedades, radio_km }),
  })
}

// Punto dentro de polígono (ray casting)
export function dentro([x, y]: number[], anillo: number[][]) {
  let c = false
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i], [xj, yj] = anillo[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

/** Línea de las vecinas en la gráfica: se pide aparte porque es el cálculo más lento. */
export async function serieVecinas(p: Parcela, radio_km?: number): Promise<(number | null)[]> {
  if (MODO_DEMO) return []
  const r = await pedir<{ vecinas: (number | null)[] }>('/api/analisis/serie-vecinas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ referencia: p.referencia, geometry: p.geometry, propiedades: p.propiedades, radio_km }),
  })
  return r.vecinas
}

export async function servidorActivo(): Promise<boolean> {
  if (MODO_DEMO) return true
  return fetch(`${API}/api/salud`).then((r) => r.ok).catch(() => false)
}

export const URL_API = API

/** Lindes de los recintos SIGPAC de la zona visible (solo en modo real y con zoom cercano). */
export async function recintosEn(b: [number, number, number, number]): Promise<{ ref: string; anillo: number[][] }[]> {
  if (MODO_DEMO) return []
  const [oeste, sur, este, norte] = b
  const r = await pedir<{ features: { geometry: { type: string; coordinates: any }; properties: { ref: string } }[] }>(
    `/api/recintos?oeste=${oeste}&sur=${sur}&este=${este}&norte=${norte}`)
  return r.features.map((f) => ({
    ref: f.properties.ref,
    anillo: f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0],
  }))
}
