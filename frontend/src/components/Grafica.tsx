import { useEffect, useRef, useState } from 'react'
import type { PuntoSerie } from '../lib/types'

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']

/** Evolución de la campaña: tu parcela frente a tus vecinas y a tus años anteriores. */
export default function Grafica({ serie }: { serie: PuntoSerie[] }) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(320)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    ro.observe(ref.current!)
    return () => ro.disconnect()
  }, [])

  const H = 170, pl = 30, pr = 8, pt = 10, pb = 22
  const n = serie.length
  const x = (i: number) => pl + ((w - pl - pr) * i) / Math.max(1, n - 1)
  const y = (v: number) => pt + (H - pt - pb) * (1 - v)
  const linea = (k: keyof PuntoSerie) => {
    let d = '', abierto = false
    serie.forEach((p, i) => {
      const v = p[k] as number | null
      if (v == null) { abierto = false; return }
      d += `${abierto ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
      abierto = true
    })
    return d
  }
  const meses = serie.map((p, i) => ({ i, d: new Date(p.fecha) })).filter(({ d }, j, arr) =>
    j === 0 || d.getMonth() !== arr[j - 1].d.getMonth())
  const h = hover != null ? serie[hover] : null
  const fmt = (v: number | null) => (v == null ? '—' : v.toFixed(2).replace('.', ','))

  return (
    <div className="grafica" ref={ref}>
      <svg width={w} height={H} onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGElement).getBoundingClientRect()
          const i = Math.round(((e.clientX - r.left - pl) / (w - pl - pr)) * (n - 1))
          setHover(Math.max(0, Math.min(n - 1, i)))
        }}>
        {[0, 0.25, 0.5, 0.75, 1].map((v) => (
          <g key={v}>
            <line x1={pl} x2={w - pr} y1={y(v)} y2={y(v)} className="grafica__rejilla" />
            <text x={pl - 6} y={y(v) + 4} className="grafica__eje" textAnchor="end">{v.toFixed(1).replace('.', ',')}</text>
          </g>
        ))}
        {meses.filter((_, j) => w > 420 || j % 2 === 0).map(({ i, d }) => (
          <text key={i} x={x(i)} y={H - 6} className="grafica__eje">{MESES[d.getMonth()]}</text>
        ))}
        <path d={linea('historico')} className="grafica__historico" />
        <path d={linea('vecinas')} className="grafica__vecinas" />
        <path d={linea('ndvi')} className="grafica__parcela" />
        {serie.map((p, i) => p.ndvi != null && (
          <circle key={i} cx={x(i)} cy={y(p.ndvi)} r={hover === i ? 4.5 : 2.2} className="grafica__punto" />
        ))}
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={pt} y2={H - pb} className="grafica__cursor" />}
      </svg>
      <div className="grafica__leyenda">
        {h ? (
          <span>
            <b>{new Date(h.fecha).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}</b>
            {' · '}Tú {fmt(h.ndvi)} · Vecinas {fmt(h.vecinas)} · Otros años {fmt(h.historico)}
          </span>
        ) : (
          <>
            <span><i className="ley ley--parcela" />Tu parcela</span>
            <span><i className="ley ley--vecinas" />Vecinas (mediana)</span>
            <span><i className="ley ley--historico" />Tus años anteriores</span>
          </>
        )}
      </div>
    </div>
  )
}
