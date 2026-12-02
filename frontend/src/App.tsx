import { useCallback, useEffect, useRef, useState } from 'react'
import MapView from './components/MapView'
import FichaParcela from './components/FichaParcela'
import SelectorCapas from './components/SelectorCapas'
import Buscador from './components/Buscador'
import { Logo, Simbolo } from './components/Logo'
import Portada from './components/Portada'
import { MODO_DEMO, URL_API, analizar, parcelaPorPunto, parcelaPorReferencia, recintosEn, serieVecinas, servidorActivo } from './lib/api'
import { nombreCultivo } from './lib/cultivos'
import { numero } from './lib/colors'
import type { Analisis, Parcela, Variable } from './lib/types'

const movil = () => window.innerWidth <= 860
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

const PASOS_CARGA = [
  'Consultando el recinto en el SIGPAC…',
  'Buscando vecinas con el mismo cultivo…',
  'Leyendo 9 años de imágenes Sentinel-2…',
  'Quitando nubes y sombras…',
  'Midiendo cada píxel de 10 × 10 m…',
  'Comparando con tus vecinas…',
  'Casi listo…',
]
function MensajeCarga() {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (MODO_DEMO) return
    const id = setInterval(() => setI((x) => Math.min(x + 1, PASOS_CARGA.length - 1)), 6000)
    return () => clearInterval(id)
  }, [])
  return <>{MODO_DEMO ? 'Consultando SIGPAC y Sentinel-2…' : PASOS_CARGA[i]}</>
}

function Aviso({ texto, onCerrar }: { texto: string; onCerrar: () => void }) {
  useEffect(() => { const t = setTimeout(onCerrar, 4200); return () => clearTimeout(t) }, [texto])
  return <div className="toast" role="status">{texto}</div>
}

function Modal({ onCerrar }: { onCerrar: () => void }) {
  return (
    <div className="modal" onClick={onCerrar}>
      <div className="modal__caja panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Agrofriends">
        <Simbolo size={52} />
        <h3>Agrofriends</h3>
        <p>Con tu cuenta podrás guardar tus parcelas, recibir avisos y descubrir a los agricultores de tu zona:
          qué cultivan, cómo van sus campos y sus novedades.</p>
        <p className="sutil">Disponible en la siguiente fase del prototipo.</p>
        <button className="boton boton--primario" onClick={onCerrar}>Entendido</button>
      </div>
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
  // Con mucho zoom los paneles se vuelven translúcidos para no tapar la parcela
  const [cerca, setCerca] = useState(false)
  // Modo real: estado de la conexión con el backend y lindes SIGPAC visibles
  const [conexion, setConexion] = useState<'ok' | 'fallo' | 'comprobando'>(MODO_DEMO ? 'ok' : 'comprobando')
  const [recintos, setRecintos] = useState<{ ref: string; anillo: number[][] }[]>([])
  const [zoom, setZoom] = useState(15.6)
  const pedidoRecintos = useRef(0)
  useEffect(() => { servidorActivo().then((ok) => setConexion(ok ? 'ok' : 'fallo')) }, [])
  const alMover = (b: [number, number, number, number], z: number) => {
    setZoom(z)
    if (MODO_DEMO || z < 15) { setRecintos([]); return }
    const id = ++pedidoRecintos.current
    recintosEn(b).then((r) => { if (id === pedidoRecintos.current) setRecintos(r) }).catch(() => {})
  }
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
      // La línea de las vecinas llega después y se añade a la gráfica sin bloquear la vista
      if (!MODO_DEMO) {
        serieVecinas(p).then((v) => setAnalisis((prev) => prev && prev.parcela.referencia_texto === a.parcela.referencia_texto
          ? { ...prev, serie: prev.serie.map((q, i) => ({ ...q, vecinas: v[i] ?? null })) } : prev)).catch(() => {})
      }
    } catch (e) {
      setAviso(`No se pudo analizar la parcela: ${(e as Error).message}`)
    } finally {
      setCargando(false)
    }
  }

  return (
    <div className={`visor ${cerca ? 'visor--cerca' : ''}`}>
      <MapView analisis={analisis} parcela={parcela} colorVar={colorVar} alturaVar={alturaVar}
        progreso={progreso} vista3d={vista3d} margen={margenVisor}
        onZoom={(z) => setCerca(z >= 16.9)}
        recintos={analisis ? [] : recintos} onMover={alMover}
        onClick={async (lon, lat) => { if (!cargando) abrir(await parcelaPorPunto(lon, lat)) }} />

      <header className="barra">
        <button className="barra__logo" onClick={onInicio} aria-label="Volver a la portada"><Logo size={22} /></button>
        <Buscador inicial={REF_DEMO} onBuscar={async (ref) => abrir(await parcelaPorReferencia(ref))} />
        <span className={`pastilla ${conexion === 'fallo' ? 'pastilla--error' : ''}`}>
          {MODO_DEMO ? 'Demostración · datos simulados a 20/06/2026'
            : conexion === 'fallo' ? 'Sin conexión con el servidor' : 'Datos reales · Sentinel-2 y SIGPAC'}
        </span>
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
              <span className="mis__punto" style={{ background: 'var(--esmeralda)' }} />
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
          <Simbolo size={26} />
          <span>{!MODO_DEMO && zoom < 15 ? 'Acerca el mapa para ver las parcelas del SIGPAC'
            : 'Toca una parcela del mapa o búscala por su referencia SIGPAC'}</span>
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
          <span>{cargando ? <MensajeCarga /> : `Escaneando ${analisis?.pixeles.length} píxeles de 10 × 10 m…`}</span>
        </div>
      )}
      {aviso && <Aviso texto={aviso} onCerrar={() => setAviso(null)} />}
      {conexion === 'fallo' && (
        <div className="aviso-conexion panel" role="alert">
          <b>No se puede conectar con {URL_API}</b>
          <p>Comprueba que el servidor está en marcha (<code>uvicorn greensat.api:app --port 8000</code> en la carpeta
            backend). Si Chrome pregunta si esta web puede acceder a dispositivos de tu red local, pulsa <b>Permitir</b> y recarga.</p>
          <a className="boton boton--suave" href="?api=demo#mapa">Volver a la demostración</a>
        </div>
      )}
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
