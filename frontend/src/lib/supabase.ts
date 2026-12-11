import { createClient, type Session } from '@supabase/supabase-js'

// Clave PUBLICABLE de Supabase: está pensada para ir en la web. La seguridad la ponen
// las reglas de la base de datos (supabase/schema.sql), no el secreto de esta clave.
const URL_SUPABASE = 'https://znvwcetukopgmccoinok.supabase.co'
const CLAVE_PUBLICA = 'sb_publishable_Hu4JUoe2tubTF1c2hHEwpQ_mZfE5UrD'

// Cuentas con NOMBRE DE USUARIO (p. ej. «carlos.delvalle»): Supabase solo entiende emails, así que el
// usuario se guarda como una dirección interna de un dominio sin buzón. Nunca se le envía correo: solo
// se permite cuando el proyecto no pide confirmar el email (si no, la cuenta no se podría activar).
const DOMINIO_USUARIOS = 'usuarios.greensat.ratadecloaca.github.io'
export const esUsuario = (v: string) => !v.includes('@')
export const USUARIO_VALIDO = /^[a-z0-9][a-z0-9._-]{2,39}$/
/** «Carlos.DelValle» → dirección interna; un email se deja tal cual (en minúsculas y sin espacios). */
export const aEmail = (v: string) => {
  const s = v.trim().toLowerCase()
  return esUsuario(s) ? `${s}@${DOMINIO_USUARIOS}` : s
}
/** ¿Las cuentas nuevas quedan activas al momento, sin correo de confirmación? */
export async function altaSinCorreo(): Promise<boolean> {
  try {
    const r = await fetch(`${URL_SUPABASE}/auth/v1/settings`, { headers: { apikey: CLAVE_PUBLICA } })
    return !!(await r.json())?.mailer_autoconfirm
  } catch { return false }
}

export const sb = createClient(URL_SUPABASE, CLAVE_PUBLICA, {
  auth: { persistSession: true, autoRefreshToken: true },
})
export type { Session }

// ----------------------------------------------------------------- tipos
export interface Perfil {
  id: string; nombre: string; apellidos: string; municipio: string; lon: number; lat: number
  foto_url: string | null; es_ejemplo: boolean; creado?: string
}
export interface Privado {
  id: string; cultivos: string[]; mostrar_cultivos: boolean; mostrar_parcelas: boolean
  mostrar_cosechas: boolean; novedades_auto: boolean
}
export interface ParcelaGuardada {
  id: string; usuario: string; nombre: string; referencia: Record<string, number>; ref_texto: string
  geometry: any; cultivo: number | null; sistema: 'S' | 'R' | null; superficie_m2: number | null
  ultimo_ndvi: number | null; ultimo_pct_max: number | null; ultimo_percentil: number | null; fecha_imagen: string | null
}
export type Visibilidad = 'publica' | 'seguidores' | 'privada'
export interface Publicacion {
  id: string; autor: string; tipo: 'texto' | 'foto' | 'cosecha' | 'auto'; texto: string | null; foto_url: string | null
  parcela: string | null; campana: number | null; kg: number | null; kg_ha: number | null
  visibilidad: Visibilidad; creado: string
}
export interface Cercano extends Perfil { distancia_km: number; yo_sigo: string | null; me_sigue: string | null }
export interface Mensaje { id: number; de: string; para: string; texto: string; leido: boolean; creado: string }
export interface Seguimiento { seguidor: string; seguido: string; estado: 'pendiente' | 'aceptado'; creado: string }

export const CULTIVOS_SUGERIDOS = [
  'Cereal', 'Trigo', 'Cebada', 'Maíz', 'Arroz', 'Girasol', 'Alfalfa', 'Olivar', 'Viñedo', 'Cítricos',
  'Frutales', 'Almendro', 'Hortícolas', 'Patata', 'Leguminosas', 'Pastos',
]
export const RADIO_ZONA_KM = 50

// ----------------------------------------------------------------- utilidades
export const nombreCompleto = (p?: Pick<Perfil, 'nombre' | 'apellidos'> | null) =>
  p ? `${p.nombre}${p.apellidos ? ' ' + p.apellidos : ''}` : ''
export const iniciales = (p?: Pick<Perfil, 'nombre' | 'apellidos'> | null) =>
  p ? (p.nombre[0] + (p.apellidos?.[0] ?? '')).toUpperCase() : '·'

const rtf = new Intl.RelativeTimeFormat('es', { numeric: 'auto' })
export function hace(fecha: string) {
  const s = (new Date(fecha).getTime() - Date.now()) / 1000
  const pasos: [number, Intl.RelativeTimeFormatUnit][] = [[60, 'second'], [60, 'minute'], [24, 'hour'], [7, 'day'], [4.35, 'week'], [12, 'month']]
  let v = s
  for (const [n, u] of pasos) {
    if (Math.abs(v) < n) return rtf.format(Math.round(v), u)
    v /= n
  }
  return rtf.format(Math.round(v), 'year')
}

/** Errores de Supabase traducidos para el usuario. */
export function textoError(e: unknown): string {
  const m = (e as { message?: string })?.message ?? String(e)
  if (/Invalid login credentials/i.test(m)) return 'Usuario (o email) o contraseña incorrectos.'
  if (/Email not confirmed/i.test(m)) return 'Aún no has confirmado tu email: revisa tu correo.'
  if (/already registered|already been registered/i.test(m)) return 'Ya existe una cuenta con ese usuario o email: entra con su contraseña.'
  if (/email_address_invalid|Email address .* is invalid/i.test(m)) return 'Ese email no es válido.'
  if (/Password should be at least/i.test(m)) return 'La contraseña debe tener al menos 6 caracteres.'
  if (/rate limit/i.test(m)) return 'Demasiados intentos seguidos. Espera unos minutos.'
  if (/row-level security/i.test(m)) return 'No tienes permiso para hacer eso.'
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sin conexión con el servidor. Inténtalo de nuevo.'
  return m
}

// ----------------------------------------------------------------- municipios (Open-Meteo, gratuito)
export interface Municipio { nombre: string; provincia: string; lon: number; lat: number }
export async function buscarMunicipios(texto: string): Promise<Municipio[]> {
  if (texto.trim().length < 2) return []
  const u = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(texto)}&count=8&language=es&countryCode=ES`
  const r = await fetch(u).then((x) => x.json()).catch(() => ({}))
  return (r.results ?? []).map((m: any) => ({
    nombre: m.name, provincia: m.admin2 || m.admin1 || '', lon: m.longitude, lat: m.latitude,
  }))
}

// ----------------------------------------------------------------- fotos
/** Reduce la foto en el navegador antes de subirla (menos espacio y subida más rápida). */
async function reducir(file: File, lado: number): Promise<Blob> {
  const img = await createImageBitmap(file)
  const k = Math.min(1, lado / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k)
  c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return new Promise((ok) => c.toBlob((b) => ok(b!), 'image/jpeg', 0.85))
}

export async function subirFoto(uid: string, file: File, tipo: 'perfil' | 'publicacion'): Promise<string> {
  const blob = await reducir(file, tipo === 'perfil' ? 512 : 1600)
  const ruta = `${uid}/${tipo}-${Date.now()}.jpg`
  const { error } = await sb.storage.from('fotos').upload(ruta, blob, { contentType: 'image/jpeg', upsert: true })
  if (error) throw error
  return sb.storage.from('fotos').getPublicUrl(ruta).data.publicUrl
}

export async function borrarMisFotos(uid: string) {
  const { data } = await sb.storage.from('fotos').list(uid, { limit: 1000 })
  if (data?.length) await sb.storage.from('fotos').remove(data.map((f) => `${uid}/${f.name}`))
}
