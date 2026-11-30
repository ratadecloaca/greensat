import { useState } from 'react'
import type { Variable } from '../lib/types'
import { VARIABLES, gradiente } from '../lib/colors'

const OPCIONES = Object.keys(VARIABLES) as Variable[]

function Desplegable({ etiqueta, valor, onChange }: { etiqueta: string; valor: Variable; onChange: (v: Variable) => void }) {
  return (
    <label className="desplegable">
      <span>{etiqueta}</span>
      <select value={valor} onChange={(e) => onChange(e.target.value as Variable)}>
        {OPCIONES.map((o) => <option key={o} value={o}>{VARIABLES[o].nombre}</option>)}
      </select>
    </label>
  )
}

export default function SelectorCapas(props: {
  colorVar: Variable; alturaVar: Variable; vista3d: boolean
  setColor: (v: Variable) => void; setAltura: (v: Variable) => void; setVista3d: (b: boolean) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const v = VARIABLES[props.colorVar]
  return (
    <div className={`capas panel ${abierto ? 'capas--abierto' : ''}`}>
      <button className="capas__cab" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
          <path d="M10 2l8 4-8 4-8-4 8-4zM2 10l8 4 8-4M2 14l8 4 8-4" />
        </svg>
        <span>{v.nombre}</span>
      </button>
      <div className="leyenda">
        <div className="leyenda__barra" style={{ background: gradiente(v.rampa) }} />
        <div className="leyenda__ext"><span>{v.extremos[0]}</span><span>{v.extremos[1]}</span></div>
      </div>
      {abierto && (
        <div className="capas__cuerpo">
          <Desplegable etiqueta="Color" valor={props.colorVar} onChange={props.setColor} />
          <Desplegable etiqueta="Altura de columnas" valor={props.alturaVar} onChange={props.setAltura} />
          <label className="interruptor">
            <input type="checkbox" checked={props.vista3d} onChange={(e) => props.setVista3d(e.target.checked)} />
            <span>Vista 3D</span>
          </label>
        </div>
      )}
    </div>
  )
}
