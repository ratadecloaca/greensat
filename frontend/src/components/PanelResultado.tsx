import { useMemo } from 'react'
import type { ColorPot, ParcelaCat, Potencial } from '../lib/types'
import { color, css, gradiente, numero } from '../lib/colors'
import { RAMPA_VERDE, RAMPA_ZONAS, nombreCat, resumenCat, type InfoCultivo } from '../lib/capas'

const ha = (v: number) => v.toLocaleString('es-ES', { maximumFractionDigits: 1 })
/** Lectura del NDVI de verano para un agricultor. */
const lectura = (v: number) => (v < 0.2 ? 'suelo casi desnudo' : v < 0.35 ? 'vegetación escasa' : v < 0.5 ? 'vegetación media' : v < 0.65 ? 'vegetación buena' : 'vegetación densa')

/** Panel derecho: el resultado del cálculo (solo aparece después de calcular). */
export default function PanelResultado({ pot, potCompleto, parcelas, cultivos, parcelaActiva, onActivar, onVerTodas,
  ver, setVer, rango, onCerrar }: {
  pot: Potencial | null; potCompleto: Potencial | null; parcelas: ParcelaCat[]; cultivos: Map<number, InfoCultivo>
  parcelaActiva: string | null; onActivar: (ref: string) => void; onVerTodas: () => void
  ver: ColorPot; setVer: (v: ColorPot) => void; rango: [number, number]; onCerrar: () => void
}) {
  const t = pot?.total
  const resumen = useMemo(() => parcelas.map((c) => ({ c, r: resumenCat(c, potCompleto) })), [parcelas, potCompleto])
  const activa = resumen.find(({ c }) => c.refcat === parcelaActiva)?.c ?? null
  const resumenVista = activa ? resumen.filter(({ c }) => c.refcat === activa.refcat) : resumen
  const haTot = resumenVista.reduce((a, x) => a + x.r.ha, 0)
  const desde = pot?.periodo.desde.slice(0, 4), hasta = pot?.periodo.hasta.slice(0, 4)
  const act = t?.ndvi_medio ?? null, pm = t?.potencial_medio ?? null, br = t?.brecha_media ?? null
  const comparable = t?.ndvi_con_modelo ?? act
  const [lo, hi] = rango

  return (
    <aside className="resultado panel" aria-label="Resultado">
      <header className="resultado__cab">
        <div>
          <h2>{activa ? 'Resultado individual' : parcelas.length > 1 ? 'Resultado conjunto' : 'Resultado'}</h2>
          <span>{activa ? `${nombreCat(activa.refcat, activa.tipo)} · 1 de ${parcelas.length}`
            : `${parcelas.length} ${parcelas.length === 1 ? 'parcela' : 'parcelas'}`} · {ha(haTot)} ha con datos{desde ? ` · veranos ${desde}–${hasta}` : ''}</span>
          {activa && parcelas.length > 1 && <button className="resultado__todas" onClick={onVerTodas}>Ver todas juntas ({parcelas.length})</button>}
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

      <div className="resultado__extras" role="group" aria-label="Otras vistas del mapa">
        <button type="button" className={`resultado__extra ${ver === 'zonas' ? 'activo' : ''}`} aria-pressed={ver === 'zonas'}
          disabled={pm == null} onClick={() => setVer(ver === 'zonas' ? 'brecha' : 'zonas')}>
          <svg className="resultado__icono" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3.5 6.5 9 4l6 2.5 5.5-2.5v13.5L15 20l-6-2.5-5.5 2.5z" />
            <path d="M9 4v13.5M15 6.5V20" />
            <path d="M3.5 12.5 9 11l6 2 5.5-1.5" className="resultado__icono-fino" />
          </svg>
          <b>Zonas de mejora</b>
        </button>
        <button type="button" className={`resultado__extra ${ver === 'cultivo' ? 'activo' : ''}`} aria-pressed={ver === 'cultivo'}
          onClick={() => setVer(ver === 'cultivo' ? 'actual' : 'cultivo')}>
          <svg className="resultado__icono" viewBox="0 0 24 24" aria-hidden="true">
            <path d="m12 3.5 8.5 4.5-8.5 4.5L3.5 8z" />
            <path d="m3.5 12 8.5 4.5 8.5-4.5" />
            <path d="m3.5 16 8.5 4.5 8.5-4.5" />
          </svg>
          <b>Por cultivo</b>
        </button>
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

      <h3 className="resultado__titulo">Tus parcelas</h3>
      <ul className="resultado__parcelas">
        {resumen.map(({ c, r }) => (
          <li key={c.refcat} className={c.refcat === parcelaActiva ? 'activa' : ''} aria-current={c.refcat === parcelaActiva ? 'true' : undefined}
            onClick={() => onActivar(c.refcat)} tabIndex={0} onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onActivar(c.refcat) }
            }}>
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
                      <small className="resultado__nota">Pocas parcelas de {r.ampliadas.join(', ')} en tu provincia: se ha usado una red entrenada con parcelas cercanas.</small>
                    )}
                    {r.sinDatos.length > 0 && (
                      <small className="resultado__aviso">No hay parcelas suficientes de {r.sinDatos.join(', ')} ni en toda España para entrenar
                        su red: solo se muestra la vegetación actual.</small>
                    )}
                    {r.sinConexion > 0 && (
                      <small className="resultado__aviso">No se pudo conectar con el satélite (Earth Engine) para {r.sinConexion === 1 ? 'una parcela' : `${r.sinConexion} parcelas`}. Revisa la conexión y vuelve a calcular.</small>
                    )}
                    {r.sinModelo.length > 0 && (
                      <small className="resultado__aviso">Sin red para {r.sinModelo.join(', ')}: solo vegetación actual.</small>
                    )}
                  </>
                )}
          </li>
        ))}
      </ul>

    </aside>
  )
}
