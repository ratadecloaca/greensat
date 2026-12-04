import { useState } from 'react'
import type { ParcelaCat } from '../lib/types'
import { nombreCat } from '../lib/capas'

/** Panel izquierdo: solo las parcelas elegidas y el botón de calcular. Ningún dato hasta calcular. */
export default function MisParcelas({ lista, pendiente, calculando, hayResultado, onQuitar, onVaciar, onEnfocar, onReferencia, onCalcular }: {
  lista: ParcelaCat[]; pendiente: boolean; calculando: boolean; hayResultado: boolean
  onQuitar: (c: ParcelaCat) => void; onVaciar: () => void; onEnfocar: (ref: string) => void
  onReferencia: (refcat: string) => Promise<boolean>; onCalcular: () => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [ref, setRef] = useState('')
  const [estado, setEstado] = useState<'' | 'buscando' | 'error'>('')

  const buscar = async (e: React.FormEvent) => {
    e.preventDefault()
    const r = ref.replace(/\s/g, '').toUpperCase()
    if (r.length < 14) { setEstado('error'); return }
    setEstado('buscando')
    const ok = await onReferencia(r)
    setEstado(ok ? '' : 'error')
    if (ok) { setRef(''); setAbierto(false) }
  }

  return (
    <aside className="mis-parcelas panel" aria-label="Mis parcelas">
      <header>
        <h2>Mis parcelas{lista.length > 0 && <span className="contador">{lista.length}</span>}</h2>
        {lista.length > 0 && <button className="enlace" onClick={onVaciar}>Vaciar</button>}
      </header>

      {lista.length === 0 ? (
        <div className="mis-parcelas__vacio">
          <svg viewBox="0 0 48 48" width="40" height="40" aria-hidden="true">
            <path d="M8 34l12-6 8 4 12-6v-14l-12 6-8-4-12 6z" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" />
            <path d="M20 14v14M28 18v14" stroke="currentColor" strokeWidth="2.2" />
          </svg>
          <p><b>Toca tus parcelas en el mapa</b> para añadirlas. Puedes elegir todas las que quieras, de cualquier cultivo.</p>
        </div>
      ) : (
        <ul className="mis-parcelas__lista">
          {lista.map((c) => (
            <li key={c.refcat}>
              <button className="mis-parcelas__item" onClick={() => onEnfocar(c.refcat)} title="Ver en el mapa">
                <span className="mis-parcelas__marca" aria-hidden="true" />
                <span><b>{nombreCat(c.refcat, c.tipo)}</b><small>{c.refcat}</small></span>
              </button>
              <button className="icono icono--peq" onClick={() => onQuitar(c)} aria-label={`Quitar ${c.refcat}`}>
                <svg viewBox="0 0 14 14" width="12" height="12"><path d="M3 3l8 8M11 3l-8 8" /></svg>
              </button>
            </li>
          ))}
        </ul>
      )}

      {abierto ? (
        <form className="mis-parcelas__ref" onSubmit={buscar}>
          <input autoFocus value={ref} onChange={(e) => { setRef(e.target.value); setEstado('') }} placeholder="23035A00500109"
            maxLength={20} spellCheck={false} aria-label="Referencia catastral" />
          <button className="boton boton--suave boton--peq" disabled={estado === 'buscando'}>{estado === 'buscando' ? '…' : 'Añadir'}</button>
          {estado === 'error' && <small>No encuentro esa referencia (son 14 caracteres).</small>}
        </form>
      ) : (
        <button className="enlace mis-parcelas__abrir" onClick={() => setAbierto(true)}>+ Añadir por referencia catastral</button>
      )}

      <button className="boton boton--primario mis-parcelas__calcular" disabled={!lista.length || calculando || (hayResultado && !pendiente)}
        onClick={onCalcular}>
        {calculando ? <><span className="girando" /> Calculando…</>
          : hayResultado && !pendiente ? 'Calculado' : hayResultado ? 'Recalcular' : `Calcular${lista.length ? ` ${lista.length} ${lista.length === 1 ? 'parcela' : 'parcelas'}` : ''}`}
      </button>
      {calculando && <small className="mis-parcelas__espera">Si algún cultivo tiene pocas parcelas en tu provincia, se entrena su red
        ampliando el radio de búsqueda. La primera vez puede tardar un poco.</small>}
    </aside>
  )
}
