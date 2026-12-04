import { useMemo, useState } from 'react'
import type { AlturaPot, ColorPot, ParcelaCat, Potencial } from '../lib/types'
import { color, css, gradiente, numero } from '../lib/colors'
import { ESTADO_SIGPAC, GRIS_SIN_MODELO, RAMPA_VERDE, RAMPA_ZONAS, nombreCat, type InfoCultivo } from '../lib/capas'
import { brechaParcela } from './Explotacion'

const COLORES: [ColorPot, string][] = [['cultivo', 'Cultivo'], ['brecha', 'Brecha'], ['zonas', 'Zonas de mejora'],
  ['actual', 'NDVI actual'], ['potencial', 'NDVI potencial']]
const ALTURAS: [AlturaPot, string][] = [['actual', 'NDVI actual'], ['potencial', 'Potencial'], ['brecha', 'Brecha'], ['plano', 'Plano']]
const ha = (v: number) => v.toLocaleString('es-ES', { maximumFractionDigits: 2 })

function Rampa({ rampa, izq, der }: { rampa: any; izq: string; der: string }) {
  return (
    <div className="analisis__rampa">
      <div style={{ background: gradiente(rampa) }} />
      <span>{izq}</span><span>{der}</span>
    </div>
  )
}

/** Panel derecho: resultado del análisis de mi explotación (pensado para pantalla de ordenador). */
export default function PanelAnalisis({ pot, explotacion, cultivos, colorPot, setColorPot, alturaPot, setAlturaPot, rango, onEnfocar }: {
  pot: Potencial | null; explotacion: ParcelaCat[]; cultivos: Map<number, InfoCultivo>
  colorPot: ColorPot; setColorPot: (c: ColorPot) => void; alturaPot: AlturaPot; setAlturaPot: (a: AlturaPot) => void
  rango: [number, number]; onEnfocar: (ref: string) => void
}) {
  const [pestana, setPestana] = useState<'cultivos' | 'parcelas'>('cultivos')
  const t = pot?.total
  const [lo, hi] = rango
  const sinAnalisis = explotacion.filter((c) => c.estado !== 'declarado')

  const porCultivo = useMemo(() => {
    if (!pot) return []
    const m = new Map<number, { n: number; px: number; ha: number; act: number; pot: number; br: number; grupo: Potencial['grupos'][number] }>()
    for (const g of pot.grupos) {
      if (g.producto == null) continue
      const x = m.get(g.producto) ?? { n: 0, px: 0, ha: 0, act: 0, pot: 0, br: 0, grupo: g }
      for (const i of g.parcelas) {
        const r = pot.parcelas[i].potencial
        x.n++
        if (r.estado !== 'ok' || !r.n_pixeles) continue
        x.px += r.n_pixeles; x.ha += r.ha_analizadas ?? 0
        x.act += (r.ndvi_medio ?? 0) * r.n_pixeles; x.pot += (r.potencial_medio ?? 0) * r.n_pixeles; x.br += (r.brecha_media ?? 0) * r.n_pixeles
      }
      m.set(g.producto, x)
    }
    return [...m.entries()].map(([prod, x]) => ({ prod, ...x, act: x.px ? x.act / x.px : null, pot: x.px ? x.pot / x.px : null, br: x.px ? x.br / x.px : null }))
      .sort((a, b) => b.ha - a.ha)
  }, [pot])

  return (
    <aside className="analisis panel" aria-label="Análisis de mi explotación">
      <header className="analisis__cab">
        <h2>Análisis de mi explotación</h2>
        <span className="sutil">{t ? `${ha(t.ha_analizadas)} ha analizadas · ${porCultivo.length} ${porCultivo.length === 1 ? 'cultivo' : 'cultivos'}`
          : 'Ninguna parcela con cultivo declarado en el SIGPAC'}</span>
      </header>

      {t && (
        <div className="analisis__kpis">
          <div><span>Actual</span><b>{t.ndvi_medio == null ? '—' : numero(t.ndvi_medio)}</b><small>NDVI medio de verano</small></div>
          <div><span>Máximo posible</span><b>{t.potencial_medio == null ? '—' : numero(t.potencial_medio)}</b><small>según la red neuronal</small></div>
          <div className="analisis__kpi-brecha" style={{ ['--c' as any]: t.brecha_media == null ? '#ccc' : css(color(RAMPA_ZONAS, t.brecha_media)) }}>
            <span>Brecha</span><b>{t.brecha_media == null ? '—' : `${Math.round(t.brecha_media)} %`}</b><small>lo que te falta</small></div>
        </div>
      )}

      {sinAnalisis.length > 0 && (
        <p className="analisis__nota">
          {sinAnalisis.length === 1 ? '1 parcela no se analiza' : `${sinAnalisis.length} parcelas no se analizan`}: sin cultivo declarado en el SIGPAC
          o suelo urbano. Sin cultivo no hay modelo con el que compararla.
        </p>
      )}

      {pot && (
        <section className="analisis__mapa">
          <div className="analisis__grupo">
            <span>Color</span>
            <div className="chips" role="radiogroup" aria-label="Color de las columnas">
              {COLORES.map(([id, txt]) => (
                <button key={id} role="radio" aria-checked={colorPot === id} className={colorPot === id ? 'activo' : ''} onClick={() => setColorPot(id)}>{txt}</button>
              ))}
            </div>
          </div>
          <div className="analisis__grupo">
            <span>Altura</span>
            <div className="chips" role="radiogroup" aria-label="Altura de las columnas">
              {ALTURAS.map(([id, txt]) => (
                <button key={id} role="radio" aria-checked={alturaPot === id} className={alturaPot === id ? 'activo' : ''} onClick={() => setAlturaPot(id)}>{txt}</button>
              ))}
            </div>
          </div>
          <div className="analisis__leyenda">
            {colorPot === 'cultivo' ? (
              <ul>
                {[...cultivos.values()].map((c) => <li key={c.producto}><i style={{ background: css(c.color) }} />{c.nombre}</li>)}
                <li><i style={{ background: css(GRIS_SIN_MODELO) }} />Sin modelo o datos insuficientes</li>
              </ul>
            ) : colorPot === 'brecha' || colorPot === 'zonas' ? <Rampa rampa={RAMPA_ZONAS} izq="0 % · rinde como los mejores" der="65 % o más" />
              : <Rampa rampa={RAMPA_VERDE(lo, hi)} izq={`NDVI ${numero(lo)}`} der={numero(hi)} />}
          </div>
        </section>
      )}

      <nav className="analisis__pestanas" role="tablist">
        <button role="tab" aria-selected={pestana === 'cultivos'} className={pestana === 'cultivos' ? 'activo' : ''} onClick={() => setPestana('cultivos')}>Por cultivo</button>
        <button role="tab" aria-selected={pestana === 'parcelas'} className={pestana === 'parcelas' ? 'activo' : ''} onClick={() => setPestana('parcelas')}>Por parcela</button>
      </nav>

      <div className="analisis__cuerpo">
        {pestana === 'cultivos' && (
          <div className="analisis__cultivos">
            {!porCultivo.length && <p className="sutil">Añade una parcela con cultivo declarado en el SIGPAC para ver su análisis.</p>}
            {porCultivo.map((c) => {
              const info = cultivos.get(c.prod)
              const max = Math.max(c.pot ?? 0, c.act ?? 0) || 1
              return (
                <article key={c.prod}>
                  <header>
                    <i style={{ background: info ? css(info.color) : '#999' }} />
                    <b>{info?.nombre ?? `Cultivo ${c.prod}`}</b>
                    <small>{ha(c.ha)} ha · {c.n} {c.n === 1 ? 'recinto' : 'recintos'}</small>
                  </header>
                  {c.act != null && c.pot != null ? (
                    <>
                      <div className="analisis__barras">
                        <span>Actual</span><div><i style={{ width: `${100 * c.act / max}%`, background: '#9cc45c' }} /></div><em>{numero(c.act)}</em>
                        <span>Máximo</span><div><i style={{ width: `${100 * c.pot / max}%`, background: '#1e5a26' }} /></div><em>{numero(c.pot)}</em>
                      </div>
                      <div className="analisis__pie">
                        <span className="pildora" style={{ background: css(color(RAMPA_ZONAS, c.br ?? 0)) }}>Brecha {Math.round(c.br ?? 0)} %</span>
                        {c.grupo.validacion && <small className="sutil">Red entrenada con {c.grupo.n_referencias} recintos de {c.grupo.modelo?.provincia_nombre} · cobertura {numero(c.grupo.validacion.cobertura)}</small>}
                      </div>
                    </>
                  ) : <small className="sutil">Sin modelo para este cultivo en la provincia (pocos recintos de entrenamiento).</small>}
                </article>
              )
            })}
          </div>
        )}
        {pestana === 'parcelas' && (
          <table className="analisis__tabla">
            <thead><tr><th>Parcela</th><th>SIGPAC</th><th>ha</th><th>Brecha</th></tr></thead>
            <tbody>
              {explotacion.map((c) => {
                const b = brechaParcela(c, pot)
                return (
                  <tr key={c.refcat} onClick={() => onEnfocar(c.refcat)}>
                    <td><b>{nombreCat(c.refcat, c.tipo)}</b><small>{c.refcat}</small></td>
                    <td><span className={`insignia ${ESTADO_SIGPAC[c.estado].clase}`}>{c.estado === 'declarado' ? c.cultivos.join(', ') : ESTADO_SIGPAC[c.estado].texto}</span></td>
                    <td>{ha(c.area_m2 / 10000)}</td>
                    <td>{b == null ? '—' : <span className="pildora" style={{ background: css(color(RAMPA_ZONAS, b)) }}>{Math.round(b)} %</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </aside>
  )
}
