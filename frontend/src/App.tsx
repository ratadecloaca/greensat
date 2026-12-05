import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MapView from './components/MapView'
import FichaParcela from './components/FichaParcela'
import SelectorCapas from './components/SelectorCapas'
import PanelResultado from './components/PanelResultado'
import MisParcelas from './components/MisParcelas'
import { coloresExplotacion } from './lib/capas'
import Buscador from './components/Buscador'
import { Logo, Simbolo } from './components/Logo'
import Portada from './components/Portada'
import Agrofriends, { novedadAutomatica } from './components/Agrofriends'
import { Acceso, BotonCuenta, Contador } from './components/Cuenta'
import AnadirParcela from './components/AnadirParcela'
import BuscarAgro from './components/BuscarAgro'
import { ProveedorSesion, tomarPendiente, useSesion } from './lib/sesion'
import { iniciales, nombreCompleto, sb, type Cercano, type ParcelaGuardada } from './lib/supabase'
import { MODO_DEMO, URL_API, analizar, estadoMotor, parcelaPorPunto, parcelaPorReferencia, fincaPorReferencia, potencialRapido,
  recintosEn, serieVecinas, catastroVista, catastroPunto, catastroReferencia, servidorActivo, type EstadoMotor } from './lib/api'
import { nombreCultivo } from './lib/cultivos'
import { RAMPA_BRECHA, gradiente, numero, rangoNdvi } from './lib/colors'
import type { Analisis, ColorPot, Modo, Parcela, ParcelaCat, Potencial, Variable } from './lib/types'

const MAX_PARCELAS = 200

/** Reduce el resultado al conjunto de recintos SIGPAC de una parcela catastral. */
function resultadoDeParcela(pot: Potencial | null, parcela: ParcelaCat | null): Potencial | null {
  if (!pot || !parcela) return pot
  const refs = new Set(parcela.recintos)
  const indices = pot.parcelas.flatMap((p, i) => refs.has(p.referencia_texto) ? [i] : [])
  const remap = new Map(indices.map((old, i) => [old, i]))
  const parcelas = indices.map((i) => pot.parcelas[i])
  const conDatos = parcelas.filter((p) => (p.potencial.n_pixeles ?? 0) > 0)
  const conModelo = conDatos.filter((p) => p.potencial.estado === 'ok')
  const promedio = (filas: typeof parcelas, valor: (p: typeof parcelas[number]) => number | undefined, decimales: number) => {
    const n = filas.reduce((s, p) => s + (p.potencial.n_pixeles ?? 0), 0)
    if (!n) return null
    const suma = filas.reduce((s, p) => s + (valor(p) ?? 0) * (p.potencial.n_pixeles ?? 0), 0)
    const escala = 10 ** decimales
    return Math.round((suma / n) * escala) / escala
  }
  const hectareas = (filas: typeof parcelas) => Math.round(filas.reduce((s, p) => s + (p.potencial.ha_analizadas ?? 0), 0) * 100) / 100
  return {
    ...pot,
    parcelas,
    grupos: pot.grupos.map((g) => ({ ...g, parcelas: g.parcelas.flatMap((old) => remap.has(old) ? [remap.get(old)!] : []) })),
    pixeles: pot.pixeles.filter((p) => remap.has(p.p)).map((p) => ({ ...p, p: remap.get(p.p)! })),
    malla: (pot.malla ?? []).filter((m) => remap.has(m.p)).map((m) => ({ ...m, p: remap.get(m.p)! })),
    zonas: { ...pot.zonas, features: pot.zonas.features.filter((f) => remap.has(f.properties.p))
      .map((f) => ({ ...f, properties: { ...f.properties, p: remap.get(f.properties.p)! } })) },
    total: {
      ...pot.total,
      n_parcelas: parcelas.length,
      n_analizadas: conModelo.length,
      ha_analizadas: hectareas(conModelo),
      ha_con_ndvi: hectareas(conDatos),
      ndvi_medio: promedio(conDatos, (p) => p.potencial.ndvi_medio, 3),
      ndvi_con_modelo: promedio(conModelo, (p) => p.potencial.ndvi_medio, 3),
      potencial_medio: promedio(conModelo, (p) => p.potencial.potencial_medio, 3),
      brecha_media: promedio(conModelo, (p) => p.potencial.brecha_media, 1),
      pct_del_potencial: promedio(conModelo, (p) => p.potencial.pct_del_potencial, 1),
    },
  }
}

const movil = () => window.innerWidth <= 860
const margenVisor = () => movil()
  ? { top: 60, bottom: window.innerHeight * 0.5, left: 0, right: 0 }
  : { top: 60, bottom: 0, left: 340, right: 440 }

const margenAgro = () => movil()
  ? { top: 70, bottom: window.innerHeight * 0.48, left: 0, right: 0 }
  : { top: 70, bottom: 0, left: 380, right: 0 }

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

function BotonAgrofriends({ activo, onClick }: { activo: boolean; onClick: () => void }) {
  const { contadores } = useSesion()
  return (
    <button className={`buscador__boton boton-agro ${activo ? 'boton-agro--on' : ''}`} onClick={onClick} aria-pressed={activo}>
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
  const { session, perfil, abrirAcceso } = useSesion()
  // Modo «Buscar» de Agrofriends sobre el mismo mapa
  const [modoAgro, setModoAgro] = useState(false)
  const [cercanos, setCercanos] = useState<Cercano[] | null>(null)
  const [selPersona, setSelPersona] = useState<string | null>(null)
  const [camara, setCamara] = useState<{ token: number; puntos?: [number, number][]; centro?: [number, number]; zoom?: number; pitch?: number; bearing?: number }>()
  const cargarCercanos = async () => {
    const { data } = await sb.rpc('agricultores_cercanos', { km: 50 })
    setCercanos((data ?? []) as Cercano[])
    return (data ?? []) as Cercano[]
  }
  const alternarAgro = async () => {
    if (modoAgro) { cerrarAgro(); return }
    if (!session) { abrirAcceso('entrar', 'Entra o crea tu cuenta para ver a los agricultores de tu zona.'); return }
    if (!perfil) { location.hash = 'agrofriends/perfil'; return }
    setModoAgro(true); setSelPersona(null); setCercanos(null)
    const l = await cargarCercanos()
    setCamara({ token: Date.now(), puntos: [[perfil.lon, perfil.lat], ...l.map((x) => [x.lon, x.lat] as [number, number])] })
  }
  const cerrarAgro = () => {
    setModoAgro(false); setSelPersona(null)
    const c = analisis?.parcela.centroide
    if (c) setCamara({ token: Date.now(), centro: c, zoom: 16.25, pitch: vista3d ? 60 : 0, bearing: vista3d ? -30 : 0 })
  }
  const elegirPersona = (id: string | null) => {
    setSelPersona(id)
    const x = cercanos?.find((q) => q.id === id)
    if (x) setCamara({ token: Date.now(), centro: [x.lon, x.lat], zoom: 11.5 })
    else if (id === null && perfil && cercanos) {
      setCamara({ token: Date.now(), puntos: [[perfil.lon, perfil.lat], ...cercanos.map((q) => [q.lon, q.lat] as [number, number])] })
    }
  }
  const personasMapa = modoAgro && perfil ? [
    { id: perfil.id, lon: perfil.lon, lat: perfil.lat, nombre: nombreCompleto(perfil), iniciales: iniciales(perfil), foto_url: perfil.foto_url, yo: true },
    ...(cercanos ?? []).map((x) => ({ id: x.id, lon: x.lon, lat: x.lat, nombre: nombreCompleto(x), iniciales: iniciales(x), foto_url: x.foto_url })),
  ] : undefined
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
    if (modoRef.current === 'potencial') { pedirCatastro(b, z); return }
    if (MODO_DEMO || z < 15) { setRecintos([]); return }
    const id = ++pedidoRecintos.current
    recintosEn(b).then((r) => { if (id === pedidoRecintos.current) setRecintos(r) }).catch(() => {})
  }
  const { progreso, lanzar } = useEscaneo()

  // ---- modo potencial: motor rápido (todo precalculado por provincia en el servidor local)
  const [modo, setModoEstado] = useState<Modo>(MODO_INICIAL)
  const setModo = (m: Modo) => { modoRef.current = m; setModoEstado(m) }
  // ---- Mi explotación: eliges parcelas del Catastro, pulsas Calcular y sale el resultado sobre el relieve 3D
  const [explotacion, setExplotacion] = useState<ParcelaCat[]>([])
  const [calculo, setCalculo] = useState<{ clave: string; parcelas: ParcelaCat[]; pot: Potencial | null } | null>(null)
  const [parcelaActiva, setParcelaActiva] = useState<string | null>(null)
  const potencialCompleto = calculo?.pot ?? null
  const catastroActivo = calculo?.parcelas.find((c) => c.refcat === parcelaActiva) ?? null
  const potencial = useMemo(() => resultadoDeParcela(potencialCompleto, catastroActivo), [potencialCompleto, catastroActivo])
  const [ver, setVer] = useState<ColorPot>('actual')
  const [catastro, setCatastro] = useState<ParcelaCat[]>([])
  const [cargandoCat, setCargandoCat] = useState(false)
  const cacheCat = useRef(new Map<string, ParcelaCat>())
  const [enfocar, setEnfocar] = useState<{ ref: string; n: number } | null>(null)
  const irA = (ref: string) => setEnfocar((e) => ({ ref, n: (e?.n ?? 0) + 1 }))
  const cultivos = useMemo(() => coloresExplotacion(potencial), [potencial])
  const [motor, setMotor] = useState<EstadoMotor | null>(null)
  const ultimaVista = useRef<{ b: [number, number, number, number]; z: number } | null>(null)
  const rango = useMemo(() => rangoNdvi(potencial?.pixeles ?? []), [potencial])
  useEffect(() => { if (modo === 'potencial') estadoMotor().then(setMotor) }, [modo])
  const claveActual = explotacion.map((c) => c.refcat).sort().join('|')

  // Parcelas del Catastro de la vista: se van acumulando (la primera vez en una zona tardan unos segundos)
  const pedirCatastro = (b: [number, number, number, number], z: number) => {
    if (z < 14.3) return
    let [o, s_, e, n] = b
    const lim = 0.0007
    if ((e - o) * (n - s_) > lim) {
      const cx = (o + e) / 2, cy = (s_ + n) / 2, f = Math.sqrt(lim / ((e - o) * (n - s_)))
      o = cx - (cx - o) * f; e = cx + (e - cx) * f; s_ = cy - (cy - s_) * f; n = cy + (n - cy) * f
    }
    const id = ++pedidoRecintos.current
    setCargandoCat(true)
    catastroVista([o, s_, e, n]).then((r) => {
      const m = cacheCat.current
      for (const c of r) m.set(c.refcat, c)
      if (m.size > 15000) { for (const k of [...m.keys()].slice(0, m.size - 15000)) m.delete(k) }
      setCatastro([...m.values()])
    }).catch((err) => setAviso(`Catastro: ${(err as Error).message}`))
      .finally(() => { if (id === pedidoRecintos.current) setCargandoCat(false) })
  }
  const cambiarParcela = (c: ParcelaCat | null, soloAnadir = false) => {
    if (!c) { setAviso('Ahí no hay ninguna parcela del Catastro.'); return }
    cacheCat.current.set(c.refcat, c)
    setExplotacion((l) => {
      if (l.some((q) => q.refcat === c.refcat)) return soloAnadir ? l : l.filter((q) => q.refcat !== c.refcat)
      const recintos = l.reduce((a, q) => a + q.recintos.length, 0) + c.recintos.length
      if (recintos > MAX_PARCELAS) { setAviso(`Como máximo ${MAX_PARCELAS} recintos SIGPAC a la vez.`); return l }
      return [...l, c]
    })
    if (soloAnadir) irA(c.refcat)
  }
  const elegir = async (refcat: string | null, lon: number, lat: number) => {
    if (zoom < 14.3) { setAviso('Acerca un poco más el mapa para elegir tus parcelas.'); return }
    const c = refcat ? cacheCat.current.get(refcat) ?? null : await catastroPunto(lon, lat)
    cambiarParcela(c)
  }
  const anadirSigpac = async (ref: Record<string, number>) => {
    const rs = await fincaPorReferencia(ref)
    const c0 = rs[0]?.centroide
    if (!c0) { setAviso('Esa parcela SIGPAC no está en las provincias preparadas.'); return }
    cambiarParcela(await catastroPunto(c0[0], c0[1]), true)
  }
  const calcular = async (lista: ParcelaCat[] = explotacion) => {
    const refs = lista.flatMap((c) => c.recintos)
    setParcelaActiva(null)
    setCargando(true)
    try {
      const pot = refs.length ? await potencialRapido(refs) : null
      setCalculo({ clave: lista.map((c) => c.refcat).sort().join('|'), parcelas: lista, pot })
      if (pot && pot.total.potencial_medio == null) setVer('actual')
      lanzar(400, 3400) // pasada lenta: el satélite cruza las parcelas
    } catch (e) {
      setAviso(`No se pudo calcular: ${(e as Error).message}`)
    } finally {
      setCargando(false)
    }
  }
  // Enlace directo: ?parcelas=REFCAT1,REFCAT2&calcular elige esas parcelas (y calcula)
  useEffect(() => {
    const q = new URLSearchParams(location.search)
    const refs = q.get('parcelas')?.split(',').map((x) => x.trim()).filter(Boolean)
    if (modo !== 'potencial' || !refs?.length) return
    Promise.all(refs.map((r) => catastroReferencia(r))).then((cs) => {
      const lista = cs.filter((c): c is ParcelaCat => !!c)
      for (const c of lista) cacheCat.current.set(c.refcat, c)
      setExplotacion(lista)
      if (lista[0]) irA(lista[0].refcat)
      if (q.has('calcular') && lista.length) setTimeout(() => calcular(lista), 1500)
    })
  }, [])
  const infoMapa = (p: any): string | null => {
    const n2 = (v: number) => v.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    if (p.capa === 'res-relleno') {
      const cul = cultivos.get(p.prod)?.nombre
      return `${cul ? `<b>${cul}</b><br>` : ''}Vegetación actual <b>${n2(p.n)}</b>` +
        (p.pt != null ? `<br>Potencial <b>${n2(p.pt)}</b> · brecha <b>${Math.round(p.b)} %</b>` : '<br><span>Sin red para este cultivo</span>')
    }
    if (p.capa === 'zonas-relleno') return `<b>Zona de mejora</b><br>Brecha media <b>${Math.round(p.brecha_media)} %</b> · ${n2(p.ha)} ha`
    if (p.capa === 'cat-relleno') {
      const nombre = p.tipo === 'rustica' ? `Pol. ${Number(p.refcat.slice(6, 9))} · Parc. ${Number(p.refcat.slice(9, 14))}` : 'Parcela urbana'
      const est = p.estado === 'urbano' ? 'Suelo urbano' : p.estado === 'declarado' ? `Declarado en SIGPAC: ${p.cultivos}` : 'Sin cultivo declarado en el SIGPAC'
      const ya = explotacion.some((c) => c.refcat === p.refcat)
      return `<b>${nombre}</b><br><span>${est}</span><br><em>${ya ? 'Clic para quitarla' : 'Clic para añadirla'}</em>`
    }
    return null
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
        progreso={progreso} vista3d={vista3d} margen={modoAgro ? margenAgro : margenVisor}
        personas={personasMapa} personaSel={selPersona} onPersona={elegirPersona} camara={camara}
        onZoom={(z) => setCerca(z >= 16.9)}
        recintos={modo === 'vigor' && !analisis && !modoAgro ? recintos : []} onMover={alMover}
        explotacionActiva={modo === 'potencial'} catastro={modo === 'potencial' && !modoAgro ? catastro : []}
        explotacion={modo === 'potencial' ? explotacion : []} potencial={modo === 'potencial' ? potencial : null}
        colorPot={ver} cultivos={cultivos} rango={rango} enfocar={enfocar} onElegir={elegir} infoMapa={infoMapa}
        onClick={async (lon, lat) => {
          if (cargando || modoAgro) return
          if (modo === 'vigor') abrir(await parcelaPorPunto(lon, lat))
          else elegir(null, lon, lat)
        }} />

      <header className="barra">
        <button className="barra__logo" onClick={onInicio} aria-label="Volver a la portada"><Logo size={22} /></button>
        <Buscador inicial={REF_DEMO} onBuscar={async (ref) => modo === 'potencial'
          ? anadirSigpac(ref) : abrir(await parcelaPorReferencia(ref))} />
        <BotonAgrofriends activo={modoAgro} onClick={alternarAgro} />
        {(MODO_DEMO || conexion === 'fallo') && (
          <span className={`pastilla ${conexion === 'fallo' ? 'pastilla--error' : ''}`}>
            {MODO_DEMO ? 'Demostración · datos simulados a 20/06/2026' : 'Sin conexión con el servidor'}
          </span>
        )}
        <div className="barra__cuenta"><BotonCuenta onAgrofriends={() => { location.hash = 'agrofriends' }} /></div>
      </header>

      {modoAgro && (
        <BuscarAgro personas={cercanos} sel={selPersona} onSel={elegirPersona} onCerrar={cerrarAgro}
          onCambio={cargarCercanos} municipio={perfil?.municipio} />
      )}

      {modo === 'potencial' && !modoAgro && (
        <>
          <MisParcelas lista={explotacion} pendiente={!!calculo && calculo.clave !== claveActual} calculando={cargando}
            hayResultado={!!calculo} onQuitar={(c) => cambiarParcela(c)} onVaciar={() => { setExplotacion([]); setCalculo(null) }}
            onEnfocar={irA} onCalcular={() => calcular()}
            onReferencia={async (r) => { const c = await catastroReferencia(r); if (c) cambiarParcela(c, true); return !!c }} />
          {calculo && progreso >= 1.05 && (
            <PanelResultado pot={potencial} potCompleto={potencialCompleto} parcelas={calculo.parcelas} cultivos={cultivos}
              parcelaActiva={parcelaActiva} onActivar={(ref) => { if (calculo.parcelas.length > 1) setParcelaActiva(ref); irA(ref) }}
              onVerTodas={() => setParcelaActiva(null)}
              ver={ver} setVer={setVer} rango={rango} onCerrar={() => { setCalculo(null); setParcelaActiva(null) }} />
          )}
          {cargandoCat && <div className="cargando-cat panel" role="status"><span className="girando" />Cargando parcelas del Catastro…</div>}
          {!explotacion.length && (
            <div className="pista panel">
              <Simbolo size={26} />
              <span>{zoom < 14.3 ? 'Acerca el mapa a tus parcelas (cualquier punto de España)'
                : <>Toca tus parcelas para añadirlas · <i className="ley-urbano" /> suelo urbano · <i className="ley-sin" /> sin cultivo en SIGPAC</>}</span>
            </div>
          )}
        </>
      )}

      {modo === 'vigor' && <>
      {!modoAgro && <aside className={`mis panel ${misParcelas ? '' : 'mis--cerrado'}`}>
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
      </aside>}

      {analisis && !modoAgro && (
        <SelectorCapas colorVar={colorVar} alturaVar={alturaVar} vista3d={vista3d}
          setColor={setColor} setAltura={setAltura} setVista3d={setVista3d} />
      )}

      {analisis && !modoAgro && progreso >= 1.35 && <FichaParcela a={analisis} accion={accionGuardar} onCerrar={() => { setAnalisis(null); setParcela(null); setNombreNueva(null) }} />}

      {!analisis && !cargando && !modoAgro && (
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
