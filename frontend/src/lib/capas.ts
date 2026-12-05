import type { ParcelaCat, Potencial, RecintoMapa } from './types'
import { hex, type RGB, type Stop } from './colors'

/** Capas del diagnóstico, como en el Experience Builder del trabajo de SIG (de arriba abajo). */
export type IdCapa = 'parcelas' | 'cultivos' | 'zonas' | 'brecha' | 'potencial' | 'actual'
export type Capas = Record<IdCapa, boolean>

export const CAPAS: { id: IdCapa; nombre: string; detalle: string }[] = [
  { id: 'parcelas', nombre: 'Parcelas del cliente', detalle: 'Lindes SIGPAC de las parcelas elegidas' },
  { id: 'cultivos', nombre: 'Cultivos', detalle: 'Un color por cultivo declarado en SIGPAC' },
  { id: 'zonas', nombre: 'Zonas de mejora', detalle: 'Brecha media de cada zona homogénea' },
  { id: 'brecha', nombre: 'Brecha por píxel', detalle: 'Lo que falta para el potencial, a 10 m' },
  { id: 'potencial', nombre: 'NDVI potencial por cultivo', detalle: 'Lo que logra la red de ese cultivo' },
  { id: 'actual', nombre: 'NDVI actual por cultivo', detalle: 'Media de los veranos con Sentinel-2' },
]

export const CAPAS_INICIO: Capas = { parcelas: true, cultivos: true, zonas: false, brecha: false, potencial: false, actual: false }
export const CAPAS_RESULTADO: Capas = { parcelas: true, cultivos: false, zonas: true, brecha: false, potencial: false, actual: false }

/** Zonas de mejora: amarillo → rojo, de 0 % a 65 % o más (la simbología del Experience). */
export const RAMPA_ZONAS: Stop[] = [[0, '#fff3b8'], [15, '#fbd47a'], [30, '#f3a64a'], [45, '#e3702e'], [65, '#b8261c']]
/** NDVI: verde claro → verde oscuro, mismo rango para el actual y el potencial (así se comparan). */
export const RAMPA_VERDE = (lo: number, hi: number): Stop[] => {
  const d = hi - lo || 0.1
  return [[lo, '#f2f5d8'], [lo + d * 0.3, '#b9d77f'], [lo + d * 0.65, '#5f9e3c'], [hi, '#1e5a26']]
}
export const GRIS_SIN_MODELO: RGB = [170, 170, 170]
/** Relleno de las parcelas del Catastro según el SIGPAC. */
export const COLOR_ESTADO: Record<'urbano' | 'declarado' | 'sin_declarar', RGB> = {
  urbano: [120, 124, 130], declarado: [255, 255, 255], sin_declarar: [214, 196, 150],
}

/** Paleta categórica para cultivos: tonos bien distintos entre sí y distintos de las rampas de brecha. */
const PALETA = ['#3b7dd8', '#d94f8c', '#2fa39a', '#8e5bd1', '#e0a21b', '#5aa83b', '#c0392b', '#1f9ed1',
  '#a0522d', '#7f8c2d', '#e46c2e', '#5d6dbe', '#b56fb5', '#3e9e6e'].map(hex)
export const COLOR_OTROS: RGB = [150, 150, 150]

export interface InfoCultivo { producto: number; nombre: string; color: RGB; n: number }

/** Asigna un color a cada cultivo presente, del más frecuente al menos (los 14 primeros; el resto, «Otros»). */
export function coloresCultivos(recintos: RecintoMapa[], pot: Potencial | null): Map<number, InfoCultivo> {
  const cuenta = new Map<number, { nombre: string; n: number }>()
  const sumar = (prod: number | null | undefined, nombre: string | null | undefined, n = 1) => {
    if (prod == null) return
    const c = cuenta.get(prod) ?? { nombre: nombre || `Cultivo ${prod}`, n: 0 }
    c.n += n
    if (nombre) c.nombre = nombre
    cuenta.set(prod, c)
  }
  // primero los cultivos de las parcelas calculadas: siempre tienen color propio
  for (const g of pot?.grupos ?? []) sumar(g.producto, g.cultivo_nombre, 1e6)
  for (const r of recintos) sumar(r.producto, r.cultivo)
  const orden = [...cuenta.entries()].sort((a, b) => b[1].n - a[1].n)
  const res = new Map<number, InfoCultivo>()
  orden.forEach(([prod, c], i) => res.set(prod, {
    producto: prod, nombre: c.nombre.charAt(0).toUpperCase() + c.nombre.slice(1).toLowerCase(),
    color: i < PALETA.length ? PALETA[i] : COLOR_OTROS, n: c.n >= 1e6 ? c.n - 1e6 : c.n,
  }))
  return res
}

/** Punto donde poner la etiqueta de un polígono: centro de masas del anillo exterior. */
export function centroAnillo(an: number[][]): [number, number] {
  let a = 0, cx = 0, cy = 0
  for (let i = 0, j = an.length - 1; i < an.length; j = i++) {
    const f = an[j][0] * an[i][1] - an[i][0] * an[j][1]
    a += f; cx += (an[j][0] + an[i][0]) * f; cy += (an[j][1] + an[i][1]) * f
  }
  if (Math.abs(a) < 1e-14) return [an[0][0], an[0][1]]
  return [cx / (3 * a), cy / (3 * a)]
}

/** Colores de los cultivos de mi explotación (con o sin red): del que más superficie ocupa al que menos. */
export function coloresExplotacion(pot: Potencial | null): Map<number, InfoCultivo> {
  const sup = new Map<number, { nombre: string; n: number }>()
  for (const p of pot?.parcelas ?? []) {
    const g = p.potencial.grupo != null ? pot!.grupos[p.potencial.grupo] : undefined
    const prod = g?.producto ?? Number(p.propiedades?.parc_producto)
    if (!Number.isFinite(prod)) continue
    const nombre = (g?.cultivo_nombre || (p.propiedades?.cultivo_nombre as string) || `Cultivo ${prod}`)
    const x = sup.get(prod) ?? { nombre, n: 0 }
    x.n += p.potencial.n_pixeles ?? 0
    sup.set(prod, x)
  }
  const res = new Map<number, InfoCultivo>()
  ;[...sup.entries()].sort((a, b) => b[1].n - a[1].n).forEach(([prod, c], i) => res.set(prod, {
    producto: prod, nombre: c.nombre.charAt(0).toUpperCase() + c.nombre.slice(1).toLowerCase(),
    color: i < PALETA.length ? PALETA[i] : COLOR_OTROS, n: c.n,
  }))
  return res
}

/** Resumen de una parcela catastral a partir de sus recintos SIGPAC. */
export interface ResumenCat {
  actual: number | null; potencial: number | null; brecha: number | null; ha: number
  productos: number[]; sinModelo: string[]; sinDatos: string[]; ampliadas: string[]; sinConexion: number
}
export function resumenCat(c: ParcelaCat, pot: Potencial | null): ResumenCat {
  const refs = new Set(c.recintos)
  let sinConexion = 0
  let nA = 0, sA = 0, nP = 0, sP = 0, sB = 0, ha = 0
  const productos = new Set<number>(), sinModelo = new Set<string>(), sinDatos = new Set<string>(), ampliadas = new Set<string>()
  for (const p of pot?.parcelas ?? []) {
    if (!refs.has(p.referencia_texto)) continue
    const r = p.potencial
    const g = r.grupo != null ? pot!.grupos[r.grupo] : undefined
    const prod = g?.producto ?? Number(p.propiedades?.parc_producto)
    if (Number.isFinite(prod)) productos.add(prod)
    const nombre = String(g?.cultivo_nombre ?? p.propiedades?.cultivo_nombre ?? 'cultivo').toLowerCase()
    if (r.estado === 'sin_modelo') ((r as any).sin_datos_espana ? sinDatos : sinModelo).add(nombre)
    if (g && ['radio', 'provincia_cercana'].includes((g as any).origen)) ampliadas.add(`${nombre} (red con ${g.modelo?.provincia_nombre})`)
    if (r.estado === 'sin_conexion') sinConexion++
    if (!r.n_pixeles) continue
    nA += r.n_pixeles; sA += (r.ndvi_medio ?? 0) * r.n_pixeles; ha += r.ha_analizadas ?? 0
    if (r.estado === 'ok') { nP += r.n_pixeles; sP += (r.potencial_medio ?? 0) * r.n_pixeles; sB += (r.brecha_media ?? 0) * r.n_pixeles }
  }
  return { actual: nA ? sA / nA : null, potencial: nP ? sP / nP : null, brecha: nP ? sB / nP : null, ha,
    productos: [...productos], sinModelo: [...sinModelo], sinDatos: [...sinDatos], ampliadas: [...ampliadas], sinConexion }
}

export const ESTADO_SIGPAC: Record<'urbano' | 'declarado' | 'sin_declarar', { texto: string; clase: string }> = {
  declarado: { texto: 'Cultivo declarado en SIGPAC', clase: 'insignia--ok' },
  sin_declarar: { texto: 'Sin cultivo declarado en SIGPAC', clase: 'insignia--aviso' },
  urbano: { texto: 'Suelo urbano', clase: 'insignia--gris' },
}

/** «Pol. 5 · Parc. 109» a partir de una referencia catastral rústica. */
export const nombreCat = (refcat: string, tipo: string) =>
  tipo === 'rustica' ? `Pol. ${Number(refcat.slice(6, 9))} · Parc. ${Number(refcat.slice(9, 14))}` : 'Parcela urbana'
