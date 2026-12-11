import type { Analisis, Pixel, PixelPot, Variable, VarPot } from './types'

export type Stop = [number, string]
export type RGB = [number, number, number]

// NDVI con los colores de la marca: arena (suelo desnudo) → oro → esmeralda clara → esmeralda → esmeralda
// profunda. La luminosidad baja de forma continua de un extremo a otro, así que el orden se lee también
// en gris y con daltonismo (evita el rojo-verde clásico), y las columnas claras resaltan sobre la ortofoto.
export const RAMPA_NDVI: Stop[] = [
  [0.1, '#d9c698'], [0.3, '#e3b23c'], [0.5, '#8fb86a'],
  [0.62, '#3fb59c'], [0.76, '#0f6b5c'], [0.9, '#0a4339'],
]
// Diferencia con las vecinas, con los colores de la marca: terracota (peor) → oro (igual) → esmeralda (mejor).
// Sin blanco en el centro: sobre la ortofoto las columnas «normales» se veían lavadas y no se leía nada.
export const RAMPA_DIF: Stop[] = [[-0.2, '#8f3a20'], [-0.1, '#c4673a'], [-0.04, '#dc9a45'], [0, '#e3bf4f'],
  [0.04, '#9cc27a'], [0.1, '#3fb59c'], [0.2, '#0f6b5c']]
// Humedad (NDMI): seco (ocre) a húmedo (azul)
export const RAMPA_NDMI: Stop[] = [[-0.2, '#a8682f'], [0.05, '#e6d9b5'], [0.25, '#87b9cf'], [0.5, '#245f8f']]
// % del máximo
export const RAMPA_PCT: Stop[] = [[0, '#d9c698'], [40, '#e3b23c'], [65, '#8fb86a'], [80, '#3fb59c'], [92, '#0f6b5c'], [100, '#0a4339']]

export const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB

export function color(rampa: Stop[], v: number): RGB {
  if (v <= rampa[0][0]) return hex(rampa[0][1])
  for (let i = 1; i < rampa.length; i++) {
    const [b, cb] = rampa[i]
    if (v <= b) {
      const [a, ca] = rampa[i - 1]
      const t = (v - a) / (b - a)
      const x = hex(ca), y = hex(cb)
      return [0, 1, 2].map((k) => Math.round(x[k] + (y[k] - x[k]) * t)) as RGB
    }
  }
  return hex(rampa[rampa.length - 1][1])
}

export const css = (c: RGB) => `rgb(${c[0]},${c[1]},${c[2]})`

export const gradiente = (rampa: Stop[]) => {
  const a = rampa[0][0], b = rampa[rampa.length - 1][0]
  return `linear-gradient(90deg, ${rampa.map(([v, c]) => `${c} ${(((v - a) / (b - a)) * 100).toFixed(0)}%`).join(', ')})`
}

export interface InfoVariable {
  nombre: string
  corto: string
  rampa: Stop[]
  valor: (p: Pixel, a: Analisis) => number
  altura: (v: number) => number // 0-1
  formato: (v: number) => string
  extremos: [string, string]
}

const pct = (p: Pixel, a: Analisis) => {
  const max = a.maximo_propio ?? 0.85
  return Math.max(0, Math.min(100, (100 * (p.ndvi - a.suelo_ndvi)) / (max - a.suelo_ndvi)))
}
const num = (v: number, d = 2) => v.toLocaleString('es-ES', { minimumFractionDigits: d, maximumFractionDigits: d })

export const VARIABLES: Record<Variable, InfoVariable> = {
  ndvi: {
    nombre: 'Vigor (NDVI)', corto: 'NDVI', rampa: RAMPA_NDVI,
    valor: (p) => p.ndvi, altura: (v) => Math.max(0, (v - 0.05) / 0.9),
    formato: (v) => num(v), extremos: ['Suelo', 'Muy verde'],
  },
  vecinas: {
    nombre: 'Frente a tus vecinas', corto: 'vs. vecinas', rampa: RAMPA_DIF,
    valor: (p, a) => p.ndvi - (a.vecinas.mediana ?? p.ndvi),
    altura: (v) => Math.max(0.04, Math.min(1, 0.5 + v / 0.4)),
    formato: (v) => (v >= 0 ? '+' : '') + num(v), extremos: ['Peor', 'Mejor'],
  },
  maximo: {
    nombre: '% de su máximo', corto: '% máximo', rampa: RAMPA_PCT,
    valor: pct, altura: (v) => v / 100,
    formato: (v) => `${Math.round(v)} %`, extremos: ['0 %', '100 %'],
  },
  ndmi: {
    nombre: 'Humedad (NDMI)', corto: 'Humedad', rampa: RAMPA_NDMI,
    valor: (p) => p.ndmi ?? 0, altura: (v) => Math.max(0.03, (v + 0.2) / 0.7),
    formato: (v) => num(v), extremos: ['Seco', 'Húmedo'],
  },
}

export const numero = num

// ------------------------------------------------------------------ potencial (red neuronal)
// Brecha: verde (cerca del potencial) → trigo → terracota (mucho margen de mejora)
export const RAMPA_BRECHA: Stop[] = [[0, '#1d6634'], [8, '#6fae4f'], [16, '#d9cf6b'], [26, '#dd8f35'], [40, '#9c3b22']]
// Colores fijos de las 4 clases de zonas (mismos cortes que backend/greensat/zonas.py)
export const COLOR_CLASE: RGB[] = [hex('#3f9a4f'), hex('#d9cf6b'), hex('#dd8f35'), hex('#a8442a')]

/** Rampa NDVI estirada al rango de los datos: el NDVI medio de un olivar y de un maizal no se parecen. */
export const rampaEstirada = (lo: number, hi: number): Stop[] => {
  const r = hi - lo || 0.1
  return RAMPA_NDVI.map(([, c], i) => [+(lo + (r * i) / (RAMPA_NDVI.length - 1)).toFixed(3), c] as Stop)
}

export interface InfoVarPot {
  nombre: string
  rampa: (lo: number, hi: number) => Stop[]
  valor: (p: PixelPot) => number
  altura: (v: number, lo: number, hi: number) => number
  formato: (v: number) => string
  extremos: (lo: number, hi: number) => [string, string]
}

export const VARIABLES_POT: Record<VarPot, InfoVarPot> = {
  brecha: {
    nombre: 'Brecha', rampa: () => RAMPA_BRECHA,
    valor: (p) => p.brecha ?? 0, altura: (v) => Math.min(1, 0.03 + v / 45),
    formato: (v) => `${Math.round(v)} %`, extremos: () => ['0 %', '40 % o más'],
  },
  potencial: {
    nombre: 'NDVI potencial (máximo posible)', rampa: rampaEstirada,
    valor: (p) => p.potencial ?? p.ndvi_medio, altura: (v, lo, hi) => Math.max(0.03, (v - lo) / (hi - lo || 1)),
    formato: (v) => num(v), extremos: (lo, hi) => [num(lo), num(hi)],
  },
  ndvi_medio: {
    nombre: 'NDVI actual', rampa: rampaEstirada,
    valor: (p) => p.ndvi_medio, altura: (v, lo, hi) => Math.max(0.03, (v - lo) / (hi - lo || 1)),
    formato: (v) => num(v), extremos: (lo, hi) => [num(lo), num(hi)],
  },
  pct: {
    nombre: '% del potencial alcanzado', rampa: () => [[55, '#9c3b22'], [70, '#dd8f35'], [82, '#d9cf6b'], [92, '#6fae4f'], [100, '#1d6634']],
    valor: (p) => Math.min(100, (100 * p.ndvi_medio) / Math.max(p.potencial ?? p.ndvi_medio, 1e-6)),
    altura: (v) => Math.max(0.03, (v - 50) / 50), formato: (v) => `${Math.round(v)} %`, extremos: () => ['55 % o menos', '100 %'],
  },
}

/** Rango común de NDVI medio y potencial (percentiles 2-98) para que ambas capas se comparen. */
export function rangoNdvi(px: PixelPot[]): [number, number] {
  if (!px.length) return [0.2, 0.7]
  const v = px.flatMap((p) => [p.ndvi_medio, p.potencial]).filter((x): x is number => x != null).sort((a, b) => a - b)
  const q = (f: number) => v[Math.min(v.length - 1, Math.max(0, Math.round(f * (v.length - 1))))]
  return [q(0.02), q(0.98)]
}

/** Texto blanco o verde oscuro según la luminosidad del fondo (contraste legible). */
export const textoSobre = (c: RGB) => (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] > 150 ? '#16261c' : '#ffffff')
