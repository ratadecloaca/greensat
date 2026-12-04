import { useState, type ReactNode } from 'react'
import type { GrupoPot, Potencial, VarPot } from '../lib/types'
import { nombreCultivo } from '../lib/cultivos'
import { COLOR_CLASE, color, css, numero, RAMPA_BRECHA, textoSobre } from '../lib/colors'

function Seccion({ titulo, abierta = false, children }: { titulo: string; abierta?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(abierta)
  return (
    <section className={`seccion ${open ? 'seccion--abierta' : ''}`}>
      <button className="seccion__cab" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>{titulo}</span>
        <svg className="seccion__flecha" viewBox="0 0 12 12" width="12" height="12"><path d="M2 4l4 4 4-4" /></svg>
      </button>
      {open && <div className="seccion__cuerpo">{children}</div>}
    </section>
  )
}

const ESTADOS: Record<string, string> = {
  datos_insuficientes: 'No hay bastantes parcelas del mismo cultivo cerca para entrenar la red.',
  sin_cultivo: 'La parcela no tiene cultivo declarado ni uso SIGPAC con el que compararla.',
  sin_modelo: 'No hay bastantes parcelas de este cultivo en la provincia para entrenar su red.',
  no_preparada: 'Su provincia aún no está preparada en el motor (python -m greensat.motor.precalcular <código>).',
}

function Validacion({ g }: { g: GrupoPot }) {
  if (g.estado !== 'ok' || !g.validacion) return <p className="sutil">{ESTADOS[g.estado]}</p>
  const v = g.validacion
  const bien = Math.abs(v.cobertura - v.objetivo) <= 0.04
  return (
    <div className="validacion">
      <div className="validacion__cifra">
        <b className={bien ? 'ok' : 'regular'}>{numero(v.cobertura)}</b>
        <span>cobertura sobre {v.n.toLocaleString('es-ES')} píxeles apartados (objetivo {numero(v.objetivo)})</span>
      </div>
      <div className="tramos" aria-label="Cobertura por tramos de potencial">
        {v.tramos.map((t, i) => (
          <i key={i} title={`Tramo ${i + 1}: potencial ${numero(t.potencial_medio)} · cobertura ${numero(t.cobertura)}`}
            style={{ height: `${Math.max(8, (t.cobertura - 0.7) / 0.3 * 100)}%` }} />
        ))}
        <hr style={{ bottom: `${(v.objetivo - 0.7) / 0.3 * 100}%` }} />
      </div>
      <span className="sutil">Cobertura por tramos, de menor a mayor potencial. La línea marca el 0,90.</span>
    </div>
  )
}

function Indicador({ activo, titulo, valor, detalle, color: col, onClick }: {
  activo: boolean; titulo: string; valor: string; detalle: string; color: string; onClick: () => void
}) {
  return (
    <button className={`indicador ${activo ? 'indicador--activo' : ''}`} onClick={onClick} aria-pressed={activo}>
      <span className="indicador__titulo"><i style={{ background: col }} />{titulo}</span>
      <b className="indicador__valor">{valor}</b>
      <small>{detalle}</small>
    </button>
  )
}

export default function FichaPotencial({ pot, onCerrar, varPot, setVarPot, verZonas, setVerZonas }: {
  pot: Potencial; onCerrar: () => void
  varPot: VarPot; setVarPot: (v: VarPot) => void; verZonas: boolean; setVerZonas: (b: boolean) => void
}) {
  const t = pot.total
  const grupos = pot.grupos
  const zonas = [...pot.zonas.features].sort((a, b) => b.properties.brecha_media - a.properties.brecha_media)
  const fmtHa = (v: number) => v.toLocaleString('es-ES', { maximumFractionDigits: 2 })
  const desde = new Date(pot.periodo.desde + 'T00:00').getFullYear()

  return (
    <aside className="ficha panel">
      <header className="ficha__cab">
        <div>
          <div className="ficha__ref">Potencial del terreno · red neuronal</div>
          <h2>{t.n_parcelas === 1 ? '1 parcela' : `${t.n_parcelas} parcelas`} · {fmtHa(t.ha_analizadas)} ha</h2>
          <div className="ficha__chips">
            <span className="chip">NDVI de verano {desde}-{new Date(pot.periodo.hasta + 'T00:00').getFullYear()}</span>
            <span className="chip">{pot.radio_km ? `Referencias a ≤ ${pot.radio_km} km` : 'Modelo de tu provincia'}</span>
          </div>
        </div>
        <button className="icono" onClick={onCerrar} aria-label="Cerrar ficha">
          <svg viewBox="0 0 14 14" width="14" height="14"><path d="M3 3l8 8M11 3l-8 8" /></svg>
        </button>
      </header>

      <div className="indicadores" role="group" aria-label="Qué ver en el mapa">
        <Indicador activo={!verZonas && varPot === 'ndvi_medio'} titulo="Actual" color="#98c25a"
          valor={t.ndvi_medio == null ? '—' : numero(t.ndvi_medio)} detalle="NDVI de tus parcelas"
          onClick={() => { setVerZonas(false); setVarPot('ndvi_medio') }} />
        <Indicador activo={!verZonas && varPot === 'potencial'} titulo="Máximo posible" color="#1d6634"
          valor={t.potencial_medio == null ? '—' : numero(t.potencial_medio)} detalle="lo que logran los mejores"
          onClick={() => { setVerZonas(false); setVarPot('potencial') }} />
        <Indicador activo={!verZonas && varPot === 'brecha'} titulo="Brecha"
          color={t.brecha_media == null ? '#ccc' : css(color(RAMPA_BRECHA, t.brecha_media))}
          valor={t.brecha_media == null ? '—' : `${Math.round(t.brecha_media)} %`} detalle="lo que te falta"
          onClick={() => { setVerZonas(false); setVarPot('brecha') }} />
      </div>
      <div className="comparativa">
        <div className="comparativa__barra" aria-hidden="true">
          <i style={{ width: `${t.pct_del_potencial ?? 0}%` }} />
        </div>
        <span>{t.pct_del_potencial == null ? 'Sin datos' : `Rindes al ${Math.round(t.pct_del_potencial)} % de tu máximo`}</span>
        {pot.zonas.features.length > 0 && (
          <button className={`boton boton--peq ${verZonas ? 'boton--primario' : 'boton--suave'}`} onClick={() => setVerZonas(!verZonas)}>
            {verZonas ? 'Ver píxeles' : `Ver ${pot.zonas.features.length} zonas de mejora`}
          </button>
        )}
      </div>

      <div className="ficha__secciones">
        <Seccion titulo="Tus parcelas" abierta>
          <ul className="parcelas-pot">
            {pot.parcelas.map((p) => {
              const r = p.potencial ?? {}
              const ref = p.referencia ?? {}
              return (
                <li key={p.referencia_texto}>
                  <div className="parcelas-pot__cab">
                    <span><b>{ref.poligono != null ? `Pol. ${ref.poligono} · Parc. ${ref.parcela} · Rec. ${ref.recinto}` : p.referencia_texto}</b>
                      <small>{(p.propiedades?.cultivo_nombre as string) || nombreCultivo(p.propiedades?.parc_producto)}{r.ha_analizadas ? ` · ${fmtHa(r.ha_analizadas)} ha` : ''}</small></span>
                    {r.brecha_media != null && (
                      <em style={{ background: css(color(RAMPA_BRECHA, r.brecha_media)), color: textoSobre(color(RAMPA_BRECHA, r.brecha_media)) }}>
                        {Math.round(r.brecha_media)} %</em>
                    )}
                  </div>
                  {r.estado === 'ok' && r.consejo ? (
                    <div className={`aviso aviso--${r.consejo.nivel}`}>
                      <b>{r.consejo.titulo}</b>
                      <p>{r.consejo.texto} NDVI medio {numero(r.ndvi_medio ?? 0)} frente a {numero(r.potencial_medio ?? 0)} posible
                        {r.n_zonas ? ` · ${r.n_zonas} zonas` : ''}.</p>
                    </div>
                  ) : <p className="sutil">{ESTADOS[r.estado ?? ''] ?? 'Sin píxeles válidos.'}</p>}
                </li>
              )
            })}
          </ul>
        </Seccion>

        {zonas.length > 0 && (
          <Seccion titulo={`Zonas de mejora (${zonas.length})`}>
            <table className="tabla-zonas">
              <thead><tr><th>Zona</th><th>Brecha</th><th>Superficie</th><th>NDVI / posible</th></tr></thead>
              <tbody>
                {zonas.slice(0, 12).map((z, i) => (
                  <tr key={i}>
                    <td><i style={{ background: css(COLOR_CLASE[z.properties.clase]) }} />{z.properties.clase_nombre}</td>
                    <td>{Math.round(z.properties.brecha_media)} %</td>
                    <td>{fmtHa(z.properties.ha)} ha</td>
                    <td>{numero(z.properties.ndvi_medio)} / {numero(z.properties.potencial_medio)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <span className="sutil">Activa «Zonas» en el selector de capas para verlas en el mapa.</span>
          </Seccion>
        )}

        {grupos.map((g) => (
          <Seccion key={g.id} titulo={grupos.length > 1 ? `La red · grupo ${g.id + 1} (${g.cultivo_nombre || nombreCultivo(g.producto ?? undefined)})` : 'Qué pesa en tu potencial'}>
            {g.influencia && (
              <ul className="influencia">
                {g.influencia.map((v) => (
                  <li key={v.variable}>
                    <span>{v.nombre}</span>
                    <i><b style={{ width: `${v.peso}%` }} /></i>
                    <small>{v.efecto >= 0 ? '+' : ''}{numero(v.efecto)}</small>
                  </li>
                ))}
              </ul>
            )}
            {g.influencia && <p className="sutil">Cuánto sube (+) o baja (−) el NDVI posible al pasar cada variable de un valor bajo a uno alto de tu zona.</p>}
            <Validacion g={g} />
            <dl className="datos">
              <div><dt>Modelo</dt><dd>{g.origen === 'modelo_provincia' && g.modelo
                ? `${g.modelo.provincia_nombre}, entrenado el ${new Date(g.modelo.entrenado).toLocaleDateString('es-ES')}`
                : 'Entrenado ahora con tus vecinas'}</dd></div>
              <div><dt>Parcelas de referencia</dt><dd>{g.n_referencias}</dd></div>
              <div><dt>Píxeles de entrenamiento</dt><dd>{g.n_muestras.toLocaleString('es-ES')}</dd></div>
              {g.red && <div><dt>Red</dt><dd>{g.red.entradas.length} → {g.red.neuronas} tanh → 1 · {g.red.parametros} parámetros</dd></div>}
            </dl>
          </Seccion>
        ))}

        <Seccion titulo="Cómo se calcula">
          <p className="explica">El techo lo marcan las parcelas con <b>tu mismo cultivo</b> en tu provincia: medimos su NDVI
            de cada verano desde {desde} con Sentinel-2 y hacemos la media. La red de cada provincia y cultivo está entrenada de antemano, así que
            tu consulta solo tiene que medir tus píxeles.</p>
          <p className="explica">Una red neuronal aprende qué NDVI consiguen <b>los mejores (percentil 90)</b> en cada tipo de terreno:
            altitud, pendiente, orientación, humedad topográfica (TWI) y clima medio (temperatura y lluvia). La <b>brecha</b> es lo que le falta a cada píxel
            de tu parcela para llegar a ese techo.</p>
          <p className="explica">El NDVI mide vigor, no cosecha: la brecha indica dónde mirar primero, no la causa.</p>
        </Seccion>
      </div>

      <footer className="ficha__fuentes">{pot.fuentes.join(' · ')}</footer>
    </aside>
  )
}
