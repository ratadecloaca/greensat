import maplibregl from 'maplibre-gl'

/** Tramo de la línea de barrido sobre el terreno: [extremo A, extremo B] en lon/lat. */
export type Tramo = [[number, number], [number, number]]

// Mini satélite con los colores de GreenSat: paneles esmeralda, cuerpo arena, lente y antena en oro.
const SVG = `<svg viewBox="0 0 120 64" width="68" height="36" aria-hidden="true">
  <g class="satelite__panel"><rect x="3" y="22" width="36" height="20" rx="2.5"/><path d="M15 22v20M27 22v20M3 32h36"/></g>
  <g class="satelite__panel"><rect x="81" y="22" width="36" height="20" rx="2.5"/><path d="M93 22v20M105 22v20M81 32h36"/></g>
  <path d="M39 32h10M71 32h10" class="satelite__brazo"/>
  <path d="M60 18V7" class="satelite__brazo satelite__brazo--fino"/><circle cx="60" cy="6" r="3" class="satelite__antena"/>
  <rect x="49" y="18" width="22" height="28" rx="4.5" class="satelite__cuerpo"/>
  <path d="M53 25h14" class="satelite__franja"/>
  <circle cx="60" cy="50" r="4.2" class="satelite__lente"/></svg>`

/**
 * Satélite que sobrevuela la línea de barrido y la ilumina con su haz. Es un marcador HTML de MapLibre,
 * así que se mueve con el mapa sin redibujar ninguna capa (va fluido también en móviles modestos).
 */
export class Satelite {
  private marca: maplibregl.Marker
  private el: HTMLDivElement
  private visible = false
  private retirada = 0

  constructor(private m: maplibregl.Map) {
    const el = document.createElement('div')
    el.className = 'satelite satelite--fuera'
    el.innerHTML = `<div class="satelite__todo"><div class="satelite__nave">${SVG}</div><div class="satelite__haz"></div></div>`
    this.el = el
    this.marca = new maplibregl.Marker({ element: el, anchor: 'bottom', pitchAlignment: 'viewport', rotationAlignment: 'viewport' })
  }

  /** Coloca el satélite sobre el centro del tramo; con `null` se desvanece. */
  mover(tramo: Tramo | null) {
    if (!tramo) {
      if (this.visible) {
        this.visible = false
        this.el.classList.add('satelite--fuera')
        clearTimeout(this.retirada)
        this.retirada = window.setTimeout(() => { if (!this.visible) this.marca.remove() }, 650)
      }
      return
    }
    const [a, b] = tramo
    const pa = this.m.project(a), pb = this.m.project(b)
    const dx = pb.x - pa.x, dy = pb.y - pa.y
    // El haz baja en vertical y su base cubre lo que ocupa la línea en horizontal
    const ancho = Math.min(520, Math.max(70, Math.abs(dx) + Math.abs(dy) * 0.35))
    let ang = (Math.atan2(dy, dx) * 180) / Math.PI
    if (ang > 90) ang -= 180
    if (ang < -90) ang += 180
    this.el.style.setProperty('--ancho', `${ancho.toFixed(0)}px`)
    this.el.style.setProperty('--giro', `${Math.max(-16, Math.min(16, ang * 0.3)).toFixed(1)}deg`)
    this.marca.setLngLat([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
    if (!this.visible) {
      this.visible = true
      clearTimeout(this.retirada)
      this.marca.addTo(this.m)
      // un fotograma después, para que el fundido de entrada se vea
      requestAnimationFrame(() => { if (this.visible) this.el.classList.remove('satelite--fuera') })
    }
  }

  quitar() {
    clearTimeout(this.retirada)
    this.marca.remove()
  }
}
