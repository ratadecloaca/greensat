import { useEffect, useRef, useState, type ReactNode } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Logo, Simbolo } from './Logo'
import { Avatar, BotonCuenta, Contador, SelectorCultivos, SelectorMunicipio } from './Cuenta'
import AnadirParcela from './AnadirParcela'
import { abrirEnVisor, useSesion } from '../lib/sesion'
import { estiloBase } from '../lib/mapa'
import { numero } from '../lib/colors'
import {
  RADIO_ZONA_KM, borrarMisFotos, hace, iniciales, nombreCompleto, sb, subirFoto, textoError,
  type Cercano, type Mensaje, type ParcelaGuardada, type Perfil, type Privado, type Publicacion, type Seguimiento, type Visibilidad,
} from '../lib/supabase'

type Vista = 'siguiendo' | 'zona' | 'agricultores' | 'mensajes' | 'solicitudes' | 'perfil' | 'ver' | 'chat'
const leerRuta = (): [Vista, string | undefined] => {
  const [, v, id] = location.hash.replace('#', '').split('/')
  return [((v as Vista) || 'siguiendo'), id]
}
export const ir = (v: Vista, id?: string) => { location.hash = `agrofriends/${v}${id ? '/' + id : ''}` }

const VISIBILIDAD: Record<Visibilidad, string> = { publica: 'Pública', seguidores: 'Solo seguidores', privada: 'Solo yo' }

// Caché sencilla de perfiles para pintar autores
const perfilesCache = new Map<string, Perfil>()
async function cargarPerfiles(ids: string[]) {
  const faltan = [...new Set(ids)].filter((i) => !perfilesCache.has(i))
  if (faltan.length) {
    const { data } = await sb.from('perfiles').select('*').in('id', faltan)
    ;(data as Perfil[] | null)?.forEach((p) => perfilesCache.set(p.id, p))
  }
}

// ====================================================================== página
export default function Agrofriends({ onMapa }: { onMapa: () => void }) {
  const { session, perfil, contadores, abrirAcceso, cargando } = useSesion()
  const [[vista, id], setRuta] = useState(leerRuta)
  useEffect(() => {
    const f = () => setRuta(leerRuta())
    window.addEventListener('hashchange', f)
    return () => window.removeEventListener('hashchange', f)
  }, [])

  const menu: [Vista, string, number][] = [
    ['siguiendo', 'Siguiendo', 0], ['zona', 'Mi zona', 0], ['agricultores', 'Agricultores cerca', 0],
    ['mensajes', 'Mensajes', contadores.mensajes], ['solicitudes', 'Solicitudes', contadores.solicitudes], ['perfil', 'Mi perfil', 0],
  ]

  return (
    <div className="agro-pagina">
      <header className="agro-cab">
        <button className="agro-cab__logo" onClick={() => { location.hash = '' }} aria-label="Portada"><Logo size={22} /></button>
        <span className="agro-cab__titulo">Agrofriends</span>
        <button className="boton boton--suave" onClick={onMapa}>Volver al mapa</button>
        <BotonCuenta onAgrofriends={() => ir('siguiendo')} />
      </header>

      {cargando ? <div className="agro-vacio"><span className="girando" /></div> : !session ? (
        <div className="agro-bienvenida">
          <Simbolo size={64} />
          <h1>Agricultores como tú, cerca de ti</h1>
          <p>Mira qué cultivan los agricultores de tu zona, cómo van sus campos y sus cosechas. Síguelos y escríbeles.
            Tú decides qué compartes: en el mapa apareces en el centro de tu municipio, nunca en tus parcelas.</p>
          <div className="acciones">
            <button className="boton boton--primario boton--grande" onClick={() => abrirAcceso('registro')}>Crear mi cuenta</button>
            <button className="boton boton--suave boton--grande" onClick={() => abrirAcceso('entrar')}>Ya tengo cuenta</button>
          </div>
        </div>
      ) : (
        <div className="agro-cuerpo">
          <nav className="agro-menu" aria-label="Secciones">
            {menu.map(([v, t, n]) => (
              <button key={v} className={vista === v ? 'on' : ''} onClick={() => ir(v)} aria-current={vista === v}>
                <span>{t}</span><Contador n={n} />
              </button>
            ))}
          </nav>
          <main className="agro-centro">
            {!perfil && vista !== 'perfil' ? <AvisoPerfil /> : (
              <>
                {vista === 'siguiendo' && <Muro tipo="siguiendo" />}
                {vista === 'zona' && <Muro tipo="zona" />}
                {vista === 'agricultores' && <Agricultores />}
                {vista === 'mensajes' && <Conversaciones />}
                {vista === 'chat' && id && <Chat otro={id} />}
                {vista === 'solicitudes' && <Solicitudes />}
                {vista === 'perfil' && <MiPerfil />}
                {vista === 'ver' && id && <PerfilAjeno id={id} />}
              </>
            )}
          </main>
          {perfil && (vista === 'siguiendo' || vista === 'zona') && (
            <aside className="agro-lateral">
              <h3>Cerca de ti</h3>
              <MapaCercanos alto={300} />
              <button className="enlace" onClick={() => ir('agricultores')}>Ver todos los agricultores →</button>
            </aside>
          )}
        </div>
      )}
    </div>
  )
}

function AvisoPerfil() {
  return (
    <div className="tarjeta-agro">
      <h2>Completa tu perfil</h2>
      <p>Antes de usar Agrofriends necesitamos tu nombre y tu municipio.</p>
      <button className="boton boton--primario" onClick={() => ir('perfil')}>Completar perfil</button>
    </div>
  )
}

// ====================================================================== muro
function Muro({ tipo }: { tipo: 'siguiendo' | 'zona' }) {
  const { session } = useSesion()
  const yo = session!.user.id
  const [pubs, setPubs] = useState<Publicacion[] | null>(null)
  const [parcelas, setParcelas] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  const cargar = async () => {
    setError('')
    try {
      let lista: Publicacion[]
      if (tipo === 'zona') {
        const { data, error } = await sb.rpc('publicaciones_zona', { km: RADIO_ZONA_KM, limite: 60 })
        if (error) throw error
        lista = data as Publicacion[]
      } else {
        const seg = await sb.from('seguimientos').select('seguido').eq('seguidor', yo).eq('estado', 'aceptado')
        const autores = [yo, ...((seg.data ?? []).map((s) => s.seguido))]
        const { data, error } = await sb.from('publicaciones').select('*').in('autor', autores).order('creado', { ascending: false }).limit(60)
        if (error) throw error
        lista = data as Publicacion[]
      }
      await cargarPerfiles(lista.map((p) => p.autor))
      const ids = lista.map((p) => p.parcela).filter(Boolean) as string[]
      if (ids.length) {
        const { data } = await sb.from('parcelas').select('id,nombre').in('id', ids)
        setParcelas(Object.fromEntries((data ?? []).map((p) => [p.id, p.nombre])))
      }
      setPubs(lista)
    } catch (e) { setError(textoError(e)); setPubs([]) }
  }
  useEffect(() => { setPubs(null); cargar() }, [tipo])

  return (
    <section className="muro">
      <h2>{tipo === 'siguiendo' ? 'Siguiendo' : `Mi zona · ${RADIO_ZONA_KM} km`}</h2>
      {tipo === 'siguiendo' ? <Publicar onPublicado={cargar} />
        : <p className="sutil">Publicaciones públicas de agricultores a menos de {RADIO_ZONA_KM} km de tu municipio.</p>}
      {error && <p className="error">{error}</p>}
      {pubs === null ? <div className="agro-vacio"><span className="girando" /></div>
        : pubs.length === 0 ? (
          <div className="tarjeta-agro vacia">
            <p>{tipo === 'siguiendo' ? 'Aún no hay publicaciones. Sigue a agricultores de tu zona para ver aquí sus novedades.'
              : 'Todavía no hay publicaciones públicas cerca de ti.'}</p>
            <button className="boton boton--suave" onClick={() => ir('agricultores')}>Buscar agricultores</button>
          </div>
        ) : pubs.map((p) => (
          <TarjetaPublicacion key={p.id} p={p} parcela={p.parcela ? parcelas[p.parcela] : undefined} propia={p.autor === yo}
            onBorrar={async () => { await sb.from('publicaciones').delete().eq('id', p.id); cargar() }} />
        ))}
    </section>
  )
}

function TarjetaPublicacion({ p, parcela, propia, onBorrar }: { p: Publicacion; parcela?: string; propia: boolean; onBorrar: () => void }) {
  const autor = perfilesCache.get(p.autor)
  return (
    <article className={`pub pub--${p.tipo}`}>
      <header>
        <button className="pub__autor" onClick={() => ir(propia ? 'perfil' : 'ver', propia ? undefined : p.autor)}>
          <Avatar perfil={autor} size={42} />
          <span><b>{nombreCompleto(autor)}{autor?.es_ejemplo && <em className="ejemplo">ejemplo</em>}</b>
            <small>{autor?.municipio} · {hace(p.creado)} · {VISIBILIDAD[p.visibilidad]}</small></span>
        </button>
        {propia && <button className="enlace pub__borrar" onClick={() => { if (confirm('¿Borrar esta publicación?')) onBorrar() }}>Borrar</button>}
      </header>
      {p.tipo === 'auto' && <span className="pub__marca"><Simbolo size={16} /> Novedad automática de GreenSat</span>}
      {p.texto && p.tipo !== 'cosecha' && <p className="pub__texto">{p.texto}</p>}
      {p.foto_url && <img className="pub__foto" src={p.foto_url} alt="" loading="lazy" />}
      {p.tipo === 'cosecha' && (
        <div className="pub__cosecha">
          <span className="etiqueta">Cosecha {p.campana}{parcela ? ` · ${parcela}` : ''}</span>
          <div>
            {p.kg != null && <span><b>{numero(p.kg, 0)}</b> kg</span>}
            {p.kg_ha != null && <span><b>{numero(p.kg_ha, 0)}</b> kg/ha</span>}
          </div>
        </div>
      )}
    </article>
  )
}

function Publicar({ onPublicado }: { onPublicado: () => void }) {
  const { session } = useSesion()
  const yo = session!.user.id
  const [tipo, setTipo] = useState<'texto' | 'foto' | 'cosecha'>('texto')
  const [texto, setTexto] = useState('')
  const [foto, setFoto] = useState<File | null>(null)
  const [vis, setVis] = useState<Visibilidad>('seguidores')
  const [misParcelas, setMisParcelas] = useState<ParcelaGuardada[]>([])
  const [parcela, setParcela] = useState('')
  const [campana, setCampana] = useState(new Date().getFullYear())
  const [kg, setKg] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { sb.from('parcelas').select('*').eq('usuario', yo).then(({ data }) => setMisParcelas((data ?? []) as ParcelaGuardada[])) }, [])
  useEffect(() => { if (tipo === 'cosecha') setVis('privada') }, [tipo])
  const sup = misParcelas.find((p) => p.id === parcela)?.superficie_m2
  const kgHa = kg && sup ? Math.round(Number(kg) / (sup / 10000)) : null

  return (
    <form className="publicar tarjeta-agro" onSubmit={async (e) => {
      e.preventDefault(); setError(''); setEnviando(true)
      try {
        const fila: Partial<Publicacion> = { autor: yo, tipo, visibilidad: vis, texto: texto.trim() || null }
        if (tipo === 'foto') {
          if (!foto) throw new Error('Elige una foto.')
          fila.foto_url = await subirFoto(yo, foto, 'publicacion')
        }
        if (tipo === 'cosecha') {
          if (!kg) throw new Error('Indica los kilos cosechados.')
          Object.assign(fila, { parcela: parcela || null, campana, kg: Number(kg), kg_ha: kgHa, texto: 'Cosecha registrada' })
        }
        if (tipo === 'texto' && !fila.texto) throw new Error('Escribe algo para publicar.')
        const { error } = await sb.from('publicaciones').insert(fila)
        if (error) throw error
        setTexto(''); setFoto(null); setKg(''); onPublicado()
      } catch (x) { setError(textoError(x)) } finally { setEnviando(false) }
    }}>
      <div className="pestanas pestanas--peq">
        {(['texto', 'foto', 'cosecha'] as const).map((t) => (
          <button type="button" key={t} className={tipo === t ? 'on' : ''} onClick={() => setTipo(t)}>
            {t === 'texto' ? 'Texto' : t === 'foto' ? 'Foto' : 'Cosecha'}
          </button>
        ))}
      </div>
      {tipo !== 'cosecha' && (
        <textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={2000} rows={3}
          placeholder={tipo === 'foto' ? 'Añade un comentario (opcional)' : '¿Qué tal va el campo?'} />
      )}
      {tipo === 'foto' && <input type="file" accept="image/*" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} />}
      {tipo === 'cosecha' && (
        <div className="fila3">
          <label>Parcela
            <select value={parcela} onChange={(e) => setParcela(e.target.value)}>
              <option value="">Sin parcela</option>
              {misParcelas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
            </select>
          </label>
          <label>Campaña<input type="number" min={2000} max={2100} value={campana} onChange={(e) => setCampana(Number(e.target.value))} /></label>
          <label>Kilos<input type="number" min={0} step="any" value={kg} onChange={(e) => setKg(e.target.value)} required /></label>
          {kgHa != null && <p className="sutil">≈ {numero(kgHa, 0)} kg/ha</p>}
        </div>
      )}
      <div className="publicar__pie">
        <label className="publicar__vis">Quién lo ve
          <select value={vis} onChange={(e) => setVis(e.target.value as Visibilidad)}>
            {Object.entries(VISIBILIDAD).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <button className="boton boton--primario" disabled={enviando}>{enviando ? 'Publicando…' : 'Publicar'}</button>
      </div>
      {error && <p className="error">{error}</p>}
    </form>
  )
}

// ====================================================================== agricultores cercanos
function useCercanos() {
  const [lista, setLista] = useState<Cercano[] | null>(null)
  const cargar = async () => {
    const { data } = await sb.rpc('agricultores_cercanos', { km: RADIO_ZONA_KM })
    const l = (data ?? []) as Cercano[]
    l.forEach((p) => perfilesCache.set(p.id, p))
    setLista(l)
  }
  useEffect(() => { cargar() }, [])
  return { lista, cargar }
}

function MapaCercanos({ alto, lista: dada }: { alto: number; lista?: Cercano[] | null }) {
  const { perfil } = useSesion()
  const propia = useCercanos()
  const lista = dada ?? propia.lista
  const caja = useRef<HTMLDivElement>(null)
  const mapa = useRef<maplibregl.Map | null>(null)
  useEffect(() => {
    if (!perfil) return
    const m = new maplibregl.Map({
      container: caja.current!, style: estiloBase(), center: [perfil.lon, perfil.lat], zoom: 7.6,
      attributionControl: { compact: true }, cooperativeGestures: true,
    })
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    m.on('load', () => m.getContainer().querySelector('.maplibregl-compact-show')?.classList.remove('maplibregl-compact-show'))
    mapa.current = m
    return () => m.remove()
  }, [perfil?.id])
  useEffect(() => {
    const m = mapa.current
    if (!m || !lista || !perfil) return
    // agrupar por municipio (varios agricultores en el mismo punto)
    const grupos = new Map<string, Cercano[]>()
    lista.forEach((p) => { const k = `${p.lon},${p.lat}`; grupos.set(k, [...(grupos.get(k) ?? []), p]) })
    const marcas = [...grupos.values()].map((g) => {
      const el = document.createElement('button')
      el.className = 'marcador marcador--agro'
      el.textContent = g.length > 1 ? String(g.length) : iniciales(g[0])
      el.title = g.map((p) => `${nombreCompleto(p)} · ${p.municipio}`).join('\n')
      el.onclick = () => ir('ver', g[0].id)
      return new maplibregl.Marker({ element: el }).setLngLat([g[0].lon, g[0].lat]).addTo(m)
    })
    const yo = document.createElement('div')
    yo.className = 'marcador marcador--yo'
    yo.textContent = 'Tú'
    marcas.push(new maplibregl.Marker({ element: yo }).setLngLat([perfil.lon, perfil.lat]).addTo(m))
    return () => marcas.forEach((x) => x.remove())
  }, [lista, perfil?.id])
  return <div ref={caja} className="mapa-agro" style={{ height: alto }} />
}

export function BotonSeguir({ id, yoSigo, onCambio }: { id: string; yoSigo: string | null; onCambio: () => void }) {
  const { session } = useSesion()
  const yo = session!.user.id
  const [ocupado, setOcupado] = useState(false)
  const hacer = async (f: () => PromiseLike<unknown>) => { setOcupado(true); await f(); setOcupado(false); onCambio() }
  if (yoSigo === 'aceptado') {
    return <button className="boton boton--contorno" disabled={ocupado}
      onClick={() => { if (confirm('¿Dejar de seguir?')) hacer(() => sb.from('seguimientos').delete().eq('seguidor', yo).eq('seguido', id)) }}>Siguiendo</button>
  }
  if (yoSigo === 'pendiente') {
    return <button className="boton boton--contorno" disabled={ocupado}
      onClick={() => hacer(() => sb.from('seguimientos').delete().eq('seguidor', yo).eq('seguido', id))}>Solicitud enviada · cancelar</button>
  }
  return <button className="boton boton--primario boton--peq" disabled={ocupado}
    onClick={() => hacer(() => sb.from('seguimientos').insert({ seguidor: yo, seguido: id }))}>Seguir</button>
}

function Agricultores() {
  const { lista, cargar } = useCercanos()
  return (
    <section>
      <h2>Agricultores a menos de {RADIO_ZONA_KM} km</h2>
      <MapaCercanos alto={340} lista={lista} />
      {lista === null ? <div className="agro-vacio"><span className="girando" /></div>
        : lista.length === 0 ? <p className="sutil">Aún no hay más agricultores registrados cerca de tu municipio.</p> : (
          <ul className="lista-agro">
            {lista.map((p) => (
              <li key={p.id}>
                <button className="pub__autor" onClick={() => ir('ver', p.id)}>
                  <Avatar perfil={p} size={44} />
                  <span><b>{nombreCompleto(p)}{p.es_ejemplo && <em className="ejemplo">ejemplo</em>}</b>
                    <small>{p.municipio} · {numero(p.distancia_km, 0)} km</small></span>
                </button>
                <BotonSeguir id={p.id} yoSigo={p.yo_sigo} onCambio={cargar} />
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}

// ====================================================================== perfil de otro agricultor
function PerfilAjeno({ id }: { id: string }) {
  const { session } = useSesion()
  const yo = session!.user.id
  const [p, setP] = useState<Perfil | null>(null)
  const [priv, setPriv] = useState<Privado | null>(null)
  const [parcelas, setParcelas] = useState<ParcelaGuardada[]>([])
  const [pubs, setPubs] = useState<Publicacion[]>([])
  const [rel, setRel] = useState<{ yo: string | null; el: string | null }>({ yo: null, el: null })
  const cargar = async () => {
    const [a, b, c, d, s] = await Promise.all([
      sb.from('perfiles').select('*').eq('id', id).maybeSingle(),
      sb.from('perfiles_privado').select('*').eq('id', id).maybeSingle(),
      sb.from('parcelas').select('*').eq('usuario', id),
      sb.from('publicaciones').select('*').eq('autor', id).order('creado', { ascending: false }).limit(30),
      sb.from('seguimientos').select('*').or(`and(seguidor.eq.${yo},seguido.eq.${id}),and(seguidor.eq.${id},seguido.eq.${yo})`),
    ])
    setP(a.data as Perfil); setPriv(b.data as Privado | null)
    setParcelas((c.data ?? []) as ParcelaGuardada[]); setPubs((d.data ?? []) as Publicacion[])
    const segs = (s.data ?? []) as Seguimiento[]
    setRel({ yo: segs.find((x) => x.seguidor === yo)?.estado ?? null, el: segs.find((x) => x.seguidor === id)?.estado ?? null })
    if (a.data) perfilesCache.set(id, a.data as Perfil)
  }
  useEffect(() => { cargar() }, [id])
  if (!p) return <div className="agro-vacio"><span className="girando" /></div>
  const siguiendo = rel.yo === 'aceptado'
  const amigos = siguiendo && rel.el === 'aceptado'
  const nombresParcelas = Object.fromEntries(parcelas.map((x) => [x.id, x.nombre]))
  return (
    <section className="perfil-ajeno">
      <div className="tarjeta-agro perfil-cab">
        <Avatar perfil={p} size={84} />
        <div>
          <h2>{nombreCompleto(p)}{p.es_ejemplo && <em className="ejemplo">ejemplo</em>}</h2>
          <p className="sutil">{p.municipio}</p>
          {siguiendo && priv?.mostrar_cultivos && priv.cultivos.length > 0 && (
            <div className="chips">{priv.cultivos.map((c) => <span key={c} className="chip">{c}</span>)}</div>
          )}
        </div>
        <div className="perfil-cab__acciones">
          <BotonSeguir id={id} yoSigo={rel.yo} onCambio={cargar} />
          {amigos && <button className="boton boton--suave boton--peq" onClick={() => ir('chat', id)}>Mensaje</button>}
        </div>
      </div>
      {!siguiendo ? (
        <p className="tarjeta-agro vacia">Sigue a {p.nombre} para ver sus cultivos, parcelas y cosechas.
          {rel.yo === 'pendiente' && ' Tu solicitud está pendiente de que la acepte.'}</p>
      ) : (
        <>
          {priv?.mostrar_parcelas && parcelas.length > 0 && (
            <div className="tarjeta-agro">
              <h3>Parcelas</h3>
              <ListaParcelas parcelas={parcelas} />
            </div>
          )}
          {siguiendo && !amigos && <p className="sutil">Podréis escribiros cuando {p.nombre} también te siga.</p>}
        </>
      )}
      <h3>Publicaciones</h3>
      {pubs.length === 0 ? <p className="sutil">No hay publicaciones visibles.</p>
        : pubs.map((x) => <TarjetaPublicacion key={x.id} p={x} parcela={x.parcela ? nombresParcelas[x.parcela] : undefined} propia={false} onBorrar={() => {}} />)}
    </section>
  )
}

function ListaParcelas({ parcelas, editable, onCambio }: { parcelas: ParcelaGuardada[]; editable?: boolean; onCambio?: () => void }) {
  const [editando, setEditando] = useState<string | null>(null)
  const [nombre, setNombre] = useState('')
  return (
    <ul className="parcelas-lista">
      {parcelas.map((x) => (
        <li key={x.id}>
          <span className="mis__punto" style={{ background: 'var(--esmeralda)' }} />
          {editando === x.id ? (
            <form className="renombrar" onSubmit={async (e) => {
              e.preventDefault()
              await sb.from('parcelas').update({ nombre: nombre.trim() || x.nombre }).eq('id', x.id)
              setEditando(null); onCambio?.()
            }}>
              <input value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus maxLength={80} />
              <button className="boton boton--primario boton--peq">Guardar</button>
            </form>
          ) : (
            <span className="parcelas-lista__txt">
              <b>{x.nombre}</b>
              <small>Ref. {x.ref_texto.split(':').filter((_, i) => i !== 2 && i !== 3).join('-')}
                {x.superficie_m2 ? ` · ${numero(x.superficie_m2 / 10000, 2)} ha` : ''}</small>
            </span>
          )}
          {x.ultimo_ndvi != null && editando !== x.id && <em title="Último NDVI analizado">{numero(x.ultimo_ndvi)}</em>}
          <span className="parcelas-lista__acc">
            <button className="enlace" onClick={() => abrirEnVisor(x.referencia)}>Ver en el mapa</button>
            {editable && editando !== x.id && <button className="enlace" onClick={() => { setEditando(x.id); setNombre(x.nombre) }}>Renombrar</button>}
            {editable && <button className="enlace enlace--peligro" onClick={async () => {
              if (!confirm(`¿Eliminar «${x.nombre}» de tus parcelas?`)) return
              await sb.from('parcelas').delete().eq('id', x.id); onCambio?.()
            }}>Eliminar</button>}
          </span>
        </li>
      ))}
    </ul>
  )
}

// ====================================================================== solicitudes
function Solicitudes() {
  const { session, recargarContadores } = useSesion()
  const yo = session!.user.id
  const [entrantes, setEntrantes] = useState<Seguimiento[] | null>(null)
  const [salientes, setSalientes] = useState<Seguimiento[]>([])
  const cargar = async () => {
    const { data } = await sb.from('seguimientos').select('*').eq('estado', 'pendiente').or(`seguido.eq.${yo},seguidor.eq.${yo}`)
    const l = (data ?? []) as Seguimiento[]
    await cargarPerfiles(l.map((s) => (s.seguido === yo ? s.seguidor : s.seguido)))
    setEntrantes(l.filter((s) => s.seguido === yo)); setSalientes(l.filter((s) => s.seguidor === yo))
    recargarContadores()
  }
  useEffect(() => { cargar() }, [])
  const Fila = ({ s, otro, children }: { s: Seguimiento; otro: string; children: ReactNode }) => {
    const p = perfilesCache.get(otro)
    return (
      <li>
        <button className="pub__autor" onClick={() => ir('ver', otro)}>
          <Avatar perfil={p} size={44} />
          <span><b>{nombreCompleto(p)}</b><small>{p?.municipio} · {hace(s.creado)}</small></span>
        </button>
        <span className="acciones-fila">{children}</span>
      </li>
    )
  }
  return (
    <section>
      <h2>Solicitudes para seguirte</h2>
      {entrantes === null ? <div className="agro-vacio"><span className="girando" /></div>
        : entrantes.length === 0 ? <p className="sutil">No tienes solicitudes pendientes.</p> : (
          <ul className="lista-agro">
            {entrantes.map((s) => (
              <Fila key={s.seguidor} s={s} otro={s.seguidor}>
                <button className="boton boton--primario boton--peq" onClick={async () => {
                  await sb.from('seguimientos').update({ estado: 'aceptado' }).eq('seguidor', s.seguidor).eq('seguido', yo); cargar()
                }}>Aceptar</button>
                <button className="boton boton--suave boton--peq" onClick={async () => {
                  await sb.from('seguimientos').delete().eq('seguidor', s.seguidor).eq('seguido', yo); cargar()
                }}>Rechazar</button>
              </Fila>
            ))}
          </ul>
        )}
      {salientes.length > 0 && (
        <>
          <h3>Enviadas por ti</h3>
          <ul className="lista-agro">
            {salientes.map((s) => (
              <Fila key={s.seguido} s={s} otro={s.seguido}>
                <button className="boton boton--suave boton--peq" onClick={async () => {
                  await sb.from('seguimientos').delete().eq('seguidor', yo).eq('seguido', s.seguido); cargar()
                }}>Cancelar</button>
              </Fila>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

// ====================================================================== mensajes
function Conversaciones() {
  const { session } = useSesion()
  const yo = session!.user.id
  const [amigos, setAmigos] = useState<string[] | null>(null)
  const [noLeidos, setNoLeidos] = useState<Record<string, number>>({})
  useEffect(() => {
    (async () => {
      const { data } = await sb.from('seguimientos').select('*').eq('estado', 'aceptado').or(`seguido.eq.${yo},seguidor.eq.${yo}`)
      const l = (data ?? []) as Seguimiento[]
      const sigo = new Set(l.filter((s) => s.seguidor === yo).map((s) => s.seguido))
      const ids = l.filter((s) => s.seguido === yo && sigo.has(s.seguidor)).map((s) => s.seguidor)
      await cargarPerfiles(ids)
      const m = await sb.from('mensajes').select('de').eq('para', yo).eq('leido', false)
      const cuenta: Record<string, number> = {}
      ;(m.data ?? []).forEach((x) => { cuenta[x.de] = (cuenta[x.de] ?? 0) + 1 })
      setNoLeidos(cuenta)
      setAmigos(ids.sort((a, b) => (cuenta[b] ?? 0) - (cuenta[a] ?? 0)))
    })()
  }, [])
  return (
    <section>
      <h2>Mensajes</h2>
      <p className="sutil">Puedes escribir a los agricultores con los que os seguís mutuamente.</p>
      {amigos === null ? <div className="agro-vacio"><span className="girando" /></div>
        : amigos.length === 0 ? <p className="tarjeta-agro vacia">Todavía no tienes contactos. Cuando tú y otro agricultor os sigáis, podréis escribiros.</p> : (
          <ul className="lista-agro">
            {amigos.map((id) => {
              const p = perfilesCache.get(id)
              return (
                <li key={id}>
                  <button className="pub__autor" onClick={() => ir('chat', id)}>
                    <Avatar perfil={p} size={44} />
                    <span><b>{nombreCompleto(p)}</b><small>{p?.municipio}</small></span>
                  </button>
                  <Contador n={noLeidos[id] ?? 0} />
                </li>
              )
            })}
          </ul>
        )}
    </section>
  )
}

function Chat({ otro }: { otro: string }) {
  const { session, recargarContadores } = useSesion()
  const yo = session!.user.id
  const [msgs, setMsgs] = useState<Mensaje[]>([])
  const [texto, setTexto] = useState('')
  const [error, setError] = useState('')
  const fin = useRef<HTMLDivElement>(null)
  const p = perfilesCache.get(otro)
  const [, refrescar] = useState(0)

  useEffect(() => {
    cargarPerfiles([otro]).then(() => refrescar((x) => x + 1))
    sb.from('mensajes').select('*').or(`and(de.eq.${yo},para.eq.${otro}),and(de.eq.${otro},para.eq.${yo})`)
      .order('creado').limit(300).then(({ data }) => setMsgs((data ?? []) as Mensaje[]))
    const leer = () => sb.from('mensajes').update({ leido: true }).eq('para', yo).eq('de', otro).eq('leido', false).then(recargarContadores)
    leer()
    const canal = sb.channel(`chat-${yo}-${otro}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensajes', filter: `para=eq.${yo}` }, (e) => {
        const m = e.new as Mensaje
        if (m.de === otro) { setMsgs((l) => [...l, m]); leer() }
      }).subscribe()
    return () => { sb.removeChannel(canal) }
  }, [otro])
  useEffect(() => { fin.current?.scrollIntoView({ block: 'end' }) }, [msgs.length])

  return (
    <section className="chat">
      <header className="chat__cab">
        <button className="enlace" onClick={() => ir('mensajes')}>← Mensajes</button>
        <button className="pub__autor" onClick={() => ir('ver', otro)}><Avatar perfil={p} size={36} /><b>{nombreCompleto(p)}</b></button>
      </header>
      <div className="chat__lista">
        {msgs.length === 0 && <p className="sutil">Escribe el primer mensaje.</p>}
        {msgs.map((m) => (
          <div key={m.id} className={`burbuja ${m.de === yo ? 'burbuja--mia' : ''}`}>
            <p>{m.texto}</p><small>{hace(m.creado)}</small>
          </div>
        ))}
        <div ref={fin} />
      </div>
      <form className="chat__form" onSubmit={async (e) => {
        e.preventDefault()
        const t = texto.trim()
        if (!t) return
        setError('')
        const { data, error } = await sb.from('mensajes').insert({ de: yo, para: otro, texto: t }).select().single()
        if (error) { setError(textoError(error)); return }
        setMsgs((l) => [...l, data as Mensaje]); setTexto('')
      }}>
        <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe un mensaje" maxLength={2000} />
        <button className="boton boton--primario">Enviar</button>
      </form>
      {error && <p className="error">{error}</p>}
      {p?.es_ejemplo && <p className="sutil">Es un agricultor de ejemplo: no responderá.</p>}
    </section>
  )
}

// ====================================================================== mi perfil
function MiPerfil() {
  const { session, perfil, privado, recargarPerfil, salir } = useSesion()
  const yo = session!.user.id
  const [nombre, setNombre] = useState(perfil?.nombre ?? '')
  const [apellidos, setApellidos] = useState(perfil?.apellidos ?? '')
  const [municipio, setMunicipio] = useState(perfil ? { nombre: perfil.municipio, provincia: '', lon: perfil.lon, lat: perfil.lat } : null)
  const [cultivos, setCultivos] = useState<string[]>(privado?.cultivos ?? [])
  const [ajustes, setAjustes] = useState({
    mostrar_cultivos: privado?.mostrar_cultivos ?? true, mostrar_parcelas: privado?.mostrar_parcelas ?? true,
    mostrar_cosechas: privado?.mostrar_cosechas ?? true, novedades_auto: privado?.novedades_auto ?? true,
  })
  const [parcelas, setParcelas] = useState<ParcelaGuardada[]>([])
  const [estado, setEstado] = useState('')
  const [borrar, setBorrar] = useState('')
  const cargarParcelas = () => sb.from('parcelas').select('*').eq('usuario', yo).order('creado').then(({ data }) => setParcelas((data ?? []) as ParcelaGuardada[]))
  useEffect(() => { cargarParcelas() }, [])
  useEffect(() => {
    if (!perfil) return
    setNombre(perfil.nombre); setApellidos(perfil.apellidos)
    setMunicipio({ nombre: perfil.municipio, provincia: '', lon: perfil.lon, lat: perfil.lat })
  }, [perfil?.id])
  useEffect(() => { if (privado) { setCultivos(privado.cultivos); setAjustes({ ...privado }) } }, [privado?.id])

  const guardar = async () => {
    setEstado('Guardando…')
    try {
      if (!municipio) throw new Error('Elige tu municipio de la lista.')
      const fila = { id: yo, nombre: nombre.trim(), apellidos: apellidos.trim(), municipio: municipio.nombre, lon: municipio.lon, lat: municipio.lat }
      const a = await sb.from('perfiles').upsert(fila)
      if (a.error) throw a.error
      const b = await sb.from('perfiles_privado').upsert({ id: yo, cultivos, ...ajustes })
      if (b.error) throw b.error
      await recargarPerfil()
      setEstado('Cambios guardados.')
    } catch (e) { setEstado(textoError(e)) }
  }
  const interruptores: [keyof typeof ajustes, string, string][] = [
    ['mostrar_cultivos', 'Mostrar mis cultivos', 'Tus seguidores verán qué cultivas.'],
    ['mostrar_parcelas', 'Mostrar mis parcelas y su NDVI', 'Tus seguidores verán tus parcelas guardadas y su último análisis.'],
    ['mostrar_cosechas', 'Mostrar mis cosechas', 'Además de la visibilidad que elijas en cada registro de cosecha.'],
    ['novedades_auto', 'Novedades automáticas', 'GreenSat publicará para tus seguidores cuando una parcela esté en un gran momento.'],
  ]
  return (
    <section className="mi-perfil">
      <h2>Mi perfil</h2>
      <form className="tarjeta-agro campos" onSubmit={(e) => { e.preventDefault(); guardar() }}>
        <div className="perfil-foto">
          <Avatar perfil={perfil ?? { nombre: nombre || '?', apellidos, foto_url: null }} size={84} />
          <label className="boton boton--suave boton--peq">Cambiar foto
            <input type="file" accept="image/*" hidden onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f || !perfil) { if (!perfil) setEstado('Guarda primero tu perfil.'); return }
              setEstado('Subiendo foto…')
              try {
                const url = await subirFoto(yo, f, 'perfil')
                await sb.from('perfiles').update({ foto_url: url }).eq('id', yo); await recargarPerfil(); setEstado('Foto actualizada.')
              } catch (x) { setEstado(textoError(x)) }
            }} />
          </label>
          {perfil?.foto_url && <button type="button" className="enlace" onClick={async () => {
            await sb.from('perfiles').update({ foto_url: null }).eq('id', yo); recargarPerfil()
          }}>Quitar foto</button>}
        </div>
        <div className="fila2">
          <label>Nombre<input value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={60} /></label>
          <label>Apellidos<input value={apellidos} onChange={(e) => setApellidos(e.target.value)} maxLength={80} /></label>
        </div>
        <label>Municipio<SelectorMunicipio valor={municipio} onChange={setMunicipio} /></label>
        <div className="campo"><span>Mis cultivos</span><SelectorCultivos valor={cultivos} onChange={setCultivos} /></div>
        <fieldset className="privacidad">
          <legend>Qué ven mis seguidores</legend>
          <p className="sutil">Quien no te sigue solo ve tu nombre, tu municipio y tu foto. Para seguirte necesitan tu aprobación.</p>
          {interruptores.map(([k, t, d]) => (
            <label key={k} className="interruptor interruptor--largo">
              <input type="checkbox" checked={ajustes[k]} onChange={(e) => setAjustes({ ...ajustes, [k]: e.target.checked })} />
              <span><b>{t}</b><small>{d}</small></span>
            </label>
          ))}
        </fieldset>
        <div className="publicar__pie">
          <span className="sutil" role="status">{estado}</span>
          <button className="boton boton--primario">Guardar cambios</button>
        </div>
      </form>

      <div className="tarjeta-agro">
        <h3>Mis parcelas</h3>
        {parcelas.length === 0
          ? <p className="sutil">Aún no has guardado parcelas. Añádelas aquí con su referencia SIGPAC o desde el mapa.</p>
          : <ListaParcelas parcelas={parcelas} editable onCambio={cargarParcelas} />}
        <h4>Añadir una parcela</h4>
        <AnadirParcela onGuardada={cargarParcelas} />
        <button className="enlace" onClick={() => { location.hash = 'mapa' }}>…o búscala y analízala en el mapa →</button>
      </div>

      <div className="tarjeta-agro zona-peligro">
        <h3>Cuenta</h3>
        <p className="sutil">{session!.user.email}</p>
        <button className="boton boton--suave boton--peq" onClick={salir}>Cerrar sesión</button>
        <details>
          <summary>Borrar mi cuenta</summary>
          <p>Se borrarán para siempre tu perfil, tus parcelas, publicaciones, fotos, mensajes y seguimientos. Escribe <b>BORRAR</b> para confirmarlo.</p>
          <div className="renombrar">
            <input value={borrar} onChange={(e) => setBorrar(e.target.value)} placeholder="BORRAR" />
            <button className="boton boton--peligro boton--peq" disabled={borrar !== 'BORRAR'} onClick={async () => {
              setEstado('Borrando…')
              try {
                await borrarMisFotos(yo)
                const { error } = await sb.rpc('borrar_mi_cuenta')
                if (error) throw error
                await salir(); location.hash = ''
              } catch (x) { setEstado(textoError(x)) }
            }}>Borrar cuenta</button>
          </div>
        </details>
      </div>
    </section>
  )
}

// Para el visor: publicar una novedad automática si procede (como mucho una por parcela y semana)
export async function novedadAutomatica(uid: string, parcela: ParcelaGuardada, pctMax: number | null, percentil: number | null) {
  const { data: priv } = await sb.from('perfiles_privado').select('novedades_auto').eq('id', uid).maybeSingle()
  if (!priv?.novedades_auto) return
  let texto = ''
  if (pctMax != null && pctMax >= 90) texto = `La parcela «${parcela.nombre}» está en el ${Math.round(pctMax)} % de su máximo histórico.`
  else if (percentil != null && percentil >= 90) texto = `La parcela «${parcela.nombre}» está más verde que el ${Math.round(percentil)} % de sus vecinas.`
  if (!texto) return
  const semana = new Date(Date.now() - 7 * 864e5).toISOString()
  const { count } = await sb.from('publicaciones').select('id', { count: 'exact', head: true })
    .eq('autor', uid).eq('tipo', 'auto').eq('parcela', parcela.id).gte('creado', semana)
  if (count) return
  await sb.from('publicaciones').insert({ autor: uid, tipo: 'auto', texto, parcela: parcela.id, visibilidad: 'seguidores' })
}

