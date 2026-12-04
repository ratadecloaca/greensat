import { useState } from 'react'
import type { ParcelaCat, Potencial } from '../lib/types'
import { ESTADO_SIGPAC, RAMPA_ZONAS, nombreCat, type InfoCultivo } from '../lib/capas'
import { color, css } from '../lib/colors'

const ha = (m2: number) => (m2 / 10000).toLocaleString('es-ES', { maximumFractionDigits: 2 })

/** Brecha media de una parcela catastral: media de sus recintos SIGPAC, ponderada por píxeles. */
export function brechaParcela(c: ParcelaCat, pot: Potencial | null): number | null {
  if (!pot || !c.recintos.length) return null
  const refs = new Set(c.recintos)
  let n = 0, s = 0
  for (const p of pot.parcelas) {
    const r = p.potencial
    if (refs.has(p.referencia_texto) && r.estado === 'ok' && r.n_pixeles) { n += r.n_pixeles; s += (r.brecha_media ?? 0) * r.n_pixeles }
  }
  return n ? s / n : null
}

/** Panel izquierdo: las parcelas catastrales que forman mi explotación y el botón para añadir más. */
export default function Explotacion({ lista, potencial, cultivos, anadiendo, setAnadiendo, cargando, onQuitar, onVaciar,
  onEnfocar, onReferencia }: {
  lista: ParcelaCat[]; potencial: Potencial | null; cultivos: Map<number, InfoCultivo>
  anadiendo: boolean; setAnadiendo: (b: boolean) => void; cargando: boolean
  onQuitar: (c: ParcelaCat) => void; onVaciar: () => void; onEnfocar: (ref: string) => void
  onReferencia: (refcat: string) => Promise<boolean>
}) {
  const [ref, setRef] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const totalHa = lista.reduce((a, c) => a + c.area_m2, 0)

  const buscar = async (e: React.FormEvent) => {
    e.preventDefault()
    const r = ref.replace(/\s/g, '').toUpperCase()
    if (r.length < 14) { setError('La referencia catastral tiene 14 caracteres (p. ej. 23035A00500109).'); return }
    setBuscando(true); setError(null)
    const ok = await onReferencia(r)
    setBuscando(false)
    if (ok) setRef('')
    else setError('El Catastro no tiene ninguna parcela con esa referencia.')
  }

  return (
    <aside className="explotacion panel" aria-label="Mi explotación">
      <header className="explotacion__cab">
        <div>
          <h2>Mi explotación</h2>
          <span className="sutil">{lista.length ? `${lista.length} ${lista.length === 1 ? 'parcela' : 'parcelas'} · ${ha(totalHa)} ha` : 'Aún no has añadido parcelas'}
            {cargando ? ' · analizando…' : ''}</span>
        </div>
        {lista.length > 0 && <button className="enlace" onClick={onVaciar}>Vaciar</button>}
      </header>

      <button className={`boton ${anadiendo ? 'boton--suave' : 'boton--primario'} explotacion__anadir`} onClick={() => setAnadiendo(!anadiendo)}
        aria-pressed={anadiendo}>
        {anadiendo ? 'Listo' : '+ Añadir parcelas'}
      </button>
      {anadiendo && (
        <div className="explotacion__modo">
          <p>Toca en el mapa las parcelas que quieras añadir. Si tocas una que ya está, se quita.</p>
          <form onSubmit={buscar} className="explotacion__ref">
            <input value={ref} onChange={(e) => { setRef(e.target.value); setError(null) }} placeholder="o escribe su referencia catastral"
              maxLength={20} aria-label="Referencia catastral" spellCheck={false} />
            <button className="boton boton--primario boton--peq" disabled={buscando}>{buscando ? '…' : 'Añadir'}</button>
          </form>
          {error && <small className="explotacion__error">{error}</small>}
        </div>
      )}

      <ul className="explotacion__lista">
        {lista.map((c) => {
          const est = ESTADO_SIGPAC[c.estado]
          const b = brechaParcela(c, potencial)
          return (
            <li key={c.refcat} onClick={() => onEnfocar(c.refcat)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onEnfocar(c.refcat)}>
              <div className="explotacion__fila">
                <span className="explotacion__colores" aria-hidden="true">
                  {c.productos.length ? c.productos.slice(0, 4).map((p) => (
                    <i key={p} style={{ background: cultivos.get(p) ? css(cultivos.get(p)!.color) : '#c9c2b0' }} />
                  )) : <i style={{ background: c.estado === 'urbano' ? '#8a8e94' : '#d6c496' }} />}
                </span>
                <span className="explotacion__nombre">
                  <b>{nombreCat(c.refcat, c.tipo)}</b>
                  <small>{c.refcat}</small>
                </span>
                {b != null && <em className="explotacion__brecha" style={{ background: css(color(RAMPA_ZONAS, b)) }} title="Brecha media">{Math.round(b)} %</em>}
                <button className="icono icono--peq" onClick={(e) => { e.stopPropagation(); onQuitar(c) }} aria-label={`Quitar ${c.refcat}`}>
                  <svg viewBox="0 0 14 14" width="12" height="12"><path d="M3 3l8 8M11 3l-8 8" /></svg>
                </button>
              </div>
              <span className={`insignia ${est.clase}`}>{est.texto}</span>
              <small className="explotacion__cultivos">{[...c.cultivos, `${ha(c.area_m2)} ha`].join(' · ')}</small>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
