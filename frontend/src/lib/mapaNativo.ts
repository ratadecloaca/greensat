import maplibregl from 'maplibre-gl'
import type { ColorPot, ParcelaCat, Potencial } from './types'
import type { InfoCultivo } from './capas'
import { RAMPA_VERDE, RAMPA_ZONAS } from './capas'
import { hex } from './colors'

// Parche para MapLibre 4.7: si la cámara se anima (encuadre, zoom) antes de que carguen las teselas del
// relieve, _updateElevation lanza un error dentro del bucle de dibujo y el mapa se queda congelado para
// siempre. Mientras el relieve carga basta con no actualizar la altura de la cámara en ese fotograma.
const proto = (maplibregl.Map.prototype as any)
for (const f of ['_updateElevation', '_elevateCameraIfInsideTerrain']) {
  const orig = proto[f]
  if (typeof orig === 'function' && !orig.__protegido) {
    proto[f] = function (this: unknown, ...a: unknown[]) {
      try { return orig.apply(this, a) } catch { return undefined }
    }
    proto[f].__protegido = true
  }
}

/** Hace que un fallo en una tarea del bucle de dibujo no congele el mapa (MapLibre 4.7 no libera la cola). */
export function blindarBucle(m: maplibregl.Map) {
  const cola = (m as any)._renderTaskQueue
  if (!cola || cola.__blindada) return
  cola.run = function (t = 0) {
    if (this._currentlyRunning) return
    const q = this._currentlyRunning = this._queue
    this._queue = []
    try {
      for (const tarea of q) {
        if (tarea.cancelled) continue
        try { tarea.callback(t) } catch (e) { console.warn('[mapa] tarea fallida', e) }
        if (this._cleared) break
      }
    } finally {
      this._cleared = false
      this._currentlyRunning = false
    }
  }
  cola.__blindada = true
}

/**
 * Capas nativas de MapLibre para «Mi explotación». Al ser nativas se apoyan sobre el relieve 3D
 * (como la escena del Experience Builder): parcelas del Catastro, resultado píxel a píxel y zonas.
 */

// Modelo digital de elevaciones abierto (Terrain Tiles de AWS / Mapzen, codificación terrarium)
const DEM = new URLSearchParams(location.search).get('dem') ?? 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
export const EXAGERACION = 1.25
const ALTO_MAX = 40 // metros que añade el valor máximo
const GRIS = '#a9a9a9'
const rgb = (c: number[]) => `rgb(${c[0]},${c[1]},${c[2]})`
const vacio = { type: 'FeatureCollection', features: [] } as GeoJSON.FeatureCollection

function interp(prop: any[], stops: [number, string][]): any {
  return ['interpolate', ['linear'], prop, ...stops.flatMap(([v, c]) => [v, c])]
}

export function colorResultado(modo: ColorPot, cultivos: Map<number, InfoCultivo>, rango: [number, number]): any {
  const verde = RAMPA_VERDE(rango[0], rango[1]).map(([v, c]) => [v, typeof c === 'string' ? c : rgb(hex(c))]) as [number, string][]
  if (modo === 'cultivo') {
    const pares = [...cultivos.values()].flatMap((c) => [c.producto, rgb(c.color)])
    return pares.length ? ['match', ['get', 'prod'], ...pares, GRIS] : GRIS
  }
  if (modo === 'brecha' || modo === 'zonas') return ['case', ['==', ['get', 'b'], null], GRIS, interp(['get', 'b'], RAMPA_ZONAS as any)]
  if (modo === 'potencial') return ['case', ['==', ['get', 'pt'], null], GRIS, interp(['get', 'pt'], verde)]
  return interp(['get', 'n'], verde)
}

export class CapasExplotacion {
  private m: maplibregl.Map
  private popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, className: 'popup-mapa', maxWidth: '280px' })
  private hover: number | null = null
  private html = ''
  private todas: ParcelaCat[] = []
  private firma = ''
  private conResultado = new Set<string>()
  private idDe = new Map<string, number>()
  private sel = new Set<string>()
  info: (props: any) => string | null = () => null

  constructor(m: maplibregl.Map) {
    this.m = m
    m.addSource('dem', { type: 'raster-dem', tiles: [DEM], tileSize: 256, maxzoom: 15, encoding: 'terrarium',
      attribution: 'Relieve: Terrain Tiles (AWS / Mapzen)' })
    m.addSource('dem-sombra', { type: 'raster-dem', tiles: [DEM], tileSize: 256, maxzoom: 15, encoding: 'terrarium' })
    m.addLayer({ id: 'relieve', type: 'hillshade', source: 'dem-sombra',
      paint: { 'hillshade-exaggeration': 0.35, 'hillshade-shadow-color': '#20302a', 'hillshade-highlight-color': '#fffbe8' } })
    for (const s of ['cat', 'sel', 'res', 'zonas', 'scan']) m.addSource(s, { type: 'geojson', data: vacio, promoteId: s === 'cat' ? 'id' : undefined })
    m.addLayer({ id: 'cat-relleno', type: 'fill', source: 'cat', paint: {
      'fill-color': ['case', ['boolean', ['feature-state', 'sel'], false], '#ffd866', ['boolean', ['feature-state', 'hover'], false], '#fff4c8',
        ['match', ['get', 'estado'], 'urbano', '#7d8389', 'sin_declarar', '#d9c08a', '#ffffff']],
      'fill-opacity': ['case', ['boolean', ['feature-state', 'sel'], false], ['case', ['boolean', ['feature-state', 'res'], false], 0, 0.28],
        ['boolean', ['feature-state', 'hover'], false], 0.38,
        ['match', ['get', 'estado'], 'urbano', 0.42, 'sin_declarar', 0.22, 0.02]],
    } })
    // Lindes discretos: una sola línea fina deja que la ortofoto y los resultados respiren.
    m.addLayer({ id: 'cat-linea', type: 'line', source: 'cat', paint: {
      'line-color': ['case', ['boolean', ['feature-state', 'hover'], false], '#ffd866', '#f4f0e5'],
      'line-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.95, 0.55],
      'line-width': ['interpolate', ['linear'], ['zoom'],
        14, ['case', ['boolean', ['feature-state', 'hover'], false], 1.8, 0.45],
        17, ['case', ['boolean', ['feature-state', 'hover'], false], 2.6, 0.9]] } })
    // Rectángulos 3D: una columna por píxel de 10 m, de color y altura según lo que se mire
    // Rectángulos 3D sobre la malla fina: cada celda es una columna de altura y color según el valor.
    // Como la malla está interpolada, las alturas cambian suave y se leen como una superficie.
    m.addLayer({ id: 'res-relleno', type: 'fill-extrusion', source: 'res',
      paint: { 'fill-extrusion-color': GRIS, 'fill-extrusion-height': 0, 'fill-extrusion-base': 0,
        'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true } })
    m.addLayer({ id: 'zonas-relleno', type: 'fill', source: 'zonas', layout: { visibility: 'none' },
      paint: { 'fill-color': GRIS, 'fill-opacity': 0.9 } })
    m.addLayer({ id: 'zonas-linea', type: 'line', source: 'zonas', layout: { visibility: 'none' },
      paint: { 'line-color': '#ffffff', 'line-width': 1, 'line-opacity': 0.8 } })
    m.addLayer({ id: 'sel-sombra', type: 'line', source: 'sel', paint: { 'line-color': '#10201c', 'line-width': 6, 'line-opacity': 0.45, 'line-blur': 2 } })
    m.addLayer({ id: 'sel-linea', type: 'line', source: 'sel', paint: { 'line-color': '#ffd866', 'line-width': 2.6 } })
    m.addLayer({ id: 'scan-halo', type: 'line', source: 'scan', paint: { 'line-color': '#c6ffb4', 'line-width': 24, 'line-opacity': 0.3, 'line-blur': 10 } })
    m.addLayer({ id: 'scan', type: 'line', source: 'scan', paint: { 'line-color': '#f5ffeb', 'line-width': 2.5 } })

    // Ratón: como mucho una consulta por fotograma y ninguna mientras se arrastra o gira el mapa
    let pendiente: maplibregl.MapMouseEvent | null = null
    // Mini satélite: cruza las parcelas con la pasada y «escanea» con su haz de luz
    const el = document.createElement('div')
    el.className = 'satelite'
    el.innerHTML = `<div class="satelite__nave"><svg viewBox="0 0 120 60" width="74" height="37" aria-hidden="true">
      <g class="satelite__panel"><rect x="2" y="20" width="38" height="20" rx="2"/><path d="M15 20v20M28 20v20M2 30h38"/></g>
      <g class="satelite__panel"><rect x="80" y="20" width="38" height="20" rx="2"/><path d="M93 20v20M106 20v20M80 30h38"/></g>
      <path d="M40 30h10M70 30h10" class="satelite__brazo"/>
      <rect x="49" y="17" width="22" height="26" rx="4" class="satelite__cuerpo"/>
      <circle cx="60" cy="47" r="4" class="satelite__lente"/></svg></div><div class="satelite__haz"></div>`
    this.satelite = new maplibregl.Marker({ element: el, anchor: 'bottom', pitchAlignment: 'viewport', rotationAlignment: 'viewport' })
    this.elSat = el
    m.on('mousemove', (e) => {
      if (pendiente) { pendiente = e; return }
      pendiente = e
      requestAnimationFrame(() => { const ev = pendiente!; pendiente = null; if (!m.isMoving()) this.mover(ev) })
    })
    m.on('movestart', () => this.popup.remove())
    m.on('moveend', () => this.pintarCatastro())
    m.getCanvas().addEventListener('mouseleave', this.salir)
  }

  relieve(on: boolean) {
    if (new URLSearchParams(location.search).has('plano')) on = false // ?plano: sin relieve (ordenadores lentos)
    this.m.setTerrain(on ? { source: 'dem', exaggeration: EXAGERACION } : null)
    this.m.setLayoutProperty('relieve', 'visibility', on ? 'visible' : 'none')
  }

  private mover = (e: maplibregl.MapMouseEvent) => {
    const capas = ['zonas-relleno', 'res-relleno', 'cat-relleno'].filter((l) => this.m.getLayoutProperty(l, 'visibility') !== 'none')
    const fs = this.m.queryRenderedFeatures(e.point, { layers: capas })
    const cat = fs.find((f) => f.layer.id === 'cat-relleno')
    const id = cat ? Number(cat.id) : null
    if (id !== this.hover) {
      if (this.hover != null) this.m.setFeatureState({ source: 'cat', id: this.hover }, { hover: false })
      if (id != null) this.m.setFeatureState({ source: 'cat', id }, { hover: true })
      this.hover = id
    }
    this.m.getCanvas().style.cursor = cat ? 'pointer' : ''
    const top = fs[0]
    const html = top ? this.info({ capa: top.layer.id, ...top.properties }) : null
    if (html) {
      if (html !== this.html) { this.popup.setHTML(html); this.html = html }
      this.popup.setLngLat(e.lngLat)
      if (!this.popup.isOpen()) this.popup.addTo(this.m)
    } else { this.popup.remove(); this.html = '' }
  }

  private salir = () => {
    if (this.hover != null) this.m.setFeatureState({ source: 'cat', id: this.hover }, { hover: false })
    this.hover = null
    this.m.getCanvas().style.cursor = ''
    this.popup.remove()
  }

  /** Referencia catastral de la parcela bajo el punto (o null). */
  parcelaEn(p: maplibregl.PointLike): string | null {
    const f = this.m.queryRenderedFeatures(p, { layers: ['cat-relleno'] })[0]
    return (f?.properties?.refcat as string) ?? null
  }

  catastro(lista: ParcelaCat[]) {
    this.todas = lista
    this.pintarCatastro()
  }

  /** Solo se dibujan las parcelas cerca de la vista (y las elegidas): el mapa se mueve con soltura. */
  private pintarCatastro() {
    const b = this.m.getBounds()
    const mx = (b.getEast() - b.getWest()) * 0.5, my = (b.getNorth() - b.getSouth()) * 0.5
    const [o, s_, e, n] = [b.getWest() - mx, b.getSouth() - my, b.getEast() + mx, b.getNorth() + my]
    const vis = this.todas.filter((c) => this.sel.has(c.refcat) ||
      (c.centro[0] > o && c.centro[0] < e && c.centro[1] > s_ && c.centro[1] < n)).slice(0, 6000)
    const firma = `${vis.length}:${vis[0]?.refcat}:${vis[vis.length - 1]?.refcat}`
    if (firma === this.firma) return
    this.firma = firma
    const feats = vis.map((c) => {
      let id = this.idDe.get(c.refcat)
      if (id == null) { id = this.idDe.size + 1; this.idDe.set(c.refcat, id) }
      return { type: 'Feature', id, properties: { id, refcat: c.refcat, estado: c.estado, tipo: c.tipo, area: c.area_m2,
        cultivos: c.cultivos.join(', ') },
        geometry: { type: 'MultiPolygon', coordinates: c.anillos.map((a) => [a]) } }
    })
    ;(this.m.getSource('cat') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: feats } as any)
    for (const r of this.sel) {
      const id = this.idDe.get(r)
      if (id != null) this.m.setFeatureState({ source: 'cat', id }, { sel: true, res: this.conResultado.has(r) })
    }
  }

  /** Parcelas que ya tienen resultado pintado encima (su relleno amarillo se quita). */
  conResultadoEn(refs: string[]) {
    this.conResultado = new Set(refs)
    for (const r of this.sel) {
      const id = this.idDe.get(r)
      if (id != null) this.m.setFeatureState({ source: 'cat', id }, { res: this.conResultado.has(r) })
    }
  }

  /** Mis parcelas: contorno amarillo y relleno suave. */
  marcar(refs: string[], lista: ParcelaCat[]) {
    for (const r of this.sel) { const id = this.idDe.get(r); if (id != null) this.m.setFeatureState({ source: 'cat', id }, { sel: false }) }
    this.sel = new Set(refs)
    for (const r of this.sel) {
      const id = this.idDe.get(r)
      if (id != null) this.m.setFeatureState({ source: 'cat', id }, { sel: true, res: this.conResultado.has(r) })
    }
    this.firma = ''
    this.pintarCatastro()
    const feats = lista.filter((c) => this.sel.has(c.refcat)).map((c) => ({ type: 'Feature', properties: {},
      geometry: { type: 'MultiLineString', coordinates: c.anillos } }))
    ;(this.m.getSource('sel') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: feats } as any)
  }

  /** Resultado: un cuadrado de 10 m por píxel, apoyado en el relieve, con su orden de barrido. */
  resultado(pot: Potencial | null, prodDeRecinto: (p: number) => number | undefined) {
    this.ultimoPintado = -1
    const res = this.m.getSource('res') as maplibregl.GeoJSONSource
    const zon = this.m.getSource('zonas') as maplibregl.GeoJSONSource
    if (!pot?.pixeles.length) { res.setData(vacio); zon.setData(vacio); this.barrido = null; return }
    const px = pot.pixeles
    const lat0 = px[0].lat, k = Math.cos((lat0 * Math.PI) / 180)
    const proy = px.map((p) => p.lon * k + p.lat)
    let min = Infinity, max = -Infinity
    for (const v of proy) { if (v < min) min = v; if (v > max) max = v }
    const orden = (lon: number, lat: number) => (lon * k + lat - min) / (max - min || 1)
    const cuadro = (lon: number, lat: number, medio: number) => {
      const dx = medio / 111320 / k, dy = medio / 111320
      return { type: 'Polygon', coordinates: [[[lon - dx, lat - dy], [lon + dx, lat - dy], [lon + dx, lat + dy], [lon - dx, lat + dy], [lon - dx, lat - dy]]] }
    }
    // Malla fina de 2,5 m (interpolada en el servidor) donde la haya; el resto, píxeles de 10 m
    const conMalla = new Set((pot.malla ?? []).map((m) => m.p))
    const feats: any[] = []
    for (const m of pot.malla ?? []) {
      const prod = prodDeRecinto(m.p) ?? -1, medio = m.lado / 2 * 0.95 // junta mínima: de cerca se distinguen los rectángulos, de lejos no hace puntitos
      for (const [lon, lat, n, pt, b] of m.celdas) {
        feats.push({ type: 'Feature', properties: { n, pt, b, prod, o: orden(lon, lat), p: m.p }, geometry: cuadro(lon, lat, medio) })
      }
    }
    for (const p of px) {
      if (conMalla.has(p.p)) continue
      feats.push({ type: 'Feature', properties: { n: p.ndvi_medio, pt: p.potencial, b: p.brecha, prod: prodDeRecinto(p.p) ?? -1,
        o: orden(p.lon, p.lat), p: p.p }, geometry: p.huella ?? cuadro(p.lon, p.lat, 4.5) })
    }
    res.setData({ type: 'FeatureCollection', features: feats } as any)
    zon.setData(pot.zonas as any)
    let sx = 0, sy = 0
    for (const p of px) { sx += p.lon; sy += p.lat }
    let w = 0
    for (const p of px) w = Math.max(w, Math.abs(p.lon - sx / px.length) * k, Math.abs(p.lat - sy / px.length))
    this.barrido = { c: [sx / px.length, sy / px.length], k, min, max, w }
  }

  private barrido: { c: number[]; k: number; min: number; max: number; w: number } | null = null
  private satelite!: maplibregl.Marker
  private elSat!: HTMLDivElement
  private satVisible = false
  private ultimoPintado = -1
  private ultimaClave = ''

  /** Color del resultado y animación de la pasada (progreso 0 → 1,35). */
  pintar(modo: ColorPot, cultivos: Map<number, InfoCultivo>, rango: [number, number], progreso: number) {
    const c = colorResultado(modo, cultivos, rango)
    const zonas = modo === 'zonas'
    this.m.setLayoutProperty('res-relleno', 'visibility', zonas ? 'none' : 'visible')
    this.m.setLayoutProperty('zonas-relleno', 'visibility', zonas ? 'visible' : 'none')
    this.m.setLayoutProperty('zonas-linea', 'visibility', zonas ? 'visible' : 'none')
    // Recalcular miles de columnas en cada fotograma hace la animación lenta: durante la pasada
    // solo se actualizan cuando el progreso avanza un 4 % (el satélite y la línea sí van fluidos)
    const repintar = progreso >= 1.2 ? this.ultimoPintado < 1.2 || this.ultimaClave !== `${modo}|${rango}|${[...cultivos.keys()]}`
      : Math.abs(progreso - this.ultimoPintado) >= 0.04 || progreso < this.ultimoPintado || this.ultimaClave !== `${modo}|${rango}|${[...cultivos.keys()]}`
    if (repintar) { this.ultimoPintado = progreso; this.ultimaClave = `${modo}|${rango}|${[...cultivos.keys()]}` }
    // Cada columna crece cuando el haz del satélite pasa por encima
    const crece: any = progreso >= 1.2 ? 1 : ['min', 1, ['max', 0, ['/', ['-', progreso, ['get', 'o']], 0.12]]]
    const [lo, hi] = rango
    const norm = (v: any) => ['min', 1, ['max', 0, ['/', ['-', v, lo], (hi - lo) || 0.1]]]
    const alto: any = modo === 'brecha' ? ['case', ['==', ['get', 'b'], null], 0, ['min', 1, ['/', ['get', 'b'], 65]]]
      : modo === 'potencial' ? ['case', ['==', ['get', 'pt'], null], norm(['get', 'n']), norm(['get', 'pt'])]
        : norm(['get', 'n'])
    if (!repintar) { /* nada: solo se mueve el satélite */ } else if (zonas) {
      this.m.setPaintProperty('zonas-relleno', 'fill-color', interp(['get', 'brecha_media'], RAMPA_ZONAS as any))
      this.m.setPaintProperty('zonas-relleno', 'fill-opacity', Math.min(0.9, progreso * 0.9))
    } else {
      this.m.setPaintProperty('res-relleno', 'fill-extrusion-color', c)
      // 6 m de base (con el relieve poco exagerado no asoma) y hasta 40 m más según el valor
      this.m.setPaintProperty('res-relleno', 'fill-extrusion-height', ['*', ['+', 6, ['*', alto, ALTO_MAX]], crece])
    }
    const scan = this.m.getSource('scan') as maplibregl.GeoJSONSource
    const b = this.barrido
    if (!b || !(progreso > 0 && progreso < 1.05)) { scan.setData(vacio); this.moverSatelite(null, 0, 0); return }
    const s = b.min + (b.max - b.min) * Math.min(1, progreso)
    const t0 = (s - (b.c[0] * b.k + b.c[1])) / (b.k * b.k + 1)
    const p = [b.c[0] + t0 * b.k, b.c[1] + t0]
    const n = Math.hypot(1, b.k), dir = [1 / n, -b.k / n], L = Math.max(0.003, b.w * 1.5)
    const a = [p[0] - dir[0] * L, p[1] - dir[1] * L], z = [p[0] + dir[0] * L, p[1] + dir[1] * L]
    scan.setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [a, z] } } as any)
    // el haz cubre el ancho de las parcelas (no toda la línea)
    const L2 = b.w * 1.05
    this.moverSatelite(p, L2 * dir[0], L2 * dir[1])
  }

  /** Coloca el satélite sobre el centro de la línea de barrido, con el haz tan ancho como las parcelas. */
  private moverSatelite(p: number[] | null, ddx: number, ddy: number) {
    if (!p) {
      if (this.satVisible) { this.elSat.classList.add('satelite--fuera'); setTimeout(() => { if (!this.satVisible) this.satelite.remove() }, 700) }
      this.satVisible = false
      return
    }
    const ini = this.m.project([p[0] - ddx, p[1] - ddy]), fin = this.m.project([p[0] + ddx, p[1] + ddy])
    const ancho = Math.min(560, Math.max(80, Math.hypot(fin.x - ini.x, fin.y - ini.y)))
    const ang = (Math.atan2(fin.y - ini.y, fin.x - ini.x) * 180) / Math.PI
    this.elSat.style.setProperty('--ancho', `${ancho}px`)
    this.elSat.style.setProperty('--giro', `${((ang + 90) % 180) - 90}deg`)
    this.satelite.setLngLat([p[0], p[1]])
    if (!this.satVisible) { this.elSat.classList.remove('satelite--fuera'); this.satelite.addTo(this.m); this.satVisible = true }
  }
}
