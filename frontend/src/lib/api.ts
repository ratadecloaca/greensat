import type { Analisis, Parcela } from './types'

// Sin VITE_API_URL la web funciona en MODO DEMOSTRACIÓN con datos simulados
// (generados por backend/greensat/demo.py sobre un recinto real de Aranjuez).
const API = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '')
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
