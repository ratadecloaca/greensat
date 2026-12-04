import { Avatar } from './Cuenta'
import { BotonSeguir, ir } from './Agrofriends'
import { numero } from '../lib/colors'
import { RADIO_ZONA_KM, nombreCompleto, type Cercano } from '../lib/supabase'

/**
 * Panel del modo «Buscar» (al estilo de la app Buscar de Apple): lista de agricultores
 * cercanos sobre el mapa principal y, al elegir uno, su ficha con acciones.
 */
export default function BuscarAgro({ personas, sel, onSel, onCerrar, onCambio, municipio }: {
  personas: Cercano[] | null
  sel: string | null
  onSel: (id: string | null) => void
  onCerrar: () => void
  onCambio: () => void
  municipio?: string
}) {
  const p = personas?.find((x) => x.id === sel)
  return (
    <aside className="buscar panel" aria-label="Agrofriends cerca">
      <span className="buscar__asa" aria-hidden="true" />
      {!p ? (
        <>
          <header className="buscar__cab">
            <div>
              <h2>Agrofriends</h2>
              <span className="sutil">{personas ? `${personas.length} a menos de ${RADIO_ZONA_KM} km` : 'Buscando…'}{municipio ? ` de ${municipio}` : ''}</span>
            </div>
            <button className="icono" onClick={onCerrar} aria-label="Cerrar Agrofriends">
              <svg viewBox="0 0 14 14" width="14" height="14"><path d="M3 3l8 8M11 3l-8 8" /></svg>
            </button>
          </header>
          {personas === null ? <div className="agro-vacio"><span className="girando" /></div>
            : personas.length === 0 ? (
              <p className="buscar__vacio">Aún no hay más agricultores registrados cerca de tu municipio.</p>
            ) : (
              <ul className="buscar__lista">
                {personas.map((x) => (
                  <li key={x.id}>
                    <button onClick={() => onSel(x.id)}>
                      <Avatar perfil={x} size={44} />
                      <span className="buscar__nombre">
                        <b>{nombreCompleto(x)}</b>
                        <small>{x.municipio}{x.yo_sigo === 'aceptado' ? ' · Siguiendo' : x.yo_sigo === 'pendiente' ? ' · Solicitud enviada' : ''}</small>
                      </span>
                      <span className="buscar__dist">{x.distancia_km < 1 ? 'Aquí' : `${numero(x.distancia_km, 0)} km`}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          <footer className="buscar__pie">
            <span>Cada agricultor aparece en el centro de su municipio, nunca en sus parcelas.</span>
            <button className="enlace" onClick={() => ir('siguiendo')}>Abrir el muro de Agrofriends →</button>
          </footer>
        </>
      ) : (
        <div className="buscar__ficha">
          <header className="buscar__cab">
            <button className="enlace" onClick={() => onSel(null)}>← Agrofriends</button>
            <button className="icono" onClick={onCerrar} aria-label="Cerrar Agrofriends">
              <svg viewBox="0 0 14 14" width="14" height="14"><path d="M3 3l8 8M11 3l-8 8" /></svg>
            </button>
          </header>
          <div className="buscar__persona">
            <Avatar perfil={p} size={72} />
            <div>
              <h2>{nombreCompleto(p)}{p.es_ejemplo && <em className="ejemplo">ejemplo</em>}</h2>
              <span className="sutil">{p.municipio} · {p.distancia_km < 1 ? 'en tu municipio' : `a ${numero(p.distancia_km, 0)} km`}</span>
            </div>
          </div>
          <div className="buscar__acciones">
            <button className="accion" onClick={() => ir('ver', p.id)}>
              <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="7" r="3.2" /><path d="M3.5 17c.8-3.4 3.4-5 6.5-5s5.7 1.6 6.5 5" /></svg>
              Perfil
            </button>
            <button className="accion" disabled={!(p.yo_sigo === 'aceptado' && p.me_sigue === 'aceptado')}
              title={p.yo_sigo === 'aceptado' && p.me_sigue === 'aceptado' ? '' : 'Podréis escribiros cuando os sigáis mutuamente'}
              onClick={() => ir('chat', p.id)}>
              <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><path d="M3 4h14v9H8l-4 3v-3H3z" /></svg>
              Mensaje
            </button>
          </div>
          <div className="buscar__seguir">
            <BotonSeguir id={p.id} yoSigo={p.yo_sigo} onCambio={onCambio} />
            {p.yo_sigo !== 'aceptado' && <p className="sutil">Cuando acepte tu solicitud verás sus cultivos, parcelas y cosechas.</p>}
            {p.yo_sigo === 'aceptado' && p.me_sigue !== 'aceptado' && <p className="sutil">Podréis escribiros cuando también te siga.</p>}
          </div>
        </div>
      )}
    </aside>
  )
}
