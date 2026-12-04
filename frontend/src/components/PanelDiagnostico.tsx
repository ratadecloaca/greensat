import { useMemo, useState } from 'react'
import type { Potencial, RecintoMapa } from '../lib/types'
import { css, color, gradiente, numero } from '../lib/colors'
import { CAPAS, GRIS_SIN_MODELO, RAMPA_VERDE, RAMPA_ZONAS, type Capas, type IdCapa, type InfoCultivo } from '../lib/capas'

type Pestana = 'leyenda' | 'capas' | 'cultivo'
const ESTADO: Record<string, string> = {
  datos_insuficientes: 'Datos insuficientes', sin_cultivo: 'Sin cultivo', sin_modelo: 'Sin modelo para este cultivo',
  no_preparada: 'Provincia aún no preparada',
}
const ha = (v?: number) => (v == null ? '—' : v.toLocaleString('es-ES', { maximumFractionDigits: 2 }))
const ref = (r: string) => { const p = r.split(':'); return p.length >= 7 ? `Pol. ${p[4]} · Parc. ${p[5]} · Rec. ${p[6]}` : r }

function Ojo({ visible }: { visible: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" className="ojo">
      <path d="M1.5 10S4.5 4 10 4s8.5 6 8.5 6-3 6-8.5 6S1.5 10 1.5 10z" />
      <circle cx="10" cy="10" r="2.6" />
      {!visible && <path d="M3 17L17 3" />}
    </svg>
  )
}

function Rampa({ rampa, izq, der }: { rampa: any; izq: string; der: string }) {
  return (
    <div className="leyenda-rampa">
      <div className="leyenda__barra" style={{ background: gradiente(rampa) }} />
      <div className="leyenda__ext"><span>{izq}</span><span>{der}</span></div>
    </div>
  )
}

export default function PanelDiagnostico({ pot, capas, setCapas, cultivos, recintos, rango, onEnfocar, onCerrar }: {
  pot: Potencial | null; capas: Capas; setCapas: (c: Capas) => void
  cultivos: Map<number, InfoCultivo>; recintos: RecintoMapa[]; rango: [number, number]
  onEnfocar: (ref: string) => void; onCerrar: () => void
}) {
  const [pestana, setPestana] = useState<Pestana>('leyenda')
  const t = pot?.total
  const cambiar = (id: IdCapa) => setCapas({ ...capas, [id]: !capas[id] })
  // Las tres fichas encienden su capa y apagan las otras dos (como pulsar el ojo en el Experience)
  const solo = (id: 'actual' | 'potencial' | 'zonas') =>
    setCapas({ ...capas, actual: id === 'actual', potencial: id === 'potencial', zonas: id === 'zonas', brecha: false, cultivos: false })

  const porCultivo = useMemo(() => {
    if (!pot) {
      // antes de calcular: los cultivos de la zona visible con su brecha precalculada
      const g = new Map<number, { n: number; suma: number; con: number }>()
      for (const r of recintos) {
        const x = g.get(r.producto) ?? { n: 0, suma: 0, con: 0 }
        x.n++; if (r.brecha != null) { x.suma += r.brecha; x.con++ }
        g.set(r.producto, x)
      }
      return [...g.entries()].sort((a, b) => b[1].n - a[1].n).map(([prod, x]) => ({
        prod, n: x.n, brecha: x.con ? x.suma / x.con : null, ha: null as number | null, actual: null as number | null,
        potencial: null as number | null, grupo: null as Potencial['grupos'][number] | null,
      }))
    }
    return pot.grupos.map((g) => {
      const ps = g.parcelas.map((i) => pot.parcelas[i].potencial).filter((r) => r.n_pixeles)
      const n = ps.reduce((a, r) => a + (r.n_pixeles ?? 0), 0)
      const media = (k: 'ndvi_medio' | 'potencial_medio' | 'brecha_media') => n ? ps.reduce((a, r) => a + (r[k] ?? 0) * (r.n_pixeles ?? 0), 0) / n : null
      return { prod: g.producto ?? -1, n: g.parcelas.length, ha: ps.reduce((a, r) => a + (r.ha_analizadas ?? 0), 0), actual: media('ndvi_medio'), potencial: media('potencial_medio'),
        brecha: media('brecha_media'), grupo: g }
    }).sort((a, b) => (b.ha ?? 0) - (a.ha ?? 0))
  }, [pot, recintos])

  const nombre = (prod: number) => cultivos.get(prod)?.nombre ?? `Cultivo ${prod}`
  const colorDe = (prod: number) => css(cultivos.get(prod)?.color ?? [150, 150, 150])
  const [lo, hi] = rango
  const leyendaCultivos = [...cultivos.values()].slice(0, 15)

  return (
    <aside className="diag panel" aria-label="Diagnóstico de brecha de rendimiento">
      <header className="diag__cab">
        <div>
          <h2>Diagnóstico de brecha de rendimiento</h2>
          {t && <span className="sutil">{t.n_parcelas === 1 ? '1 parcela' : `${t.n_parcelas} parcelas`} · {ha(t.ha_analizadas)} ha analizadas</span>}
        </div>
        {pot && (
          <button className="icono" onClick={onCerrar} aria-label="Quitar el resultado">
            <svg viewBox="0 0 14 14" width="14" height="14"><path d="M3 3l8 8M11 3l-8 8" /></svg>
          </button>
        )}
      </header>

      {t && (
        <div className="indicadores" role="group" aria-label="Qué ver en el mapa">
          {([
            ['actual', 'Actual', t.ndvi_medio == null ? '—' : numero(t.ndvi_medio), 'NDVI de tus parcelas', '#98c25a'],
            ['potencial', 'Máximo posible', t.potencial_medio == null ? '—' : numero(t.potencial_medio), 'lo que logran los mejores', '#1e5a26'],
            ['zonas', 'Brecha', t.brecha_media == null ? '—' : `${Math.round(t.brecha_media)} %`, 'lo que te falta',
              t.brecha_media == null ? '#ccc' : css(color(RAMPA_ZONAS, t.brecha_media))],
          ] as const).map(([id, titulo, valor, detalle, col]) => {
            const activo = capas[id] && !capas.cultivos && ['actual', 'potencial', 'zonas'].filter((k) => capas[k as IdCapa]).length === 1
            return (
              <button key={id} className={`indicador ${activo ? 'indicador--activo' : ''}`} onClick={() => solo(id)} aria-pressed={activo}>
                <span className="indicador__titulo"><i style={{ background: col }} />{titulo}</span>
                <b className="indicador__valor">{valor}</b>
                <small>{detalle}</small>
              </button>
            )
          })}
        </div>
      )}

      <nav className="diag__pestanas" role="tablist">
        {([['leyenda', 'Leyenda'], ['capas', 'Capas y tabla'], ['cultivo', 'Por cultivo']] as const).map(([id, txt]) => (
          <button key={id} role="tab" aria-selected={pestana === id} className={pestana === id ? 'activo' : ''} onClick={() => setPestana(id)}>{txt}</button>
        ))}
      </nav>

      <div className="diag__cuerpo">
        {pestana === 'leyenda' && (
          <div className="diag__leyenda">
            {capas.parcelas && (
              <section><h3>Parcelas del cliente</h3><span className="muestra muestra--linde" /></section>
            )}
            {capas.cultivos && (
              <section>
                <h3>Cultivos</h3>
                <ul className="lista-cultivos">
                  {leyendaCultivos.map((c) => (
                    <li key={c.producto}><i style={{ background: css(c.color) }} />{c.nombre}<small>{c.n}</small></li>
                  ))}
                  {!leyendaCultivos.length && <li className="sutil">Acerca el mapa a una zona con parcelas</li>}
                </ul>
              </section>
            )}
            {(capas.zonas || !pot) && capas.zonas && (
              <section>
                <h3>{pot ? 'Zonas de mejora' : 'Brecha media de cada recinto'}</h3>
                <div className="fila-muestra"><i style={{ background: css(GRIS_SIN_MODELO) }} />Datos insuficientes o sin modelo</div>
                <Rampa rampa={RAMPA_ZONAS} izq="0 %" der="65 % o más" />
              </section>
            )}
            {pot && capas.brecha && <section><h3>Brecha por píxel</h3><Rampa rampa={RAMPA_ZONAS} izq="0 %" der="65 % o más" /></section>}
            {pot && capas.potencial && <section><h3>NDVI potencial</h3><Rampa rampa={RAMPA_VERDE(lo, hi)} izq={numero(lo)} der={numero(hi)} /></section>}
            {pot && capas.actual && <section><h3>NDVI actual</h3><Rampa rampa={RAMPA_VERDE(lo, hi)} izq={numero(lo)} der={numero(hi)} /></section>}
            {!Object.values(capas).some(Boolean) && <p className="sutil">No hay ninguna capa encendida. Actívalas en «Capas y tabla».</p>}
          </div>
        )}

        {pestana === 'capas' && (
          <>
            <ul className="lista-capas">
              {CAPAS.map((c) => {
                const disponible = !!pot || c.id === 'parcelas' || c.id === 'cultivos' || c.id === 'zonas'
                return (
                  <li key={c.id} className={!disponible ? 'apagada' : ''}>
                    <span><b>{c.nombre}</b><small>{disponible ? c.detalle : 'Calcula el potencial para verla'}</small></span>
                    <button className={`icono ${capas[c.id] ? 'icono--activo' : ''}`} disabled={!disponible} onClick={() => cambiar(c.id)}
                      aria-pressed={capas[c.id]} aria-label={`${capas[c.id] ? 'Ocultar' : 'Mostrar'} ${c.nombre}`}>
                      <Ojo visible={capas[c.id] && disponible} />
                    </button>
                  </li>
                )
              })}
            </ul>
            {pot ? (
              <div className="tabla-diag">
                <table>
                  <thead><tr><th>Parcela</th><th>Cultivo</th><th>ha</th><th>Actual</th><th>Máx.</th><th>Brecha</th></tr></thead>
                  <tbody>
                    {pot.parcelas.map((p) => {
                      const r = p.potencial
                      const prod = Number((p as any).propiedades?.parc_producto ?? (r.grupo != null ? pot.grupos[r.grupo]?.producto : -1))
                      return (
                        <tr key={p.referencia_texto} onClick={() => onEnfocar(p.referencia_texto)} tabIndex={0}
                          onKeyDown={(e) => e.key === 'Enter' && onEnfocar(p.referencia_texto)}>
                          <td>{ref(p.referencia_texto)}</td>
                          <td><i className="punto" style={{ background: colorDe(prod) }} />{nombre(prod)}</td>
                          {r.estado === 'ok' ? <>
                            <td>{ha(r.ha_analizadas)}</td><td>{numero(r.ndvi_medio!)}</td><td>{numero(r.potencial_medio!)}</td>
                            <td><b className="pildora" style={{ background: css(color(RAMPA_ZONAS, r.brecha_media!)) }}>{Math.round(r.brecha_media!)} %</b></td>
                          </> : <td colSpan={4} className="sutil">{ESTADO[r.estado ?? ''] ?? r.estado}</td>}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <div className="tabla-diag__pie">Total: {pot.parcelas.length} · Con resultado: {t?.n_analizadas}</div>
              </div>
            ) : <p className="sutil diag__nota">Elige parcelas en el mapa y pulsa «Calcular potencial» para ver aquí la tabla.</p>}
          </>
        )}

        {pestana === 'cultivo' && (
          <div className="por-cultivo">
            {!porCultivo.length && <p className="sutil">Acerca el mapa a una zona con parcelas.</p>}
            {porCultivo.map((c) => (
              <article key={c.prod} className="tarjeta-cultivo">
                <header>
                  <i style={{ background: colorDe(c.prod) }} />
                  <b>{nombre(c.prod)}</b>
                  <small>{c.n} {pot ? (c.n === 1 ? 'parcela' : 'parcelas') : 'recintos'}{c.ha ? ` · ${ha(c.ha)} ha` : ''}</small>
                </header>
                {c.grupo && c.grupo.estado !== 'ok' && <p className="sutil">{ESTADO[c.grupo.estado] ?? c.grupo.estado}</p>}
                {c.actual != null && c.potencial != null && (
                  <div className="barras">
                    <div><span>Actual</span><div className="barras__pista"><i style={{ width: `${Math.min(100, 100 * c.actual / Math.max(c.potencial, c.actual))}%`, background: '#98c25a' }} /></div><em>{numero(c.actual)}</em></div>
                    <div><span>Máximo</span><div className="barras__pista"><i style={{ width: `${Math.min(100, 100 * c.potencial / Math.max(c.potencial, c.actual))}%`, background: '#1e5a26' }} /></div><em>{numero(c.potencial)}</em></div>
                  </div>
                )}
                {c.brecha != null && (
                  <div className="fila-muestra"><i style={{ background: css(color(RAMPA_ZONAS, c.brecha)) }} />
                    Brecha media <b>{Math.round(c.brecha)} %</b>{!pot && <span className="sutil"> · precalculada</span>}</div>
                )}
                {c.grupo?.validacion && (
                  <small className="sutil">Red del cultivo en {c.grupo.modelo?.provincia_nombre}: {c.grupo.n_referencias} recintos de entrenamiento ·
                    cobertura {numero(c.grupo.validacion.cobertura)}
                    {c.grupo.influencia?.length ? ` · pesa más: ${c.grupo.influencia.slice(0, 2).map((x) => x.nombre.toLowerCase()).join(' y ')}` : ''}</small>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </aside>
  )
}
