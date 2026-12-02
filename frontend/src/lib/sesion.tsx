import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { sb, type Perfil, type Privado, type Session } from './supabase'

interface Contadores { solicitudes: number; mensajes: number }
interface EstadoSesion {
  session: Session | null
  perfil: Perfil | null
  privado: Privado | null
  contadores: Contadores
  cargando: boolean
  recargarPerfil: () => Promise<void>
  recargarContadores: () => Promise<void>
  acceso: { abierto: boolean; motivo?: string; modo: 'entrar' | 'registro' }
  abrirAcceso: (modo?: 'entrar' | 'registro', motivo?: string) => void
  cerrarAcceso: () => void
  salir: () => Promise<void>
}

const Ctx = createContext<EstadoSesion | null>(null)
export const useSesion = () => useContext(Ctx)!

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [privado, setPrivado] = useState<Privado | null>(null)
  const [contadores, setContadores] = useState<Contadores>({ solicitudes: 0, mensajes: 0 })
  const [cargando, setCargando] = useState(true)
  const [acceso, setAcceso] = useState<EstadoSesion['acceso']>({ abierto: false, modo: 'entrar' })

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => { setSession(data.session); setCargando(false) })
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const uid = session?.user.id
  const recargarPerfil = useCallback(async () => {
    if (!uid) { setPerfil(null); setPrivado(null); return }
    const [p, q] = await Promise.all([
      sb.from('perfiles').select('*').eq('id', uid).maybeSingle(),
      sb.from('perfiles_privado').select('*').eq('id', uid).maybeSingle(),
    ])
    setPerfil(p.data as Perfil | null)
    setPrivado(q.data as Privado | null)
  }, [uid])

  const recargarContadores = useCallback(async () => {
    if (!uid) { setContadores({ solicitudes: 0, mensajes: 0 }); return }
    const { data } = await sb.rpc('contadores')
    if (data) setContadores(data as Contadores)
  }, [uid])

  useEffect(() => { recargarPerfil(); recargarContadores() }, [uid])

  // Contadores: mensajes nuevos al instante (tiempo real) y solicitudes cada 30 s
  useEffect(() => {
    if (!uid) return
    const id = setInterval(recargarContadores, 30000)
    const canal = sb.channel(`avisos-${uid}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'mensajes', filter: `para=eq.${uid}` }, recargarContadores)
      .subscribe()
    return () => { clearInterval(id); sb.removeChannel(canal) }
  }, [uid])

  const valor: EstadoSesion = {
    session, perfil, privado, contadores, cargando, recargarPerfil, recargarContadores, acceso,
    abrirAcceso: (modo = 'entrar', motivo) => setAcceso({ abierto: true, modo, motivo }),
    cerrarAcceso: () => setAcceso((a) => ({ ...a, abierto: false })),
    salir: async () => { await sb.auth.signOut(); setPerfil(null); setPrivado(null) },
  }
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

// Parcela pendiente de abrir en el visor (p. ej. desde un perfil de Agrofriends)
let pendiente: Record<string, number> | null = null
export const abrirEnVisor = (ref: Record<string, number>) => { pendiente = ref; location.hash = 'mapa' }
export const tomarPendiente = () => { const r = pendiente; pendiente = null; return r }
