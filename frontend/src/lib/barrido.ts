import { PathLayer, SolidPolygonLayer } from '@deck.gl/layers'

interface CeldaMin { px: { lon: number; lat: number } }

/**
 * «Barra satelital» del escaneo: una cortina de luz dorada que recorre la parcela en diagonal
 * y deja crecer las columnas a su paso. Recorta la barra a lo ancho de la parcela.
 * `prog` va de 0 a 1 (fuera de ese rango no se dibuja).
 */
export function capasBarrido(id: string, celdas: CeldaMin[], lat0: number, prog: number, alto = 40) {
  if (!celdas.length || prog <= 0 || prog >= 1.08) return []
  const k = Math.cos((lat0 * Math.PI) / 180)
  const proy = celdas.map((c) => c.px.lon * k + c.px.lat)
  const mn = Math.min(...proy), mx = Math.max(...proy)
  const s = mn + (mx - mn) * Math.min(1, prog)
  // la recta lon·k + lat = s; se recorre por longitud: lat = s − k·lon
  const banda = 1.6e-4
  let lons = celdas.filter((_, i) => Math.abs(proy[i] - s) < banda).map((c) => c.px.lon)
  if (!lons.length) lons = celdas.map((c) => c.px.lon)
  const margen = 12 / (111320 * k)
  const l1 = Math.min(...lons) - margen, l2 = Math.max(...lons) + margen
  const p1 = [l1, s - k * l1], p2 = [l2, s - k * l2]
  // grosor de la cortina: ~2 m a cada lado, en la dirección normal (k, 1)
  const n = Math.hypot(k, 1), g = 2 / 111320
  const nx = (k / n) * g / k, ny = (1 / n) * g
  const muro = [[p1[0] - nx, p1[1] - ny], [p2[0] - nx, p2[1] - ny], [p2[0] + nx, p2[1] + ny], [p1[0] + nx, p1[1] + ny]]
  const apagar = prog > 1 ? Math.max(0, 1 - (prog - 1) / 0.08) : 1
  const linea = [[...p1, 1.5], [...p2, 1.5]]
  return [
    new SolidPolygonLayer({
      id: `${id}-muro`, data: [{ pol: muro }], getPolygon: (d: any) => d.pol, extruded: true,
      getElevation: alto, getFillColor: [255, 214, 110, Math.round(110 * apagar)], material: false,
    }),
    new PathLayer({
      id: `${id}-halo`, data: [{ path: linea }], getPath: (d: any) => d.path,
      getColor: [227, 178, 60, Math.round(90 * apagar)], getWidth: 22, widthUnits: 'pixels', capRounded: true,
    }),
    new PathLayer({
      id: `${id}-linea`, data: [{ path: linea }], getPath: (d: any) => d.path,
      getColor: [255, 246, 220, Math.round(255 * apagar)], getWidth: 3, widthUnits: 'pixels', capRounded: true,
    }),
  ]
}
