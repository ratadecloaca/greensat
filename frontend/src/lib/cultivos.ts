// Códigos de producto de la PAC (campo parc_producto del cultivo declarado del FEGA).
// Fuente: circulares de coordinación del FEGA «Contenido mínimo de la base de datos del SIGC
// de la solicitud única» y «Especificaciones técnicas y datos a descarga SIGPAC/SIGC» (2025).
// No es la tabla completa: un código que no esté aquí se muestra como «Cultivo PAC cód. N».
export const CULTIVOS: Record<number, string> = {
  1: 'Trigo blando', 2: 'Espelta', 3: 'Trigo duro', 4: 'Maíz', 5: 'Cebada', 6: 'Centeno', 7: 'Sorgo',
  8: 'Avena', 9: 'Alforfón', 10: 'Mijo', 11: 'Alpiste', 12: 'Tranquillón', 13: 'Triticale', 14: 'Tritordeum',
  87: 'Cacahuete', 88: 'Cártamo', 89: 'Chufa', 90: 'Regaliz', 91: 'Flores', 92: 'Romanescu', 93: 'Lino no textil',
  96: 'Aromáticas herbáceas', 97: 'Setas', 98: 'Pimiento para pimentón', 99: 'Patata',
  101: 'Olivar', 102: 'Viñedo de vinificación', 103: 'Uva de mesa', 104: 'Almendro', 105: 'Melocotonero',
  106: 'Nectarino', 107: 'Albaricoquero', 108: 'Peral', 109: 'Manzano', 110: 'Cerezo', 111: 'Ciruelo',
  112: 'Nogal', 113: 'Otros frutales', 114: 'Forestal maderable', 115: 'Otras superficies forestales', 116: 'Chopo',
  117: 'Castaño', 118: 'Aromáticas leñosas', 119: 'Viveros', 120: 'Viña-olivar', 122: 'Algarrobo', 123: 'Avellano',
  124: 'Pistacho', 125: 'Frutos de cáscara', 191: 'Berro', 192: 'Frambuesa', 193: 'Huerta', 194: 'Champiñón',
  197: 'Tomate', 198: 'Tomate para transformación', 200: 'Paulownia', 201: 'Platerina', 202: 'Paraguayo',
  203: 'Endrino', 204: 'Clementinas', 205: 'Satsumas', 206: 'Naranjo', 207: 'Limonero', 208: 'Pomelo',
  209: 'Mandarino', 210: 'Cítricos híbridos', 211: 'Membrillo', 212: 'Kiwi', 213: 'Caqui', 214: 'Níspero',
  215: 'Grosella', 216: 'Arándano', 290: 'Aloe vera', 939: 'Almendro-olivar', 940: 'Naranjo-caqui', 941: 'Naranjo-mandarino',
}

export const nombreCultivo = (codigo?: number | null) =>
  codigo == null ? 'Sin cultivo declarado' : CULTIVOS[codigo] ?? `Cultivo PAC cód. ${codigo}`

export const nombreSistema = (s?: string | null) => (s === 'R' ? 'Regadío' : s === 'S' ? 'Secano' : '—')

export const FASES: Record<string, string> = {
  crecimiento: 'En crecimiento',
  maximo: 'En su máximo',
  estable: 'Estable',
  senescencia: 'Final de ciclo',
  suelo_o_barbecho: 'Suelo o barbecho',
  desconocida: 'Sin datos suficientes',
}

/** Parámetros SIGPAC de la parcela explicados (sección «Datos de la parcela» de la ficha). */
export const PARAMETROS: [string, string][] = [
  ['provincia', 'Código INE de la provincia'],
  ['municipio', 'Código INE del municipio dentro de la provincia'],
  ['agregado', 'Agregado: subdivisión del municipio (normalmente 0)'],
  ['zona', 'Zona: subdivisión del agregado (normalmente 0)'],
  ['poligono', 'Polígono catastral'],
  ['parcela', 'Parcela dentro del polígono'],
  ['recinto', 'Recinto: superficie continua con un único uso dentro de la parcela'],
]
export const ENLACES_CODIGOS = [
  ['Especificaciones del FEGA (códigos de productos y usos)', 'https://www.fega.gob.es/orig/pdfs/202502_Especificaciones_tecnicas_y_datos_a_descarga_SIGPAC_SIGC.pdf'],
  ['Visor oficial del SIGPAC', 'https://sigpac.mapa.gob.es/fega/visor/'],
] as const
