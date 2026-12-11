import { PathLayer, SolidPolygonLayer } from '@deck.gl/layers'
import type { Tramo } from './satelite'

interface CeldaMin { px: { lon: number; lat: number } }

/**
 * Tramo de la línea de barrido para un progreso dado: recta diagonal lon·k + lat = s,
 * recortada al ancho de la parcela. `null` fuera de la pasada.
 */
export function lineaBarrido(celdas: CeldaMin[], lat0: number, prog: number): Tramo | null {
  if (!celdas.length || prog <= 0 || prog >= 1.08) return null
  const k = Math.cos((lat0 * Math.PI) / 180)
  let mn = Infinity, mx = -Infinity
  for (const c of celdas) { const v = c.px.lon * k + c.px.lat; if (v < mn) mn = v; if (v > mx) mx = v }
  const s = mn + (mx - mn) * Math.min(1, prog)
  // la recta lon·k + lat = s; se recorre por longitud: lat = s − k·lon
  const banda = 1.6e-4
  let l1 = Infinity, l2 = -Infinity
  for (const c of celdas) {
    if (Math.abs(c.px.lon * k + c.px.lat - s) < banda) { l1 = Math.min(l1, c.px.lon); l2 = Math.max(l2, c.px.lon) }
  }
  if (l1 > l2) for (const c of celdas) { l1 = Math.min(l1, c.px.lon); l2 = Math.max(l2, c.px.lon) }
  const margen = 12 / (111320 * k)
  l1 -= margen; l2 += margen
  return [[l1, s - k * l1], [l2, s - k * l2]]
}

/**
 * «Barra satelital» del escaneo: una cortina de luz dorada (oro de la marca) que recorre la parcela
 * en diagonal y deja crecer las columnas a su paso. `prog` va de 0 a 1 (fuera de ese rango no se dibuja).
 */
export function capasBarrido(id: string, celdas: CeldaMin[], lat0: number, prog: number, alto = 40) {
  const tramo = lineaBarrido(celdas, lat0, prog)
  if (!tramo) return []
  const [p1, p2] = tramo
  const k = Math.cos((lat0 * Math.PI) / 180)
  // grosor de la cortina: ~2 m a cada lado, en la dirección normal (k, 1)
  const n = Math.hypot(k, 1), g = 2 / 111320
  const nx = (k / n) * g / k, ny = (1 / n) * g
  const muro = [[p1[0] - nx, p1[1] - ny], [p2[0] - nx, p2[1] - ny], [p2[0] + nx, p2[1] + ny], [p1[0] + nx, p1[1] + ny]]
  const apagar = prog > 1 ? Math.max(0, 1 - (prog - 1) / 0.08) : 1
  const linea = [[...p1, 1.5], [...p2, 1.5]]
  return [
    new SolidPolygonLayer({
      id: `${id}-muro`, data: [{ pol: muro }], getPolygon: (d: any) => d.pol, extruded: true,
      getElevation: alto, getFillColor: [227, 178, 60, Math.round(105 * apagar)], material: false,
    }),
    new PathLayer({
      id: `${id}-halo`, data: [{ path: linea }], getPath: (d: any) => d.path,
      getColor: [227, 178, 60, Math.round(90 * apagar)], getWidth: 22, widthUnits: 'pixels', capRounded: true,
    }),
    new PathLayer({
      id: `${id}-linea`, data: [{ path: linea }], getPath: (d: any) => d.path,
      getColor: [247, 242, 231, Math.round(255 * apagar)], getWidth: 3, widthUnits: 'pixels', capRounded: true,
    }),
  ]
}
