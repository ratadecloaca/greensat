// Nombres de los códigos de producto de la PAC (campo parc_producto del FEGA).
// PENDIENTE: completar con la tabla oficial de códigos SIGPAC/SIGC que el FEGA
// publica en su servicio ATOM. Mientras tanto se muestra el código tal cual,
// para no presentar como cierto un nombre de cultivo sin verificar.
export const CULTIVOS: Record<number, string> = {}

export const nombreCultivo = (codigo?: number) =>
  codigo == null ? 'Sin cultivo declarado' : CULTIVOS[codigo] ?? `Cultivo PAC cód. ${codigo}`

export const nombreSistema = (s?: string) => (s === 'R' ? 'Regadío' : s === 'S' ? 'Secano' : '—')

export const FASES: Record<string, string> = {
  crecimiento: 'En crecimiento',
  maximo: 'En su máximo',
  estable: 'Estable',
  senescencia: 'Final de ciclo',
  suelo_o_barbecho: 'Suelo o barbecho',
  desconocida: 'Sin datos suficientes',
}
