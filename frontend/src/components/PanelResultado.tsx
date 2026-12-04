import { useMemo, useState } from 'react'
import type { ColorPot, ParcelaCat, Potencial } from '../lib/types'
import { color, css, gradiente, numero } from '../lib/colors'
import { RAMPA_VERDE, RAMPA_ZONAS, nombreCat, resumenCat, type InfoCultivo } from '../lib/capas'

const ha = (v: number) => v.toLocaleString('es-ES', { maximumFractionDigits: 1 })
/** Lectura del NDVI de verano para un agricultor. */
const lectura = (v: number) => (v < 0.2 ? 'suelo casi desnudo' : v < 0.35 ? 'vegetación escasa' : v < 0.5 ? 'vegetación media' : v < 0.65 ? 'vegetación buena' : 'vegetación densa')

const VER: [ColorPot, string][] = [['actual', 'Actual'], ['potencial', 'Potencial'], ['brecha', 'Brecha'], ['zonas', 'Zonas'], ['cultivo', 'Cultivos']]

/** Panel derecho: el resultado del cálculo (solo aparece después de calcular). */
export default function PanelResultado({ pot, parcelas, cultivos, ver, setVer, rango, onEnfocar, onCerrar }: {
  pot: Potencial | null; parcelas: ParcelaCat[]; cultivos: Map<number, InfoCultivo>
  ver: ColorPot; setVer: (v: ColorPot) => void; rango: [number, number]; onEnfocar: (ref: string) => void; onCerrar: () => void
}) {
  const [como, setComo] = useState(false)
  const t = pot?.total
  const resumen = useMemo(() => parcelas.map((c) => ({ c, r: resumenCat(c, pot) })), [parcelas, pot])
  const haTot = resumen.reduce((a, x) => a + x.r.ha, 0)
  const desde = pot?.periodo.desde.slice(0, 4), hasta = pot?.periodo.hasta.slice(0, 4)
  const act = t?.ndvi_medio ?? null, pm = t?.potencial_medio ?? null, br = t?.brecha_media ?? null
  const comparable = t?.ndvi_con_modelo ?? act
  const [lo, hi] = rango

  return (
    <aside className="resultado panel" aria-label="Resultado">
      <header className="resultado__cab">
        <div>
          <h2>Resultado</h2>
          <span>{parcelas.length} {parcelas.length === 1 ? 'parcela' : 'parcelas'} · {ha(haTot)} ha con datos{desde ? ` · veranos ${desde}–${hasta}` : ''}</span>
        </div>
        <button className="icono" onClick={onCerrar} aria-label="Cerrar el resultado">
          <svg viewBox="0 0 14 14" width="14" height="14"><path d="M3 3l8 8M11 3l-8 8" /></svg>
        </button>
      </header>

      <div className="resultado__kpis">
        <button className={`kpi ${ver === 'actual' ? 'kpi--activo' : ''}`} onClick={() => setVer('actual')}>
          <span>Actual</span>
          <b>{act == null ? '—' : numero(act)}</b>
          <small>{act == null ? 'sin datos' : lectura(act)}</small>
        </button>
        <button className={`kpi ${ver === 'potencial' ? 'kpi--activo' : ''}`} onClick={() => setVer('potencial')} disabled={pm == null}>
          <span>Potencial</span>
          <b>{pm == null ? '—' : numero(pm)}</b>
          <small>{pm == null ? 'sin modelo' : 'lo que logran los mejores'}</small>
        </button>
        <button className={`kpi kpi--brecha ${ver === 'brecha' || ver === 'zonas' ? 'kpi--activo' : ''}`} onClick={() => setVer('brecha')} disabled={br == null}
          style={{ ['--c' as any]: br == null ? '#ccc' : css(color(RAMPA_ZONAS, br)) }}>
          <span>Brecha</span>
          <b>{br == null ? '—' : `${Math.round(br)} %`}</b>
          <small>{br == null ? 'sin modelo' : 'lo que te falta'}</small>
        </button>
      </div>

      {comparable != null && pm != null && (
        <div className="resultado__medidor" aria-label={`Rindes al ${Math.round(100 * comparable / pm)} % de tu potencial`}>
          <div><i style={{ width: `${Math.min(100, 100 * comparable / pm)}%` }} /></div>
          <span>Estás al <b>{Math.round(Math.min(100, 100 * comparable / pm))} %</b> de lo que podría dar tu terreno</span>
        </div>
      )}

      <div className="resultado__ver">
        <span>Ver en el mapa</span>
        <div className="segmentos" role="radiogroup">
          {VER.map(([id, txt]) => (
            <button key={id} role="radio" aria-checked={ver === id} className={ver === id ? 'activo' : ''} onClick={() => setVer(id)}
              disabled={(id === 'potencial' || id === 'brecha' || id === 'zonas') && pm == null}>{txt}</button>
          ))}
        </div>
        {ver === 'cultivo' ? (
          <ul className="resultado__cultivos">
            {[...cultivos.values()].map((c) => <li key={c.producto}><i style={{ background: css(c.color) }} />{c.nombre}</li>)}
          </ul>
        ) : (
          <div className="resultado__rampa">
            <div style={{ background: gradiente(ver === 'brecha' || ver === 'zonas' ? RAMPA_ZONAS : RAMPA_VERDE(lo, hi)) }} />
            {ver === 'brecha' || ver === 'zonas'
              ? <><span>0 % · como los mejores</span><span>65 % o más</span></>
              : <><span>{numero(lo)} · poca vegetación</span><span>{numero(hi)} · mucha</span></>}
          </div>
        )}
      </div>

      <h3 className="resultado__titulo">Tus parcelas</h3>
      <ul className="resultado__parcelas">
        {resumen.map(({ c, r }) => (
          <li key={c.refcat} onClick={() => onEnfocar(c.refcat)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onEnfocar(c.refcat)}>
            <div className="resultado__fila">
              <b>{nombreCat(c.refcat, c.tipo)}</b>
              {r.brecha != null && <em style={{ background: css(color(RAMPA_ZONAS, r.brecha)) }}>{Math.round(r.brecha)} %</em>}
            </div>
            {c.estado === 'urbano' ? <small className="resultado__aviso">Suelo urbano: no tiene uso agrícola en el SIGPAC.</small>
              : c.estado === 'sin_declarar' ? <small className="resultado__aviso">Sin cultivo declarado en el SIGPAC: no se puede comparar.</small>
                : (
                  <>
                    <div className="resultado__chips">
                      {r.productos.map((p) => {
                        const i = cultivos.get(p)
                        return <span key={p}><i style={{ background: i ? css(i.color) : '#aaa' }} />{i?.nombre ?? `Cultivo ${p}`}</span>
                      })}
                      <span className="resultado__declarado">Declarado en SIGPAC</span>
                    </div>
                    {r.actual != null && (
                      <div className="resultado__valores">
                        <span>Actual <b>{numero(r.actual)}</b></span>
                        <span>Potencial <b>{r.potencial == null ? '—' : numero(r.potencial)}</b></span>
                        <span>{ha(r.ha)} ha</span>
                      </div>
                    )}
                    {r.ampliadas.length > 0 && (
                      <small className="resultado__nota">Pocas parcelas de {r.ampliadas.join(', ')} en tu provincia: se ha ampliado el radio de búsqueda.</small>
                    )}
                    {r.sinDatos.length > 0 && (
                      <small className="resultado__aviso">No hay parcelas suficientes de {r.sinDatos.join(', ')} ni en toda España para entrenar
                        su red: solo se muestra la vegetación actual.</small>
                    )}
                    {r.sinModelo.length > 0 && (
                      <small className="resultado__aviso">Sin red para {r.sinModelo.join(', ')}: solo vegetación actual.</small>
                    )}
                  </>
                )}
          </li>
        ))}
      </ul>

      <button className="resultado__como" onClick={() => setComo(!como)} aria-expanded={como}>¿Cómo se calcula?</button>
      {como && (
        <p className="resultado__explica">
          <b>Actual</b>: NDVI medio de los veranos ({desde}–{hasta}) con Sentinel-2, píxel a píxel (10 m), sin la franja de 10 m del linde.
          <b> Potencial</b>: lo que alcanza el 10 % mejor de las parcelas del mismo cultivo y provincia con el mismo terreno
          (altitud, pendiente, orientación, humedad topográfica y clima), según una red neuronal entrenada con recintos SIGPAC.
          Si en la provincia hay pocas parcelas de ese cultivo, se amplía el radio (50, 100, 200, 400 km y toda España) hasta tener datos.
          <b> Brecha</b>: cuánto falta para llegar a ese potencial.
        </p>
      )}
    </aside>
  )
}
