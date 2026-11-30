import { useCallback, useEffect, useRef, useState } from 'react'
import MapView from './components/MapView'
import FichaParcela from './components/FichaParcela'
import SelectorCapas from './components/SelectorCapas'
import Buscador from './components/Buscador'
import { HojaE, Logo } from './components/Logo'
import { MODO_DEMO, analizar, cargarDemo, parcelaPorPunto, parcelaPorReferencia } from './lib/api'
import { nombreCultivo } from './lib/cultivos'
import { numero } from './lib/colors'
import type { Analisis, Parcela, Variable } from './lib/types'

const movil = () => window.innerWidth <= 860
const margenPortada = () => movil()
  ? { top: window.innerHeight * 0.5, bottom: 0, left: 0, right: 0 }
  : { top: 0, bottom: 0, left: window.innerWidth * 0.42, right: 0 }
const margenVisor = () => movil()
  ? { top: 60, bottom: window.innerHeight * 0.5, left: 0, right: 0 }
  : { top: 60, bottom: 0, left: 290, right: 400 }

const REF_DEMO = { provincia: 28, municipio: 13, poligono: 11, parcela: 14, recinto: 2 }

function useEscaneo() {
  const [progreso, setProgreso] = useState(0)
  const raf = useRef(0)
  const lanzar = useCallback((retardo = 0, duracion = 2600) => {
    cancelAnimationFrame(raf.current)
    setProgreso(0)
    const reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reducido) { setProgreso(1.35); return }
    const t0 = performance.now() + retardo
    const paso = (t: number) => {
      const p = Math.max(0, (t - t0) / duracion) * 1.35
      setProgreso(Math.min(1.35, p))
      if (p < 1.35) raf.current = requestAnimationFrame(paso)
    }
    raf.current = requestAnimationFrame(paso)
  }, [])
  return { progreso, lanzar }
}

function Aviso({ texto, onCerrar }: { texto: string; onCerrar: () => void }) {
  useEffect(() => { const t = setTimeout(onCerrar, 4200); return () => clearTimeout(t) }, [texto])
  return <div className="toast" role="status">{texto}</div>
}

function Modal({ onCerrar }: { onCerrar: () => void }) {
  return (
    <div className="modal" onClick={onCerrar}>
      <div className="modal__caja panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Agrofriends">
        <HojaE size="44px" />
        <h3>Agrofriends</h3>
        <p>Con tu cuenta podrás guardar tus parcelas, recibir avisos y descubrir a los agricultores de tu zona:
          qué cultivan, cómo van sus campos y sus novedades.</p>
        <p className="sutil">Disponible en la siguiente fase del prototipo.</p>
        <button className="boton boton--primario" onClick={onCerrar}>Entendido</button>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------------------ portada
function Portada({ onEntrar, onCuenta }: { onEntrar: () => void; onCuenta: () => void }) {
  const [demo, setDemo] = useState<Analisis | null>(null)
  const { progreso, lanzar } = useEscaneo()
  useEffect(() => { cargarDemo().then((d) => { setDemo(d); lanzar(900, 3200) }) }, [])

  return (
    <div className="portada">
      <section className="heroe">
        <div className="heroe__mapa">
          <MapView analisis={demo} parcela={null} colorVar="ndvi" alturaVar="ndvi" progreso={progreso}
            vista3d cinematica interactivo={false} margen={margenPortada}
            inicio={{ centro: [-3.5568, 40.0462], zoom: movil() ? 15.4 : 16.1 }} />
        </div>
        <div className="heroe__velo" />
        <nav className="nav">
          <Logo size={28} />
          <div className="nav__enlaces">
            <a href="#como">Cómo funciona</a>
            <a href="#agrofriends">Agrofriends</a>
            <button className="boton boton--suave" onClick={onCuenta}>Entrar</button>
          </div>
        </nav>
        <div className="heroe__texto">
          <h1>El vigor de tu parcela, visto desde el satélite.</h1>
          <p>Compara tu cultivo con el de tus vecinas y descubre cuánto le queda para llegar a su máximo.
            Con datos oficiales del SIGPAC y del satélite Sentinel-2.</p>
          <div className="heroe__acciones">
            <button className="boton boton--primario boton--grande" onClick={onEntrar}>Analizar mi parcela</button>
            <a className="boton boton--suave boton--grande" href="#como">Cómo funciona</a>
          </div>
          <ul className="heroe__datos">
            <li><b>10 m</b><span>de detalle por píxel</span></li>
            <li><b>~5 días</b><span>entre imágenes nuevas</span></li>
            <li><b>Toda España</b><span>con tu referencia SIGPAC</span></li>
          </ul>
        </div>
        {demo && (
          <div className="heroe__tarjeta panel">
            <span className="etiqueta">Aranjuez · Pol. 11 · Parc. 14</span>
            <div className="heroe__tarjeta-fila">
              <div><b>{numero(demo.actual.ndvi ?? 0)}</b><span>NDVI</span></div>
              <div><b>{Math.round(demo.pct_max_propio ?? 0)}%</b><span>de su máximo</span></div>
              <div><b>{Math.round(demo.vecinas.percentil ?? 0)}%</b><span>vecinas superadas</span></div>
            </div>
            <span className="sutil">Datos simulados de demostración</span>
          </div>
        )}
      </section>

      <section className="banda" id="como">
        <h2>Tres pasos, ninguna complicación</h2>
        <div className="pasos">
          <article>
            <svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 4c-6 0-11 5-11 11 0 8 11 21 11 21s11-13 11-21c0-6-5-11-11-11z" /><circle cx="20" cy="15" r="4" /></svg>
            <h3>Elige tu parcela</h3>
            <p>Tócala en el mapa o escribe su referencia SIGPAC: provincia, municipio, polígono, parcela y recinto.</p>
          </article>
          <article>
            <svg viewBox="0 0 40 40" aria-hidden="true"><rect x="6" y="22" width="5" height="12" /><rect x="14" y="14" width="5" height="20" /><rect x="22" y="18" width="5" height="16" /><rect x="30" y="8" width="5" height="26" /></svg>
            <h3>El satélite la escanea</h3>
            <p>Cada cuadrado de 10 × 10 m se convierte en una columna: cuanto más alta y verde, más vigor tiene tu cultivo.</p>
          </article>
          <article>
            <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="14" cy="16" r="5" /><circle cx="27" cy="16" r="5" /><path d="M4 34c1-6 5-9 10-9s9 3 10 9M17 34c1-6 5-9 10-9s9 3 10 9" /></svg>
            <h3>Compárate con tu zona</h3>
            <p>Te decimos cómo vas frente a las parcelas con tu mismo cultivo y qué revisar si te quedas atrás.</p>
          </article>
        </div>
      </section>

      <section className="banda banda--verde" id="agrofriends">
        <div className="agro">
          <div>
            <h2>Agrofriends</h2>
            <p>Encuentra a los agricultores de tu zona, mira qué cultivan y cómo van sus campos, y síguelos
              para no perderte sus novedades. Tú decides qué compartes: tu ubicación siempre aparece aproximada.</p>
            <button className="boton boton--claro" onClick={onCuenta}>Crear mi cuenta</button>
          </div>
          <div className="agro__mapa" aria-hidden="true">
            {[[22, 30], [58, 22], [74, 58], [36, 66], [50, 44]].map(([x, y], i) => (
              <span key={i} className="agro__punto" style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${i * 0.6}s` }}>
                <HojaE tono={i % 2 ? 'claro' : 'oscuro'} size="22px" />
              </span>
            ))}
          </div>
        </div>
      </section>

      <footer className="pie">
        <Logo size={20} />
        <p>Trabajo académico · Ingeniería GIS, Universidad Politécnica de Madrid.<br />
          Recintos y cultivos © FEGA O.A. (CC BY 4.0) · Imágenes Copernicus Sentinel-2 · Ortofoto PNOA © IGN.</p>
      </footer>
    </div>
  )
}

// ------------------------------------------------------------------------------ visor
function Visor({ onInicio, onCuenta }: { onInicio: () => void; onCuenta: () => void }) {
  const [parcela, setParcela] = useState<Parcela | null>(null)
  const [analisis, setAnalisis] = useState<Analisis | null>(null)
  const [cargando, setCargando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [colorVar, setColor] = useState<Variable>('ndvi')
  const [alturaVar, setAltura] = useState<Variable>('ndvi')
  const [vista3d, setVista3d] = useState(true)
  const [misParcelas, setMisParcelas] = useState(true)
  const { progreso, lanzar } = useEscaneo()

  const abrir = async (p: Parcela | null) => {
    if (!p) {
      setAviso(MODO_DEMO
        ? 'En la demostración solo está disponible la parcela de Aranjuez (28 · 13 · 11 · 14 · 2).'
        : 'No hay ningún recinto SIGPAC ahí. Prueba en otra parcela.')
      return
    }
    setParcela(p)
    setCargando(true)
    try {
      const a = await analizar(p)
      setAnalisis(a)
      lanzar(1500)
    } catch (e) {
      setAviso(`No se pudo analizar la parcela: ${(e as Error).message}`)
    } finally {
      setCargando(false)
    }
  }

  return (
    <div className="visor">
      <MapView analisis={analisis} parcela={parcela} colorVar={colorVar} alturaVar={alturaVar}
        progreso={progreso} vista3d={vista3d} margen={margenVisor}
        onClick={async (lon, lat) => { if (!cargando) abrir(await parcelaPorPunto(lon, lat)) }} />

      <header className="barra">
        <button className="barra__logo" onClick={onInicio} aria-label="Volver a la portada"><Logo size={22} /></button>
        <Buscador inicial={REF_DEMO} onBuscar={async (ref) => abrir(await parcelaPorReferencia(ref))} />
        {MODO_DEMO && <span className="pastilla">Demostración · datos simulados a 20/06/2026</span>}
        <button className="boton boton--suave barra__cuenta" onClick={onCuenta}>Entrar</button>
      </header>

      <aside className={`mis panel ${misParcelas ? '' : 'mis--cerrado'}`}>
        <button className="mis__cab" onClick={() => setMisParcelas(!misParcelas)} aria-expanded={misParcelas}>
          <span>Mis parcelas</span>
          <svg className="seccion__flecha" viewBox="0 0 12 12" width="12" height="12"><path d="M2 4l4 4 4-4" /></svg>
        </button>
        {misParcelas && (
          <div className="mis__lista">
            <button className={`mis__item ${analisis ? 'mis__item--activo' : ''}`}
              onClick={async () => abrir(await parcelaPorReferencia({ ...REF_DEMO, agregado: 0, zona: 0 }))}>
              <span className="mis__punto" style={{ background: 'var(--hoja)' }} />
              <span><b>Vega de Aranjuez</b><small>{nombreCultivo(4)} · 7,69 ha</small></span>
              {analisis && <em>{numero(analisis.actual.ndvi ?? 0)}</em>}
            </button>
            <button className="mis__nueva" onClick={onCuenta}>+ Guardar más parcelas</button>
          </div>
        )}
      </aside>

      {analisis && (
        <SelectorCapas colorVar={colorVar} alturaVar={alturaVar} vista3d={vista3d}
          setColor={setColor} setAltura={setAltura} setVista3d={setVista3d} />
      )}

      {analisis && progreso >= 1.35 && <FichaParcela a={analisis} onCerrar={() => { setAnalisis(null); setParcela(null) }} />}

      {!analisis && !cargando && (
        <div className="pista panel">
          <HojaE size="20px" />
          <span>Toca una parcela del mapa o búscala por su referencia SIGPAC</span>
          {MODO_DEMO && (
            <button className="boton boton--primario" onClick={async () => abrir(await parcelaPorReferencia({ ...REF_DEMO, agregado: 0, zona: 0 }))}>
              Probar con la de Aranjuez
            </button>
          )}
        </div>
      )}
      {(cargando || (analisis && progreso > 0 && progreso < 1.35)) && (
        <div className="pista panel pista--escaneo">
          <span className="girando" />
          <span>{cargando ? 'Consultando SIGPAC y Sentinel-2…' : `Escaneando ${analisis?.pixeles.length} píxeles de 10 × 10 m…`}</span>
        </div>
      )}
      {aviso && <Aviso texto={aviso} onCerrar={() => setAviso(null)} />}
    </div>
  )
}

export default function App() {
  const [vista, setVista] = useState<'portada' | 'mapa'>(location.hash === '#mapa' ? 'mapa' : 'portada')
  const [cuenta, setCuenta] = useState(false)
  useEffect(() => {
    const f = () => setVista(location.hash === '#mapa' ? 'mapa' : 'portada')
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  const ir = (v: 'portada' | 'mapa') => { location.hash = v === 'mapa' ? 'mapa' : ''; setVista(v); window.scrollTo(0, 0) }
  return (
    <>
      {vista === 'portada'
        ? <Portada onEntrar={() => ir('mapa')} onCuenta={() => setCuenta(true)} />
        : <Visor onInicio={() => ir('portada')} onCuenta={() => setCuenta(true)} />}
      {cuenta && <Modal onCerrar={() => setCuenta(false)} />}
    </>
  )
}
