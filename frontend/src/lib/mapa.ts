import type maplibregl from 'maplibre-gl'

// Ortofoto PNOA (IGN), CC BY 4.0: "PNOA cedido por © Instituto Geográfico Nacional".
const PNOA =
  'https://www.ign.es/wmts/pnoa-ma?request=GetTile&service=WMTS&VERSION=1.0.0&Layer=OI.OrthoimageCoverage' +
  '&Style=default&Format=image/jpeg&TileMatrixSet=GoogleMapsCompatible&TileMatrix={z}&TileRow={y}&TileCol={x}'
// Mosaico Sentinel-2 sin nubes (EOX), para las vistas lejanas. CC BY-NC-SA 4.0 (uso no comercial).
const S2_CLOUDLESS = 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/{z}/{y}/{x}.jpg'

export const ATRIBUCION =
  'PNOA cedido por © <a href="https://www.ign.es">IGN</a> · ' +
  '<a href="https://s2maps.eu">Sentinel-2 cloudless</a> by EOX (Copernicus 2020) · Parcelas © FEGA'

export function estiloBase(): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      s2: { type: 'raster', tiles: [S2_CLOUDLESS], tileSize: 256, maxzoom: 14, attribution: ATRIBUCION },
      pnoa: { type: 'raster', tiles: [PNOA], tileSize: 256, maxzoom: 19 },
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': '#1B2A2F' } },
      { id: 's2', type: 'raster', source: 's2' },
      {
        id: 'pnoa', type: 'raster', source: 'pnoa', minzoom: 10,
        paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 10, 0, 12, 1], 'raster-saturation': -0.06 },
      },
    ],
  }
}
