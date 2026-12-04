import type { Parcela, Potencial } from '../lib/types'
import { nombreCultivo } from '../lib/cultivos'

/** Superficie aproximada a partir de la geometría (sirve para cualquier recinto, declarado o no). */
const ha = (p: Parcela) => {
  const polys: number[][][][] = p.geometry.type === 'Polygon' ? [p.geometry.coordinates] : p.geometry.coordinates
  let m2 = 0
  for (const poly of polys) poly.forEach((anillo, k) => {
    const lat0 = (anillo[0][1] * Math.PI) / 180
    let a = 0
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) a += anillo[j][0] * anillo[i][1] - anillo[i][0] * anillo[j][1]
    m2 += (k === 0 ? 1 : -1) * Math.abs(a / 2) * 111320 * 111320 * Math.cos(lat0)
  })
  return m2 > 0 ? `${(m2 / 10000).toLocaleString('es-ES', { maximumFractionDigits: 2 })} ha` : null
}

/** Parcelas elegidas para calcular el potencial. Se añaden tocándolas en el mapa o por referencia SIGPAC. */
export default function Seleccion({ lista, potencial, cargando, maximo, onQuitar, onVaciar, onCalcular }: {
  lista: Parcela[]; potencial: Potencial | null; cargando: boolean; maximo: number
  onQuitar: (p: Parcela) => void; onVaciar: () => void; onCalcular: () => void
}) {
  const brecha = (ref: string) => potencial?.parcelas.find((q) => q.referencia_texto === ref)?.potencial.brecha_media
  return (
    <aside className="seleccion panel" aria-label="Parcelas elegidas">
      <div className="seleccion__cab">
        <span>Parcelas elegidas <b>{lista.length}</b></span>
        {lista.length > 0 && <button className="enlace" onClick={onVaciar}>Vaciar</button>}
      </div>
      {lista.length === 0 ? (
        <p className="sutil seleccion__vacia">Toca en el mapa todas las parcelas que quieras, de uno o varios cultivos.
          Vuelve a tocar una para quitarla.</p>
      ) : (
        <ul className="seleccion__lista">
          {lista.map((p) => {
            const b = brecha(p.referencia_texto)
            const r = p.referencia
            return (
              <li key={p.referencia_texto}>
                <span>
                  <b>Pol. {r.poligono} · Parc. {r.parcela} · Rec. {r.recinto}</b>
                  <small>{(p.propiedades.cultivo_nombre as string) || nombreCultivo(p.propiedades.parc_producto)}{ha(p) ? ` · ${ha(p)}` : ''}</small>
                </span>
                {b != null && <em title="Brecha media">{Math.round(b)} %</em>}
                <button className="icono icono--peq" onClick={() => onQuitar(p)} aria-label="Quitar parcela">
                  <svg viewBox="0 0 14 14" width="12" height="12"><path d="M3 3l8 8M11 3l-8 8" /></svg>
                </button>
              </li>
            )
          })}
        </ul>
      )}
      <div className="seleccion__pie">
        <button className="boton boton--primario" disabled={!lista.length || cargando} onClick={onCalcular}>
          {cargando ? 'Calculando…' : potencial ? 'Recalcular potencial' : 'Calcular potencial'}
        </button>
        <small className="sutil">Máximo {maximo} parcelas por consulta</small>
      </div>
    </aside>
  )
}
