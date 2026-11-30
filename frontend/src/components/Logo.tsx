import { useId } from 'react'

/**
 * Símbolo de GreenSat: una oliva (con rabito y brillo) rodeada por la órbita de un satélite.
 * Los huecos entre la órbita y la oliva se recortan con una máscara, así el símbolo
 * funciona sobre cualquier fondo (arena, pizarra o la foto del satélite).
 */
const OLIVA = 'M32 13.5 C40.5 13.5 44.5 23 44.5 33.5 C44.5 44.5 39 52.5 32 52.5 C25 52.5 19.5 44.5 19.5 33.5 C19.5 23 23.5 13.5 32 13.5 Z'

export function Simbolo({ size = 32, inverso = false }: { size?: number | string; inverso?: boolean }) {
  const id = useId().replace(/:/g, '')
  const oliva = inverso ? '#3FB59C' : '#0F6B5C'
  const orbita = '#E3B23C'
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true" style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <mask id={`m${id}`} maskUnits="userSpaceOnUse" x="-10" y="-10" width="84" height="84">
          <rect x="-10" y="-10" width="84" height="84" fill="#fff" />
          <g transform="rotate(-22 32 34)">
            <path d="M59 34 A27 9 0 0 1 5 34" fill="none" stroke="#000" strokeWidth="6" />
            <circle cx="45.5" cy="41.8" r="4.8" fill="#000" />
          </g>
        </mask>
      </defs>
      {/* parte trasera de la órbita */}
      <g transform="rotate(-22 32 34)">
        <path d="M5 34 A27 9 0 0 1 59 34" fill="none" stroke={orbita} strokeWidth="2.4" strokeLinecap="round" />
      </g>
      {/* oliva */}
      <g mask={`url(#m${id})`}>
        <g transform="rotate(16 32 33) translate(32 33) scale(0.86) translate(-32 -33)">
          <path d={OLIVA} fill={oliva} />
          <path d="M25.5 25 C26.5 21 28.5 18.6 31 17.8" fill="none" stroke="#fff" strokeOpacity="0.78" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M32 14 C32.3 10.5 33.8 7.6 36.6 5.6" fill="none" stroke={oliva} strokeWidth="2.4" strokeLinecap="round" />
        </g>
      </g>
      {/* parte delantera de la órbita y satélite */}
      <g transform="rotate(-22 32 34)">
        <path d="M59 34 A27 9 0 0 1 5 34" fill="none" stroke={orbita} strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="45.5" cy="41.8" r="3.1" fill={orbita} />
      </g>
    </svg>
  )
}

export function Logo({ size = 24, inverso = false }: { size?: number; inverso?: boolean }) {
  return (
    <span className={`logo ${inverso ? 'logo--inverso' : ''}`} style={{ fontSize: size }} aria-label="GreenSat">
      <Simbolo size="1.45em" inverso={inverso} />
      <span className="logo__texto">Green<b>Sat</b></span>
    </span>
  )
}
