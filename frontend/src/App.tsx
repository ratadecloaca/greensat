import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MapView from './components/MapView'
import FichaParcela from './components/FichaParcela'
import SelectorCapas from './components/SelectorCapas'
import PanelDiagnostico from './components/PanelDiagnostico'
import { CAPAS_INICIO, CAPAS_RESULTADO, coloresCultivos, type Capas } from './lib/capas'
import Seleccion from './components/Seleccion'
import Buscador from './components/Buscador'
import { Logo, Simbolo } from './components/Logo'
import Portada from './components/Portada'
import Agrofriends, { novedadAutomatica } from './components/Agrofriends'
import { Acceso, BotonCuenta, Contador } from './components/Cuenta'
import AnadirParcela from './components/AnadirParcela'
import { ProveedorSesion, tomarPendiente, useSesion } from './lib/sesion'
import { sb, type ParcelaGuardada } from './lib/supabase'
import { MODO_DEMO, URL_API, analizar, estadoMotor, parcelaPorPunto, parcelaPorReferencia, fincaRapida, fincaPorReferencia, potencialRapido,
  recintosEn, recintosRapido, serieVecinas, servidorActivo, type EstadoMotor } from './lib/api'
import { nombreCultivo } from './lib/cultivos'
import { RAMPA_BRECHA, gradiente, numero, rangoNdvi } from './lib/colors'
import type { Analisis, Modo, Parcela, Potencial, RecintoMapa, Variable, VarPot } from './lib/types'

const MAX_PARCELAS = 200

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

function BotonAgrofriends() {
  const { contadores } = useSesion()
  return (
    <button className="buscador__boton boton-agro" onClick={() => { location.hash = 'agrofriends' }}>
      <svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><circle cx="7" cy="7" r="3" /><circle cx="14" cy="8" r="2.4" /><path d="M2 17c.6-3 2.6-4.6 5-4.6s4.4 1.6 5 4.6M12 12.6c2.6-.3 4.6 1.2 5.2 4.4" /></svg>
      <span>Agrofriends</span>
      <Contador n={contadores.solicitudes + contadores.mensajes} />
    </button>
  )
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

// ------------------------------------------------------------------------------ visor
function Visor({ onInicio }: { onInicio: () => void }) {
  const { session, abrirAcceso } = useSesion()
  const uid = session?.user.id
  // Parcelas guardadas del usuario (Supabase)
  const [guardadas, setGuardadas] = useState<ParcelaGuardada[]>([])
  const [nombreNueva, setNombreNueva] = useState<string | null>(null)
  const cargarGuardadas = async () => {
    if (!uid) { setGuardadas([]); return }
    const { data } = await sb.from('parcelas').select('*').eq('usuario', uid).order('creado')
    setGuardadas((data ?? []) as ParcelaGuardada[])
  }
  useEffect(() => { cargarGuardadas() }, [uid])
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
  // GreenSat abre directamente el diagnóstico de tu parcela (el flujo del trabajo de SIG).
  // El modo «vigor» antiguo solo queda para la demostración sin servidor.
  const MODO_INICIAL: Modo = MODO_DEMO ? 'vigor' : 'potencial'
  const modoRef = useRef<Modo>(MODO_INICIAL)
  useEffect(() => { servidorActivo().then((ok) => setConexion(ok ? 'ok' : 'fallo')) }, [])
  const alMover = (b: [number, number, number, number], z: number) => {
    setZoom(z)
    ultimaVista.current = { b, z }
    if (modoRef.current === 'potencial') { pedirRecintosPot(b, z); return }
    if (MODO_DEMO || z < 15) { setRecintos([]); return }
    const id = ++pedidoRecintos.current
    recintosEn(b).then((r) => { if (id === pedidoRecintos.current) setRecintos(r) }).catch(() => {})
  }
  const { progreso, lanzar } = useEscaneo()

  // ---- modo potencial: motor rápido (todo precalculado por provincia en el servidor local)
  const [modo, setModoEstado] = useState<Modo>(MODO_INICIAL)
  const setModo = (m: Modo) => { modoRef.current = m; setModoEstado(m) }
  const [seleccion, setSeleccion] = useState<Parcela[]>([])
  const [potencial, setPotencial] = useState<Potencial | null>(null)
  const [varPot, setVarPot] = useState<VarPot>('brecha')
  const [verZonas, setVerZonas] = useState(false)
  const [recintosPot, setRecintosPot] = useState<RecintoMapa[]>([])
  const [capas, setCapas] = useState<Capas>(CAPAS_INICIO)
  const [enfocar, setEnfocar] = useState<{ ref: string; n: number } | null>(null)
  const cultivos = useMemo(() => {
    const refs = new Set(seleccion.map((p) => p.referencia_texto))
    return coloresCultivos(recintosPot.filter((r) => refs.has(r.ref)), potencial)
  }, [recintosPot, potencial, seleccion])
  useEffect(() => { setCapas(potencial ? CAPAS_RESULTADO : CAPAS_INICIO) }, [potencial])
  const [motor, setMotor] = useState<EstadoMotor | null>(null)
  const ultimaVista = useRef<{ b: [number, number, number, number]; z: number } | null>(null)
  const rango = useMemo(() => rangoNdvi(potencial?.pixeles ?? []), [potencial])
  useEffect(() => { if (modo === 'potencial') estadoMotor().then(setMotor) }, [modo])
  const provinciasListas = motor?.provincias.filter((p) => p.lista) ?? []

  const pedirRecintosPot = (b: [number, number, number, number], z: number) => {
    if (z < 13) { setRecintosPot([]); return }
    const id = ++pedidoRecintos.current
    recintosRapido(b).then((r) => { if (id === pedidoRecintos.current) setRecintosPot(r) }).catch(() => {})
  }
  const cambiarModo = (m: Modo) => {
    setModo(m)
    if (m === 'potencial' && ultimaVista.current) pedirRecintosPot(ultimaVista.current.b, ultimaVista.current.z)
  }
  // Tocar el mapa añade la parcela SIGPAC entera (todos sus recintos); tocarla otra vez la quita
  const alternarFinca = (ps: Parcela[], reemplazar = false) => {
    if (!ps.length) {
      setAviso(provinciasListas.length
        ? `Ahí no hay ninguna parcela con cultivo en las provincias preparadas (${provinciasListas.map((x) => x.nombre).join(', ')}).`
        : 'Aún no hay ninguna provincia preparada en el motor.')
      return
    }
    const refs = new Set(ps.map((p) => p.referencia_texto))
    const ya = !reemplazar && seleccion.some((q) => refs.has(q.referencia_texto))
    const resto = reemplazar ? [] : seleccion.filter((q) => !refs.has(q.referencia_texto))
    const nueva = ya ? resto : [...resto, ...ps]
    if (nueva.length > MAX_PARCELAS) { setAviso(`Como máximo ${MAX_PARCELAS} recintos a la vez.`); return }
    setSeleccion(nueva)
    if (reemplazar) setEnfocar((e) => ({ ref: ps[0].referencia_texto, n: (e?.n ?? 0) + 1 }))
  }
  // Cada cambio en la parcela se calcula al momento (todo está precalculado)
  useEffect(() => {
    if (modo !== 'potencial') return
    if (!seleccion.length) { setPotencial(null); return }
    const t = setTimeout(calcular, 120)
    return () => clearTimeout(t)
  }, [seleccion])
  const alternar = (p: Parcela | null) => {
    if (!p) {
      setAviso(provinciasListas.length
        ? `Ahí no hay un recinto con cultivo en las provincias preparadas (${provinciasListas.map((x) => x.nombre).join(', ')}).`
        : 'Aún no hay ninguna provincia preparada en el motor.')
      return
    }
    const ya = seleccion.some((q) => q.referencia_texto === p.referencia_texto)
    if (!ya && seleccion.length >= MAX_PARCELAS) { setAviso(`Como máximo ${MAX_PARCELAS} parcelas por consulta.`); return }
    setPotencial(null)
    setSeleccion(ya ? seleccion.filter((q) => q.referencia_texto !== p.referencia_texto) : [...seleccion, p])
  }
  const calcular = async () => {
    setCargando(true)
    try {
      const r = await potencialRapido(seleccion.map((p) => p.referencia_texto))
      setPotencial(r)
      lanzar(200, 1600)
    } catch (e) {
      setAviso(`No se pudo calcular el potencial: ${(e as Error).message}`)
    } finally {
      setCargando(false)
    }
  }

  useEffect(() => {
    const ref = tomarPendiente()
    if (ref) parcelaPorReferencia({ agregado: 0, zona: 0, ...ref }).then(abrir)
  }, [])

  const guardar = async (nombre: string) => {
    if (!analisis || !uid) return
    const p = analisis.parcela
    const { error } = await sb.from('parcelas').insert({
      usuario: uid, nombre: nombre.trim() || `Pol. ${p.referencia.poligono} · Parc. ${p.referencia.parcela}`,
      referencia: p.referencia, ref_texto: p.referencia_texto, geometry: p.geometry,
      cultivo: p.propiedades.parc_producto ?? null, sistema: p.propiedades.parc_sistexp ?? null,
      superficie_m2: p.propiedades.parc_supcult ?? null, ultimo_ndvi: analisis.actual.ndvi,
      ultimo_pct_max: analisis.pct_max_propio, ultimo_percentil: analisis.vecinas.percentil ?? null,
      fecha_imagen: analisis.demo ? null : analisis.fecha_imagen,
    })
    setAviso(error ? `No se pudo guardar: ${error.message}` : 'Parcela guardada en tu cuenta.')
    setNombreNueva(null)
    cargarGuardadas()
  }
  const yaGuardada = analisis ? guardadas.find((x) => x.ref_texto === analisis.parcela.referencia_texto) : undefined
  const accionGuardar = !analisis ? null : !uid ? (
    <button className="boton boton--suave boton--peq" onClick={() => abrirAcceso('entrar', 'Entra o crea tu cuenta para guardar tus parcelas.')}>
      Guardar en mis parcelas
    </button>
  ) : yaGuardada ? <span className="chip chip--fase">Guardada como «{yaGuardada.nombre}»</span>
    : nombreNueva !== null ? (
      <form className="renombrar" onSubmit={(e) => { e.preventDefault(); guardar(nombreNueva) }}>
        <input value={nombreNueva} onChange={(e) => setNombreNueva(e.target.value)} autoFocus maxLength={80} placeholder="Nombre de la parcela" />
        <button className="boton boton--primario boton--peq">Guardar</button>
      </form>
    ) : (
      <button className="boton boton--primario boton--peq" onClick={() => setNombreNueva(`Pol. ${analisis.parcela.referencia.poligono} · Parc. ${analisis.parcela.referencia.parcela}`)}>
        Guardar en mis parcelas
      </button>
    )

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
      const g = guardadas.find((x) => x.ref_texto === a.parcela.referencia_texto)
      if (g && uid && !a.demo) {
        await sb.from('parcelas').update({
          ultimo_ndvi: a.actual.ndvi, ultimo_pct_max: a.pct_max_propio, ultimo_percentil: a.vecinas.percentil ?? null,
          fecha_imagen: a.fecha_imagen,
        }).eq('id', g.id)
        novedadAutomatica(uid, g, a.pct_max_propio, a.vecinas.percentil ?? null).catch(() => {})
        cargarGuardadas()
      }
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
      <MapView analisis={modo === 'vigor' ? analisis : null} parcela={modo === 'vigor' ? parcela : null}
        colorVar={colorVar} alturaVar={alturaVar}
        progreso={progreso} vista3d={vista3d} margen={margenVisor}
        onZoom={(z) => setCerca(z >= 16.9)}
        recintos={modo === 'vigor' && !analisis ? recintos : []} onMover={alMover}
        recintosPot={modo === 'potencial' ? recintosPot : []}
        seleccion={modo === 'potencial' ? seleccion.map((p) => p.referencia_texto) : []}
        potencial={modo === 'potencial' ? potencial : null} capas={capas} cultivos={cultivos} enfocar={enfocar}
        onClick={async (lon, lat) => {
          if (cargando) return
          if (modo === 'vigor') abrir(await parcelaPorPunto(lon, lat))
          else if (zoom < 13) setAviso('Acerca el mapa para elegir parcelas.')
          else alternarFinca(await fincaRapida(lon, lat))
        }} />

      <header className="barra">
        <button className="barra__logo" onClick={onInicio} aria-label="Volver a la portada"><Logo size={22} /></button>
        <Buscador inicial={REF_DEMO} onBuscar={async (ref) => modo === 'potencial'
          ? alternarFinca(await fincaPorReferencia(ref), true) : abrir(await parcelaPorReferencia(ref))} />
        <BotonAgrofriends />
        <span className={`pastilla ${conexion === 'fallo' ? 'pastilla--error' : ''}`}>
          {MODO_DEMO ? 'Demostración · datos simulados a 20/06/2026'
            : conexion === 'fallo' ? 'Sin conexión con el servidor' : 'Datos reales · Sentinel-2 y SIGPAC'}
        </span>
        <div className="barra__cuenta"><BotonCuenta onAgrofriends={() => { location.hash = 'agrofriends' }} /></div>
      </header>

      {modo === 'potencial' && (
        <>
          <Seleccion lista={seleccion} potencial={potencial} cargando={cargando} cultivos={cultivos}
            onQuitar={(p) => alternar(p)} onVaciar={() => { setSeleccion([]); setPotencial(null) }}
            onEnfocar={(ref) => setEnfocar((e) => ({ ref, n: (e?.n ?? 0) + 1 }))} />
          {potencial && progreso >= 1.35 && (
            <PanelDiagnostico pot={potencial} capas={capas} setCapas={setCapas} cultivos={cultivos} recintos={recintosPot}
              rango={rango} onEnfocar={(ref) => setEnfocar((e) => ({ ref, n: (e?.n ?? 0) + 1 }))} onCerrar={() => setPotencial(null)} />
          )}
          {motor && !provinciasListas.length && (
            <div className="aviso-motor panel" role="status">
              <b>El motor aún no tiene ninguna provincia preparada.</b>
              <p className="sutil">En la carpeta backend: <code>python -m greensat.motor.precalcular 28 23</code> (Madrid y Jaén)
                o <code>--todas</code> para toda España. Se hace una vez y después todo responde al instante.</p>
            </div>
          )}
          {!seleccion.length && !cargando && provinciasListas.length > 0 && (
            <div className="pista panel">
              <Simbolo size={26} />
              <span>{zoom < 13 ? `Acerca el mapa a una zona agrícola. Provincias listas: ${provinciasListas.map((x) => x.nombre).join(', ')}`
                : 'Toca tu parcela en el mapa. Se cogen todos sus recintos, aunque tengan cultivos distintos'}</span>
            </div>
          )}
          {cargando && (
            <div className="pista panel pista--escaneo"><span className="girando" /><span>Analizando tu parcela…</span></div>
          )}
        </>
      )}

      {modo === 'vigor' && <>
      <aside className={`mis panel ${misParcelas ? '' : 'mis--cerrado'}`}>
        <button className="mis__cab" onClick={() => setMisParcelas(!misParcelas)} aria-expanded={misParcelas}>
          <span>Mis parcelas</span>
          <svg className="seccion__flecha" viewBox="0 0 12 12" width="12" height="12"><path d="M2 4l4 4 4-4" /></svg>
        </button>
        {misParcelas && (
          <div className="mis__lista">
            {uid ? (
              <>
                {guardadas.map((g) => (
                  <button key={g.id} className={`mis__item ${analisis?.parcela.referencia_texto === g.ref_texto ? 'mis__item--activo' : ''}`}
                    onClick={async () => abrir(await parcelaPorReferencia(g.referencia))}>
                    <span className="mis__punto" style={{ background: 'var(--esmeralda)' }} />
                    <span><b>{g.nombre}</b><small>{nombreCultivo(g.cultivo ?? undefined)}{g.superficie_m2 ? ` · ${numero(g.superficie_m2 / 10000, 2)} ha` : ''}</small></span>
                    {g.ultimo_ndvi != null && <em>{numero(g.ultimo_ndvi)}</em>}
                  </button>
                ))}
                {guardadas.length === 0 && <p className="sutil mis__vacio">Analiza una parcela y pulsa «Guardar en mis parcelas», o añádela por su referencia.</p>}
                <AnadirParcela compacto onGuardada={cargarGuardadas} />
                <button className="mis__nueva" onClick={() => { location.hash = 'agrofriends/perfil' }}>Gestionar mis parcelas</button>
              </>
            ) : (
              <>
                <button className={`mis__item ${analisis ? 'mis__item--activo' : ''}`}
                  onClick={async () => abrir(await parcelaPorReferencia({ ...REF_DEMO, agregado: 0, zona: 0 }))}>
                  <span className="mis__punto" style={{ background: 'var(--esmeralda)' }} />
                  <span><b>Vega de Aranjuez</b><small>Parcela de ejemplo · 7,69 ha</small></span>
                  {analisis && <em>{numero(analisis.actual.ndvi ?? 0)}</em>}
                </button>
                <button className="mis__nueva" onClick={() => abrirAcceso('entrar', 'Entra o crea tu cuenta para guardar tus parcelas.')}>
                  + Entra para guardar tus parcelas
                </button>
              </>
            )}
          </div>
        )}
      </aside>

      {analisis && (
        <SelectorCapas colorVar={colorVar} alturaVar={alturaVar} vista3d={vista3d}
          setColor={setColor} setAltura={setAltura} setVista3d={setVista3d} />
      )}

      {analisis && progreso >= 1.35 && <FichaParcela a={analisis} accion={accionGuardar} onCerrar={() => { setAnalisis(null); setParcela(null); setNombreNueva(null) }} />}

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
      </>}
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

type Ruta = 'portada' | 'mapa' | 'agrofriends'
const rutaActual = (): Ruta => {
  const h = location.hash.replace('#', '')
  return h === 'mapa' ? 'mapa' : h.startsWith('agrofriends') ? 'agrofriends' : 'portada'
}

function Rutas() {
  const { session, abrirAcceso } = useSesion()
  const [vista, setVista] = useState<Ruta>(rutaActual)
  useEffect(() => {
    const f = () => { const r = rutaActual(); setVista((v) => { if (v !== r) window.scrollTo(0, 0); return r }) }
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])
  const ir = (r: Ruta) => { location.hash = r === 'portada' ? '' : r }
  // Con la sesión iniciada no hace falta pasar por la portada: al abrir la web o al entrar,
  // se va directo al mapa. La portada sigue disponible pulsando el logo.
  const uid = session?.user.id
  const primeraVez = useRef(true)
  useEffect(() => {
    if (!uid) return
    if (rutaActual() === 'portada' && (primeraVez.current || !location.hash)) ir('mapa')
    primeraVez.current = false
  }, [uid])
  return (
    <>
      {vista === 'portada' && <Portada onEntrar={() => ir('mapa')}
        onCuenta={() => (session ? ir('agrofriends') : abrirAcceso('registro'))} />}
      {vista === 'mapa' && <Visor onInicio={() => ir('portada')} />}
      {vista === 'agrofriends' && <Agrofriends onMapa={() => ir('mapa')} />}
      <Acceso />
    </>
  )
}

export default function App() {
  return <ProveedorSesion><Rutas /></ProveedorSesion>
}
