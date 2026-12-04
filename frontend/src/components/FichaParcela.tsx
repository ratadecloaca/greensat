import { useState, type ReactNode } from 'react'
import type { Analisis, Aviso } from '../lib/types'
import { ENLACES_CODIGOS, FASES, PARAMETROS, nombreCultivo, nombreSistema } from '../lib/cultivos'
import { numero } from '../lib/colors'
import Grafica from './Grafica'

function Anillo({ valor, titulo, detalle, tono }: { valor: number | null; titulo: string; detalle: string; tono: string }) {
  const r = 34, c = 2 * Math.PI * r
  const v = valor ?? 0
  return (
    <div className="anillo">
      <svg viewBox="0 0 84 84" width="84" height="84" aria-hidden="true">
        <circle cx="42" cy="42" r={r} className="anillo__fondo" />
        <circle cx="42" cy="42" r={r} className="anillo__valor" style={{ stroke: tono }}
          strokeDasharray={`${(c * v) / 100} ${c}`} transform="rotate(-90 42 42)" />
      </svg>
      <div className="anillo__cifra">{valor == null ? '—' : `${Math.round(v)}%`}</div>
      <div className="anillo__texto"><b>{titulo}</b><span>{detalle}</span></div>
    </div>
  )
}

function Seccion({ titulo, extra, abierta = false, children }: { titulo: string; extra?: ReactNode; abierta?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(abierta)
  return (
    <section className={`seccion ${open ? 'seccion--abierta' : ''}`}>
      <button className="seccion__cab" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>{titulo}</span>
        {extra}
        <svg className="seccion__flecha" viewBox="0 0 12 12" width="12" height="12"><path d="M2 4l4 4 4-4" /></svg>
      </button>
      {open && <div className="seccion__cuerpo">{children}</div>}
    </section>
  )
}

const Avisos = ({ lista }: { lista: Aviso[] }) => (
  <ul className="avisos">
    {lista.map((a) => (
      <li key={a.id} className={`aviso aviso--${a.nivel}`}>
        <b>{a.titulo}</b>
        <p>{a.texto}</p>
      </li>
    ))}
  </ul>
)

export default function FichaParcela({ a, onCerrar, accion }: { a: Analisis; onCerrar: () => void; accion?: ReactNode }) {
  const p = a.parcela.propiedades
  const r = a.parcela.referencia
  const v = a.vecinas
  const ha = p.parc_supcult ? (p.parc_supcult / 10000).toLocaleString('es-ES', { maximumFractionDigits: 2 }) : null
  const fecha = a.fecha_imagen ? new Date(a.fecha_imagen).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' }) : '—'
  const t = a.tiempo

  return (
    <aside className="ficha panel">
      <header className="ficha__cab">
        <div>
          <div className="ficha__ref">Pol. {r.poligono} · Parc. {r.parcela} · Rec. {r.recinto}</div>
          <h2>{nombreCultivo(p.parc_producto)}</h2>
          <div className="ficha__chips">
            <span className="chip">{nombreSistema(p.parc_sistexp)}</span>
            {ha && <span className="chip">{ha} ha</span>}
            <span className="chip chip--fase">{FASES[a.fase] ?? a.fase}</span>
          </div>
        </div>
        <button className="icono" onClick={onCerrar} aria-label="Cerrar ficha">
          <svg viewBox="0 0 14 14" width="14" height="14"><path d="M3 3l8 8M11 3l-8 8" /></svg>
        </button>
      </header>

      {accion && <div className="ficha__accion">{accion}</div>}

      <div className="ficha__ndvi">
        <div>
          <span className="etiqueta">Vigor actual (NDVI)</span>
          <div className="ficha__valor">{a.actual.ndvi == null ? '—' : numero(a.actual.ndvi)}</div>
          <span className="sutil">Imagen del {fecha}</span>
        </div>
        {v.percentil != null && (
          <div className="ficha__rango">
            <span className="etiqueta">Entre {v.n} vecinas</span>
            <div className="barra-rango"><i style={{ left: `${v.percentil}%` }} /></div>
            <span className="sutil">Más verde que el {Math.round(v.percentil)} % · radio {v.radio_km} km</span>
          </div>
        )}
      </div>

      <div className="ficha__anillos">
        <Anillo valor={a.pct_max_propio} titulo="De tu máximo" tono="var(--esmeralda)"
          detalle={a.maximo_propio ? `Tu techo histórico: ${numero(a.maximo_propio)}` : 'Sin histórico suficiente'} />
        <Anillo valor={v.pct_mejores ?? null} titulo="De las mejores vecinas" tono="var(--oro)"
          detalle={v.p95 ? `Top 5 % de la zona: ${numero(v.p95)}` : 'Sin vecinas comparables'} />
      </div>

      <div className="ficha__secciones">
        <Seccion titulo="Avisos" abierta={a.alertas.length > 0}
          extra={a.alertas.length > 0 && <span className="contador">{a.alertas.length}</span>}>
          {a.alertas.length ? <Avisos lista={a.alertas} /> : <p className="sutil">Sin avisos para esta parcela.</p>}
        </Seccion>
        <Seccion titulo="Qué puedes hacer" abierta>
          <Avisos lista={a.recomendaciones} />
        </Seccion>
        <Seccion titulo="Evolución de la campaña">
          <Grafica serie={a.serie} />
        </Seccion>
        <Seccion titulo="Datos de la parcela (SIGPAC)">
          <dl className="datos datos--sigpac">
            {PARAMETROS.map(([k, d]) => (
              <div key={k} title={d}><dt>{d}</dt><dd>{r[k] ?? 0}</dd></div>
            ))}
            <div><dt>Cultivo declarado (código PAC)</dt><dd>{p.parc_producto ?? '—'} · {nombreCultivo(p.parc_producto)}</dd></div>
            <div><dt>Sistema de explotación</dt><dd>{p.parc_sistexp ?? '—'} · {nombreSistema(p.parc_sistexp)}</dd></div>
            {p.parc_supcult != null && <div><dt>Superficie declarada</dt><dd>{numero(p.parc_supcult, 0)} m²</dd></div>}
            {p.uso_sigpac != null && <div><dt>Uso SIGPAC</dt><dd>{String(p.uso_sigpac)}</dd></div>}
            {p.cultsecun_producto != null && Number(p.cultsecun_producto) > 0 && (
              <div><dt>Cultivo secundario</dt><dd>{String(p.cultsecun_producto)} · {nombreCultivo(Number(p.cultsecun_producto))}</dd></div>
            )}
            {p.altitud != null && <div><dt>Altitud media</dt><dd>{numero(Number(p.altitud), 0)} m</dd></div>}
            {p.pendiente_media != null && <div><dt>Pendiente media</dt><dd>{numero(Number(p.pendiente_media), 1)} %</dd></div>}
          </dl>
          <p className="sutil">Referencia completa: {a.parcela.referencia_texto.replace(/:/g, ' · ')}. Significado de los códigos:</p>
          <ul className="enlaces">
            {ENLACES_CODIGOS.map(([t, u]) => <li key={u}><a href={u} target="_blank" rel="noreferrer">{t}</a></li>)}
          </ul>
        </Seccion>
        {t && (
          <Seccion titulo="Tiempo y humedad">
            <dl className="datos">
              <div><dt>Lluvia últimos 30 días</dt><dd>{numero(t.lluvia_30d_mm, 1)} mm</dd></div>
              <div><dt>Lluvia prevista 7 días</dt><dd>{numero(t.lluvia_7d_prevista_mm, 1)} mm</dd></div>
              <div><dt>Evapotranspiración 30 días</dt><dd>{numero(t.et0_30d_mm, 0)} mm</dd></div>
              <div><dt>Humedad del cultivo (NDMI)</dt><dd>{a.actual.ndmi == null ? '—' : numero(a.actual.ndmi)}</dd></div>
            </dl>
            <div className="lluvia">
              {t.dias.map((d, i) => (
                <i key={d.fecha} title={`${d.fecha}: ${d.lluvia_mm} mm`}
                  className={i >= 30 ? 'prevision' : ''} style={{ height: `${Math.min(100, 6 + d.lluvia_mm * 9)}%` }} />
              ))}
            </div>
            <span className="sutil">Lluvia diaria: 30 días pasados y 7 de previsión (más claro)</span>
          </Seccion>
        )}
      </div>

      <footer className="ficha__fuentes">{a.fuentes.join(' · ')}</footer>
    </aside>
  )
}
