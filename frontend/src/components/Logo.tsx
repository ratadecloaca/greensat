import { useId } from 'react'

/** "e" con forma de hoja: el nervio central es la barra de la e y el corte inferior su apertura. */
export function HojaE({ tono = 'oscuro', giro = 0, size = '0.8em' }: { tono?: 'oscuro' | 'claro'; giro?: number; size?: string }) {
  const id = useId().replace(/:/g, '')
  const [a, b] = tono === 'oscuro' ? ['#3f9a52', '#1d5e33'] : ['#a6cf63', '#4f9a45']
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true"
      style={{ transform: `rotate(${giro}deg)`, overflow: 'visible', display: 'inline-block' }}>
      <defs>
        <linearGradient id={`g${id}`} x1="0.15" y1="0.9" x2="0.9" y2="0.1">
          <stop offset="0" stopColor={b} />
          <stop offset="1" stopColor={a} />
        </linearGradient>
        <mask id={`m${id}`}>
          <rect width="100" height="100" fill="#fff" />
          {/* barra de la e = nervio central */}
          <path d="M24 53 Q55 47 98 47" stroke="#000" strokeWidth="8.5" strokeLinecap="round" fill="none" />
          {/* apertura de la e */}
          <path d="M58 57 L106 52 L106 86 Z" fill="#000" />
        </mask>
      </defs>
      <path mask={`url(#m${id})`} fill={`url(#g${id})`}
        d="M88 10 C70 9 41 11 25 27 C9 43 10 71 26 84 C42 97 68 93 80 78 C88 68 90 60 90 52 C90 37 91 22 88 10 Z" />
      {/* tallo */}
      <path d="M25 84 Q18 91 10 95" stroke={b} strokeWidth="5" strokeLinecap="round" fill="none" />
    </svg>
  )
}

export function Logo({ size = 26, claro = false }: { size?: number; claro?: boolean }) {
  return (
    <span className={`logo ${claro ? 'logo--claro' : ''}`} style={{ fontSize: size }} aria-label="GreenSat">
      <span className="logo__green">Gr</span>
      <span className="logo__hojas">
        <HojaE tono="oscuro" giro={-6} />
        <HojaE tono="claro" giro={8} />
      </span>
      <span className="logo__green">n</span>
      <span className="logo__sat">Sat</span>
    </span>
  )
}
