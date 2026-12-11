import { useEffect, useRef, useState } from 'react'
import { Simbolo } from './Logo'
import { useSesion } from '../lib/sesion'
import {
  CULTIVOS_SUGERIDOS, USUARIO_VALIDO, aEmail, altaSinCorreo, buscarMunicipios, esUsuario, iniciales, sb, subirFoto, textoError, type Municipio, type Perfil,
} from '../lib/supabase'

// ------------------------------------------------------------------ piezas reutilizables
export function Avatar({ perfil, size = 40 }: { perfil?: Pick<Perfil, 'nombre' | 'apellidos' | 'foto_url'> | null; size?: number }) {
  return perfil?.foto_url
    ? <img className="avatar avatar--foto" src={perfil.foto_url} alt="" style={{ width: size, height: size }} />
    : <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36 }}>{iniciales(perfil)}</span>
}

export function SelectorMunicipio({ valor, onChange }: { valor: Municipio | null; onChange: (m: Municipio | null) => void }) {
  const [texto, setTexto] = useState(valor ? valor.nombre : '')
  const [lista, setLista] = useState<Municipio[]>([])
  const [abierto, setAbierto] = useState(false)
  const pedido = useRef(0)
  useEffect(() => {
    if (valor && texto === valor.nombre) return
    const id = ++pedido.current
    const t = setTimeout(() => buscarMunicipios(texto).then((r) => { if (id === pedido.current) setLista(r) }), 250)
    return () => clearTimeout(t)
  }, [texto])
  return (
    <div className="combo">
      <input value={texto} placeholder="Escribe tu municipio" autoComplete="off" required
        onChange={(e) => { setTexto(e.target.value); onChange(null); setAbierto(true) }}
        onFocus={() => setAbierto(true)} onBlur={() => setTimeout(() => setAbierto(false), 150)} />
      {abierto && lista.length > 0 && !valor && (
        <ul className="combo__lista panel">
          {lista.map((m) => (
            <li key={`${m.nombre}${m.lat}`}>
              <button type="button" onMouseDown={() => { onChange(m); setTexto(m.nombre); setAbierto(false) }}>
                <b>{m.nombre}</b> <span>{m.provincia}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {valor && <span className="combo__ok">{valor.provincia}</span>}
    </div>
  )
}

export function SelectorCultivos({ valor, onChange }: { valor: string[]; onChange: (v: string[]) => void }) {
  const [otro, setOtro] = useState('')
  const opciones = [...new Set([...CULTIVOS_SUGERIDOS, ...valor])]
  const alternar = (c: string) => onChange(valor.includes(c) ? valor.filter((x) => x !== c) : [...valor, c])
  return (
    <div className="cultivos">
      {opciones.map((c) => (
        <button type="button" key={c} className={`etiqueta-sel ${valor.includes(c) ? 'etiqueta-sel--on' : ''}`}
          aria-pressed={valor.includes(c)} onClick={() => alternar(c)}>{c}</button>
      ))}
      <input className="cultivos__otro" placeholder="Otro…" value={otro} onChange={(e) => setOtro(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && otro.trim()) { e.preventDefault(); onChange([...valor, otro.trim()]); setOtro('') }
        }} />
    </div>
  )
}

export function Contador({ n }: { n: number }) {
  return n > 0 ? <span className="contador">{n > 99 ? '99+' : n}</span> : null
}

// ------------------------------------------------------------------ modal de acceso
export function Acceso() {
  const { acceso, cerrarAcceso, abrirAcceso, recargarPerfil } = useSesion()
  const [modo, setModo] = useState(acceso.modo)
  const [email, setEmail] = useState('')
  const [clave, setClave] = useState('')
  const [nombre, setNombre] = useState('')
  const [apellidos, setApellidos] = useState('')
  const [municipio, setMunicipio] = useState<Municipio | null>(null)
  const [cultivos, setCultivos] = useState<string[]>([])
  const [foto, setFoto] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [aviso, setAviso] = useState('')
  const [enviando, setEnviando] = useState(false)
  useEffect(() => { setModo(acceso.modo); setError(''); setAviso('') }, [acceso.abierto, acceso.modo])
  if (!acceso.abierto) return null

  // «email» puede ser un email o un nombre de usuario (p. ej. carlos.delvalle); la contraseña se usa
  // tal cual, sin recortar (puede llevar espacios)
  const entrar = async () => {
    const { error } = await sb.auth.signInWithPassword({ email: aEmail(email), password: clave })
    if (error) throw error
    await recargarPerfil()
    cerrarAcceso()
  }
  const registrar = async () => {
    if (!municipio) throw new Error('Elige tu municipio de la lista.')
    if (esUsuario(email)) {
      if (!USUARIO_VALIDO.test(email.trim().toLowerCase()))
        throw new Error('El usuario debe tener de 3 a 40 letras sin tildes, números, puntos, guiones o guiones bajos (sin espacios).')
      if (!(await altaSinCorreo()))
        throw new Error('Este servidor pide confirmar las cuentas por correo, así que para registrarte con nombre de usuario hay que '
          + 'desactivar «Confirm email» en Supabase (Authentication → Sign In / Providers → Email). Mientras tanto, usa un email.')
    }
    const { data, error } = await sb.auth.signUp({
      email: aEmail(email), password: clave,
      options: {
        emailRedirectTo: location.origin + location.pathname + '#agrofriends',
        data: { nombre: nombre.trim(), apellidos: apellidos.trim(), municipio: municipio.nombre, lon: municipio.lon, lat: municipio.lat, cultivos },
      },
    })
    if (error) {
      // ¿La cuenta ya existe? Si la contraseña es la suya, se entra directamente (repetir el alta no falla)
      if (/already registered|already been registered/i.test(error.message)) { await entrar(); return }
      throw error
    }
    if (!data.session) {
      setAviso(`Te hemos enviado un correo a ${email}. Ábrelo para confirmar tu cuenta y después entra.`)
      return
    }
    if (foto) {
      const url = await subirFoto(data.session.user.id, foto, 'perfil')
      await sb.from('perfiles').update({ foto_url: url }).eq('id', data.session.user.id)
    }
    await recargarPerfil()
    cerrarAcceso()
  }
  const recuperar = async () => {
    if (!email) throw new Error('Escribe tu email y vuelve a pulsar.')
    if (esUsuario(email)) throw new Error('Las cuentas con nombre de usuario no tienen correo para recuperar la contraseña.')
    const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname + '#agrofriends' })
    if (error) throw error
    setAviso('Si el email está registrado, te llegará un enlace para cambiar la contraseña.')
  }

  return (
    <div className="modal" onMouseDown={cerrarAcceso}>
      <form className="modal__caja acceso panel" onMouseDown={(e) => e.stopPropagation()} role="dialog"
        aria-label={modo === 'entrar' ? 'Entrar' : 'Crear cuenta'}
        onSubmit={async (e) => {
          e.preventDefault()
          setError(''); setEnviando(true)
          try { await (modo === 'entrar' ? entrar() : registrar()) } catch (x) { setError(textoError(x)) } finally { setEnviando(false) }
        }}>
        <button type="button" className="icono acceso__cerrar" onClick={cerrarAcceso} aria-label="Cerrar">
          <svg viewBox="0 0 14 14" width="14" height="14"><path d="M3 3l8 8M11 3l-8 8" /></svg>
        </button>
        <Simbolo size={44} />
        <h3>{modo === 'entrar' ? 'Entra en GreenSat' : 'Crea tu cuenta'}</h3>
        {acceso.motivo && <p className="sutil">{acceso.motivo}</p>}
        <div className="pestanas" role="tablist">
          <button type="button" role="tab" aria-selected={modo === 'entrar'} className={modo === 'entrar' ? 'on' : ''} onClick={() => setModo('entrar')}>Entrar</button>
          <button type="button" role="tab" aria-selected={modo === 'registro'} className={modo === 'registro' ? 'on' : ''} onClick={() => setModo('registro')}>Crear cuenta</button>
        </div>

        {aviso ? <p className="acceso__aviso">{aviso}</p> : (
          <div className="campos">
            {modo === 'registro' && (
              <>
                <div className="fila2">
                  <label>Nombre<input value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={60} autoComplete="given-name" /></label>
                  <label>Apellidos<input value={apellidos} onChange={(e) => setApellidos(e.target.value)} maxLength={80} autoComplete="family-name" /></label>
                </div>
                <label>Municipio<SelectorMunicipio valor={municipio} onChange={setMunicipio} />
                  <small>En el mapa aparecerás en el centro de tu municipio, nunca en tus parcelas.</small></label>
                <div className="campo">
                  <span>Tus cultivos</span>
                  <SelectorCultivos valor={cultivos} onChange={setCultivos} />
                </div>
                <label>Foto de perfil <small>(opcional)</small>
                  <input type="file" accept="image/*" onChange={(e) => setFoto(e.target.files?.[0] ?? null)} /></label>
              </>
            )}
            <label>Email o nombre de usuario
              <input type="text" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username"
                autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="tu@email.com o carlos.delvalle" /></label>
            <label>Contraseña<input type="password" value={clave} onChange={(e) => setClave(e.target.value)} required minLength={6}
              autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'} /></label>
            {error && <p className="error" role="alert">{error}</p>}
            <button className="boton boton--primario" disabled={enviando}>
              {enviando ? 'Un momento…' : modo === 'entrar' ? 'Entrar' : 'Crear mi cuenta'}
            </button>
            {modo === 'entrar' && (
              <button type="button" className="enlace" onClick={async () => { setError(''); try { await recuperar() } catch (x) { setError(textoError(x)) } }}>
                He olvidado mi contraseña
              </button>
            )}
            {modo === 'registro' && <p className="sutil">Después podrás añadir tus parcelas desde el mapa y elegir qué ven los demás.</p>}
          </div>
        )}
        {aviso && <button type="button" className="boton boton--suave" onClick={() => { setAviso(''); abrirAcceso('entrar') ; setModo('entrar') }}>Ir a entrar</button>}
      </form>
    </div>
  )
}

// ------------------------------------------------------------------ botón de cuenta (barra superior)
export function BotonCuenta({ onAgrofriends, oscuro = false }: { onAgrofriends: () => void; oscuro?: boolean }) {
  const { session, perfil, contadores, abrirAcceso, salir } = useSesion()
  const [menu, setMenu] = useState(false)
  if (!session) {
    return <button className={`boton ${oscuro ? 'boton--fantasma' : 'boton--suave'} boton-cuenta`} onClick={() => abrirAcceso('entrar')}>Entrar</button>
  }
  const total = contadores.solicitudes + contadores.mensajes
  return (
    <div className="cuenta">
      <button className="cuenta__boton" onClick={() => setMenu(!menu)} aria-expanded={menu} aria-label="Mi cuenta">
        <Avatar perfil={perfil} size={38} />
        <Contador n={total} />
      </button>
      {menu && (
        <div className="cuenta__menu panel" onMouseLeave={() => setMenu(false)}>
          <b>{perfil?.nombre ?? session.user.email}</b>
          <button onClick={() => { setMenu(false); onAgrofriends() }}>Agrofriends <Contador n={total} /></button>
          <button onClick={() => { setMenu(false); location.hash = 'agrofriends/perfil' }}>Mi perfil y privacidad</button>
          <button onClick={() => { setMenu(false); salir() }}>Cerrar sesión</button>
        </div>
      )}
    </div>
  )
}
