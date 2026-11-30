import { useState } from 'react'

const CAMPOS = [
  ['provincia', 'Prov.'], ['municipio', 'Mun.'], ['poligono', 'Polígono'], ['parcela', 'Parcela'], ['recinto', 'Recinto'],
] as const

/** Búsqueda por referencia SIGPAC: la que el agricultor ya usa en su declaración de la PAC. */
export default function Buscador({ onBuscar, inicial }: { onBuscar: (ref: Record<string, number>) => void; inicial: Record<string, number> }) {
  const [abierto, setAbierto] = useState(false)
  const [ref, setRef] = useState<Record<string, string>>(
    Object.fromEntries(CAMPOS.map(([k]) => [k, String(inicial[k] ?? '')])))
  return (
    <div className="buscador">
      <button className="buscador__boton" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>
        <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><circle cx="9" cy="9" r="6" /><path d="M13.5 13.5L18 18" /></svg>
        <span>Buscar parcela SIGPAC</span>
      </button>
      {abierto && (
        <form className="buscador__form panel" onSubmit={(e) => {
          e.preventDefault()
          onBuscar({ ...Object.fromEntries(CAMPOS.map(([k]) => [k, Number(ref[k] || 0)])), agregado: 0, zona: 0 })
          setAbierto(false)
        }}>
          <p className="sutil">Escribe la referencia tal como aparece en tu declaración de la PAC.</p>
          <div className="buscador__campos">
            {CAMPOS.map(([k, l]) => (
              <label key={k}>
                <span>{l}</span>
                <input inputMode="numeric" pattern="[0-9]*" value={ref[k]} required
                  onChange={(e) => setRef({ ...ref, [k]: e.target.value.replace(/\D/g, '') })} />
              </label>
            ))}
          </div>
          <button className="boton boton--primario" type="submit">Analizar</button>
        </form>
      )}
    </div>
  )
}
