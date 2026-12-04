import { useState } from 'react'
import type { VarPot } from '../lib/types'
import { COLOR_CLASE, VARIABLES_POT, css, gradiente } from '../lib/colors'

const OPCIONES = Object.keys(VARIABLES_POT) as VarPot[]
const CLASES = ['< 10 %', '10-20 %', '20-30 %', '≥ 30 %']

/** Capas del modo potencial: qué representan las columnas, zonas de mejora y vista 3D. */
export default function SelectorPotencial(props: {
  varPot: VarPot; setVarPot: (v: VarPot) => void
  verZonas: boolean; setVerZonas: (b: boolean) => void
  vista3d: boolean; setVista3d: (b: boolean) => void
  rango: [number, number]
}) {
  const [abierto, setAbierto] = useState(false)
  const v = VARIABLES_POT[props.varPot]
  const [lo, hi] = props.rango
  const ext = v.extremos(lo, hi)
  return (
    <div className={`capas panel ${abierto ? 'capas--abierto' : ''}`}>
      <button className="capas__cab" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <path d="M10 2l8 4-8 4-8-4 8-4zM2 10l8 4 8-4M2 14l8 4 8-4" />
        </svg>
        <span>{props.verZonas ? 'Zonas de mejora' : v.nombre}</span>
      </button>
      {props.verZonas ? (
        <div className="leyenda leyenda--clases">
          {CLASES.map((c, i) => (
            <span key={c}><i style={{ background: css(COLOR_CLASE[i]) }} />{c}</span>
          ))}
          <small className="sutil">Brecha media de cada zona</small>
        </div>
      ) : (
        <div className="leyenda">
          <div className="leyenda__barra" style={{ background: gradiente(v.rampa(lo, hi)) }} />
          <div className="leyenda__ext"><span>{ext[0]}</span><span>{ext[1]}</span></div>
        </div>
      )}
      {abierto && (
        <div className="capas__cuerpo">
          <div className="segmentado" role="radiogroup" aria-label="Ver">
            <button role="radio" aria-checked={!props.verZonas} className={!props.verZonas ? 'activo' : ''}
              onClick={() => props.setVerZonas(false)}>Píxeles</button>
            <button role="radio" aria-checked={props.verZonas} className={props.verZonas ? 'activo' : ''}
              onClick={() => props.setVerZonas(true)}>Zonas</button>
          </div>
          {!props.verZonas && (
            <label className="desplegable">
              <span>Color y altura</span>
              <select value={props.varPot} onChange={(e) => props.setVarPot(e.target.value as VarPot)}>
                {OPCIONES.map((o) => <option key={o} value={o}>{VARIABLES_POT[o].nombre}</option>)}
              </select>
            </label>
          )}
          <label className="interruptor">
            <input type="checkbox" checked={props.vista3d} onChange={(e) => props.setVista3d(e.target.checked)} />
            <span>Vista 3D</span>
          </label>
        </div>
      )}
    </div>
  )
}
