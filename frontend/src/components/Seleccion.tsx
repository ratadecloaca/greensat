import type { Parcela, Potencial } from '../lib/types'
import { nombreCultivo } from '../lib/cultivos'
import type { InfoCultivo } from '../lib/capas'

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

/** Mi parcela: los recintos de la parcela (o parcelas) del agricultor, cada uno con el color de su cultivo. */
export default function Seleccion({ lista, potencial, cargando, cultivos, onQuitar, onVaciar, onEnfocar }: {
  lista: Parcela[]; potencial: Potencial | null; cargando: boolean; cultivos: Map<number, InfoCultivo>
  onQuitar: (p: Parcela) => void; onVaciar: () => void; onEnfocar: (ref: string) => void
}) {
  const brecha = (ref: string) => potencial?.parcelas.find((q) => q.referencia_texto === ref)?.potencial.brecha_media
  const parcelas = new Set(lista.map((p) => `${p.referencia.poligono}:${p.referencia.parcela}`)).size
  return (
    <aside className="seleccion panel" aria-label="Mi parcela">
      <div className="seleccion__cab">
        <span>Mi parcela {lista.length > 0 && <b>{lista.length}</b>}</span>
        {lista.length > 0 && <button className="enlace" onClick={onVaciar}>Vaciar</button>}
      </div>
      {lista.length === 0 ? (
        <p className="sutil seleccion__vacia">Toca tu parcela en el mapa o búscala por su referencia SIGPAC. Se analizan todos
          sus recintos, aunque tengan cultivos distintos. Puedes añadir más parcelas de tu explotación.</p>
      ) : (
        <>
          <p className="sutil seleccion__vacia">{parcelas === 1 ? '1 parcela' : `${parcelas} parcelas`} · {lista.length === 1 ? '1 recinto' : `${lista.length} recintos`}{cargando ? ' · analizando…' : ''}</p>
          <ul className="seleccion__lista">
            {lista.map((p) => {
              const b = brecha(p.referencia_texto)
              const r = p.referencia
              const prod = Number(p.propiedades.parc_producto)
              const c = cultivos.get(prod)
              return (
                <li key={p.referencia_texto} onClick={() => onEnfocar(p.referencia_texto)} style={{ cursor: 'pointer' }}>
                  <i className="seleccion__color" style={{ background: c ? `rgb(${c.color.join(',')})` : '#999' }} />
                  <span>
                    <b>Pol. {r.poligono} · Parc. {r.parcela} · Rec. {r.recinto}</b>
                    <small>{(p.propiedades.cultivo_nombre as string) || nombreCultivo(p.propiedades.parc_producto)}{ha(p) ? ` · ${ha(p)}` : ''}</small>
                  </span>
                  {b != null && <em title="Brecha media">{Math.round(b)} %</em>}
                  <button className="icono icono--peq" onClick={(e) => { e.stopPropagation(); onQuitar(p) }} aria-label="Quitar recinto">
                    <svg viewBox="0 0 14 14" width="12" height="12"><path d="M3 3l8 8M11 3l-8 8" /></svg>
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </aside>
  )
}
