import { useState } from 'react'
import { recintoSigpac } from '../lib/api'
import { nombreCultivo } from '../lib/cultivos'
import { numero } from '../lib/colors'
import { sb, textoError } from '../lib/supabase'
import { useSesion } from '../lib/sesion'

const CAMPOS = [['provincia', 'Prov.'], ['municipio', 'Mun.'], ['poligono', 'Pol.'], ['parcela', 'Parc.'], ['recinto', 'Rec.']] as const

/** Guardar una parcela en la cuenta escribiendo su referencia SIGPAC (desde el perfil o el visor). */
export default function AnadirParcela({ onGuardada, compacto = false }: { onGuardada: () => void; compacto?: boolean }) {
  const { session } = useSesion()
  const [abierto, setAbierto] = useState(!compacto)
  const [ref, setRef] = useState<Record<string, string>>({ provincia: '', municipio: '', poligono: '', parcela: '', recinto: '1' })
  const [nombre, setNombre] = useState('')
  const [estado, setEstado] = useState('')
  const [ocupado, setOcupado] = useState(false)
  if (!session) return null
  if (!abierto) return <button className="mis__nueva" onClick={() => setAbierto(true)}>+ Añadir por referencia SIGPAC</button>

  return (
    <form className="anadir" onSubmit={async (e) => {
      e.preventDefault(); setEstado('Buscando en el SIGPAC…'); setOcupado(true)
      try {
        const r = Object.fromEntries(CAMPOS.map(([k]) => [k, Number(ref[k] || 0)]))
        const p = await recintoSigpac({ ...r, agregado: 0, zona: 0 })
        if (!p) { setEstado('No existe ningún recinto con esa referencia.'); return }
        const pr = p.propiedades
        const { error } = await sb.from('parcelas').insert({
          usuario: session.user.id,
          nombre: nombre.trim() || `Pol. ${p.referencia.poligono} · Parc. ${p.referencia.parcela}`,
          referencia: p.referencia, ref_texto: p.referencia_texto, geometry: p.geometry,
          cultivo: pr.parc_producto ?? null, sistema: pr.parc_sistexp ?? null, superficie_m2: pr.parc_supcult ?? null,
        })
        if (error) throw /duplicate key/.test(error.message) ? new Error('Ya tienes guardada esa parcela.') : error
        setEstado(`Guardada: ${nombreCultivo(pr.parc_producto)}${pr.parc_supcult ? ` · ${numero(pr.parc_supcult / 10000, 2)} ha` : ''}.`)
        setNombre(''); setRef({ provincia: ref.provincia, municipio: ref.municipio, poligono: '', parcela: '', recinto: '1' })
        onGuardada()
      } catch (x) {
        const m = textoError(x)
        setEstado(/Sin conexión|fetch/i.test(m)
          ? 'No se pudo consultar el SIGPAC desde aquí. Prueba desde el mapa con el servidor de análisis en marcha.' : m)
      } finally { setOcupado(false) }
    }}>
      <p className="sutil">Escribe la referencia SIGPAC tal como aparece en tu declaración de la PAC.</p>
      <div className="buscador__campos">
        {CAMPOS.map(([k, l]) => (
          <label key={k}><span>{l}</span>
            <input inputMode="numeric" value={ref[k]} required onChange={(e) => setRef({ ...ref, [k]: e.target.value.replace(/\D/g, '') })} />
          </label>
        ))}
      </div>
      <input className="anadir__nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Nombre (opcional), p. ej. «La Vega»" maxLength={80} />
      <div className="publicar__pie">
        <span className="sutil" role="status">{estado}</span>
        <span className="acciones-fila">
          {compacto && <button type="button" className="boton boton--suave boton--peq" onClick={() => setAbierto(false)}>Cerrar</button>}
          <button className="boton boton--primario boton--peq" disabled={ocupado}>Guardar parcela</button>
        </span>
      </div>
    </form>
  )
}
