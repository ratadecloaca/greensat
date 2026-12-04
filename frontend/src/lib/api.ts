import type { ParcelaCat, Analisis, Parcela, Potencial, RecintoMapa } from './types'

// Sin VITE_API_URL la web funciona en MODO DEMOSTRACIÓN con datos simulados
// (generados por backend/greensat/demo.py sobre un recinto real de Aranjuez).
// Para usar datos REALES desde la web publicada con el backend en vuestro ordenador:
//   https://ratadecloaca.github.io/greensat/?api=http://localhost:8000   (se recuerda)
//   https://ratadecloaca.github.io/greensat/?api=demo                     (vuelve a la demo)
function urlApi(): string | undefined {
  const env = import.meta.env.VITE_API_URL as string | undefined
  // App de escritorio: la web la sirve el propio servidor (GreenSat.bat) → misma dirección
  if (env === 'mismo') return location.origin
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

/**
 * Recinto por referencia consultando directamente la OGC API del FEGA desde el navegador.
 * Sirve para guardar parcelas aunque no esté en marcha el servidor de análisis.
 * Devuelve null si no existe y lanza un error si el navegador no puede consultar el SIGPAC.
 */
const OGC = 'https://sigpac-hubcloud.es/ogcapi/collections'
const CAMPOS_PUBLICOS = ['provincia', 'municipio', 'agregado', 'zona', 'poligono', 'parcela', 'recinto',
  'parc_producto', 'parc_sistexp', 'parc_supcult', 'cultsecun_producto', 'uso_sigpac', 'pendiente_media', 'altitud', 'superficie']
export async function recintoSigpac(ref: Record<string, number>): Promise<Parcela | null> {
  if (!MODO_DEMO) return parcelaPorReferencia(ref)
  const r = { agregado: 0, zona: 0, ...ref }
  const q = new URLSearchParams({ f: 'json', limit: '2', ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, String(v)])) })
  const [rec, cul] = await Promise.all([
    fetch(`${OGC}/recintos/items?${q}`).then((x) => x.json()),
    fetch(`${OGC}/cultivo_declarado/items?${q}`).then((x) => x.json()).catch(() => ({ features: [] })),
  ])
  const f = rec.features?.[0]
  if (!f) return null
  const props = { ...f.properties, ...(cul.features?.[0]?.properties ?? {}) }
  const propiedades = Object.fromEntries(Object.entries(props).filter(([k]) => CAMPOS_PUBLICOS.includes(k)))
  const orden = ['provincia', 'municipio', 'agregado', 'zona', 'poligono', 'parcela', 'recinto'] as const
  const referencia = Object.fromEntries(orden.map((k) => [k, Number(props[k] ?? r[k as keyof typeof r] ?? 0)]))
  return { referencia, referencia_texto: orden.map((k) => referencia[k]).join(':'), geometry: f.geometry, propiedades }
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

// ------------------------------------------------------------------ motor rápido (todo precalculado)

export interface EstadoMotor {
  provincias: { provincia: number; nombre: string; pasos: string[]; lista: boolean; recintos?: number; modelos?: number }[]
  modelos: { provincia: number; producto: number; cobertura: number }[]
}

export async function estadoMotor(): Promise<EstadoMotor | null> {
  if (MODO_DEMO) return null
  return pedir<EstadoMotor>('/api/rapido/estado').catch(() => null)
}

/** Recinto con cultivo declarado en ese punto, leído de la base local (al instante). */
export async function parcelaRapida(lon: number, lat: number): Promise<Parcela | null> {
  if (MODO_DEMO) return null
  return pedir<Parcela>(`/api/rapido/parcela/punto?lon=${lon}&lat=${lat}`).catch(() => null)
}

/** Parcelas del Catastro de la vista (la primera vez en una zona tarda unos segundos: se guardan en caché). */
type FeatCat = { geometry: { type: string; coordinates: any }; properties: Omit<ParcelaCat, 'anillos'> }
const aCat = (f: FeatCat): ParcelaCat => ({
  ...f.properties,
  anillos: f.geometry.type === 'Polygon' ? [f.geometry.coordinates[0]] : f.geometry.coordinates.map((p: any) => p[0]),
})
export async function catastroVista(b: [number, number, number, number]): Promise<ParcelaCat[]> {
  const [oeste, sur, este, norte] = b
  const r = await pedir<{ features: FeatCat[] }>(`/api/rapido/catastro?oeste=${oeste}&sur=${sur}&este=${este}&norte=${norte}`)
  return r.features.map(aCat)
}
export async function catastroPunto(lon: number, lat: number): Promise<ParcelaCat | null> {
  return pedir<FeatCat>(`/api/rapido/catastro/punto?lon=${lon}&lat=${lat}`).then(aCat).catch(() => null)
}
export async function catastroReferencia(refcat: string): Promise<ParcelaCat | null> {
  return pedir<FeatCat>(`/api/rapido/catastro/referencia?refcat=${encodeURIComponent(refcat)}`).then(aCat).catch(() => null)
}

/** Mi parcela: todos los recintos de la parcela SIGPAC que hay en el punto (pueden ser de cultivos distintos). */
export async function fincaRapida(lon: number, lat: number): Promise<Parcela[]> {
  if (MODO_DEMO) return []
  return pedir<Parcela[]>(`/api/rapido/finca/punto?lon=${lon}&lat=${lat}`).catch(() => [])
}

export async function fincaPorReferencia(ref: Record<string, number>): Promise<Parcela[]> {
  const t = [ref.provincia, ref.municipio, ref.agregado ?? 0, ref.zona ?? 0, ref.poligono, ref.parcela].join(':')
  return pedir<Parcela[]>(`/api/rapido/finca/referencia?ref=${encodeURIComponent(t)}`).catch(() => [])
}

/** Recintos de la vista con su brecha precalculada, para pintar el mapa. */
export async function recintosRapido(b: [number, number, number, number]): Promise<RecintoMapa[]> {
  if (MODO_DEMO) return []
  const [oeste, sur, este, norte] = b
  const r = await pedir<{ features: { geometry: { type: string; coordinates: any }; properties: Omit<RecintoMapa, 'anillo'> }[] }>(
    `/api/rapido/recintos?oeste=${oeste}&sur=${sur}&este=${este}&norte=${norte}`)
  return r.features.map((f) => ({
    ...f.properties,
    anillo: f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0][0],
  }))
}

/** Potencial, brecha y zonas de las parcelas elegidas (modelos ya entrenados: menos de 1 s). */
export async function potencialRapido(refs: string[]): Promise<Potencial> {
  return pedir<Potencial>('/api/rapido/potencial', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refs }),
  })
}
