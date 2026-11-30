import type { Analisis, Pixel, Variable } from './types'

type Stop = [number, string]
type RGB = [number, number, number]

// NDVI: de tierra (suelo desnudo) a verde bosque. Evita el rojo-verde clásico,
// se lee bien sobre fondo claro y es más amable para personas daltónicas.
export const RAMPA_NDVI: Stop[] = [
  [0.1, '#8a5a3b'], [0.3, '#c79a54'], [0.45, '#d9cf6b'],
  [0.6, '#98c25a'], [0.75, '#4f9a45'], [0.9, '#1d6634'],
]
// Diferencia con las vecinas: terracota (peor) · neutro · verde azulado (mejor)
export const RAMPA_DIF: Stop[] = [[-0.2, '#b9552f'], [-0.07, '#e3a882'], [0, '#efe9dc'], [0.07, '#8cc7bd'], [0.2, '#1f7f78']]
// Humedad (NDMI): seco (ocre) a húmedo (azul)
export const RAMPA_NDMI: Stop[] = [[-0.2, '#a8682f'], [0.05, '#e6d9b5'], [0.25, '#87b9cf'], [0.5, '#245f8f']]
// % del máximo
export const RAMPA_PCT: Stop[] = [[0, '#8a5a3b'], [40, '#c79a54'], [60, '#d9cf6b'], [80, '#98c25a'], [100, '#1d6634']]

const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB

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
