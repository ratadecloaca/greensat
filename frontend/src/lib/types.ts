// Contrato de datos entre la API (backend/greensat/analysis.py) y la web.

export type Geometry = { type: 'Polygon' | 'MultiPolygon'; coordinates: any }

export interface Parcela {
  referencia: Record<string, number>
  referencia_texto: string
  geometry: Geometry
  propiedades: {
    parc_producto?: number
    parc_sistexp?: 'S' | 'R'
    parc_supcult?: number
    uso_sigpac?: string
    [k: string]: unknown
  }
  centroide?: [number, number]
}

export interface Pixel { lon: number; lat: number; ndvi: number; ndmi: number | null }

export interface PuntoSerie {
  fecha: string
  ndvi: number | null
  ndmi: number | null
  historico: number | null
  vecinas: number | null
}

export interface Aviso { id: string; nivel: 'alta' | 'media' | 'info'; titulo: string; texto: string }

export interface Tiempo {
  lluvia_30d_mm: number
  lluvia_7d_prevista_mm: number
  et0_30d_mm: number
  dias: { fecha: string; lluvia_mm: number; tmax: number; tmin: number; et0_mm: number }[]
  fuente: string
}

export interface Analisis {
  parcela: Parcela
  fecha_imagen: string | null
  dias_desde_imagen: number
  actual: { ndvi: number | null; ndmi: number | null; cv: number | null }
  maximo_propio: number | null
  pct_max_propio: number | null
  vecinas: {
    n: number
    radio_km: number
    mediana?: number
    p95?: number
    percentil?: number
    pct_mejores?: number
    diferencia_mediana?: number
  }
  fase: string
  tendencia: number | null
  serie: PuntoSerie[]
  pixeles: Pixel[]
  tiempo: Tiempo | null
  alertas: Aviso[]
  recomendaciones: Aviso[]
  suelo_ndvi: number
  fuentes: string[]
  demo: boolean
}

export type Variable = 'ndvi' | 'vecinas' | 'maximo' | 'ndmi'
// ------------------------------------------------------------------ potencial (red neuronal)
// Contrato con backend/greensat/potencial.py

export interface PixelPot {
  p: number // índice de la parcela en Potencial.parcelas
  lon: number
  lat: number
  huella?: Geometry // celda recortada al recinto SIGPAC en el borde de la parcela
  ndvi_medio: number
  potencial: number | null // null: cultivo sin red entrenada (solo NDVI actual)
  brecha: number | null // % del potencial que falta (0-100)
  altitud?: number
  pendiente?: number
  twi?: number
}

export interface Consejo { nivel: 'alta' | 'media' | 'info'; titulo: string; texto: string }

export interface ResumenPot {
  grupo?: number
  estado?: 'ok' | 'datos_insuficientes' | 'sin_cultivo' | 'sin_modelo' | 'no_preparada' | 'sin_conexion'
  n_pixeles?: number
  ha_analizadas?: number
  ndvi_medio?: number
  potencial_medio?: number
  brecha_media?: number
  pct_del_potencial?: number
  pct_superficie_brecha_alta?: number
  n_zonas?: number
  consejo?: Consejo
}

export interface ParcelaPot extends Partial<Omit<Parcela, 'referencia_texto'>> { referencia_texto: string; centroide?: [number, number]; potencial: ResumenPot }

export interface Tramo { potencial_medio: number; cobertura: number; n: number }

export interface GrupoPot {
  id: number
  cultivo_nombre?: string | null
  origen?: 'modelo_provincia' | 'entrenado_ahora'
  modelo?: { provincia: number; provincia_nombre: string; entrenado: string }
  parcelas: number[]
  cultivo: string | null
  producto: number | null
  uso_sigpac: string | null
  n_referencias: number
  n_muestras: number
  estado: 'ok' | 'datos_insuficientes' | 'sin_cultivo'
  validacion?: { cobertura: number; objetivo: number; n: number; pinball: number; tramos: Tramo[]; parametros: number }
  red?: { entradas: string[]; neuronas: number; tau: number; parametros: number }
  influencia?: { variable: string; nombre: string; efecto: number; peso: number }[]
}

export interface ZonaProps {
  p: number
  clase: number
  clase_nombre: string
  brecha_media: number
  potencial_medio: number
  ndvi_medio: number
  ha: number
  n_pixeles: number
}

export interface Potencial {
  parcelas: ParcelaPot[]
  grupos: GrupoPot[]
  total: { n_parcelas: number; n_analizadas: number; ha_analizadas: number; brecha_media: number | null; pct_del_potencial: number | null
    ndvi_medio?: number | null; potencial_medio?: number | null; ha_con_ndvi?: number; ndvi_con_modelo?: number | null }
  pixeles: PixelPot[]
  /** Malla fina para el mapa: celdas de 2,5 m interpoladas [lon, lat, ndvi, potencial, brecha] */
  malla?: { p: number; lado: number; celdas: number[][] }[]
  zonas: { type: 'FeatureCollection'; features: { type: 'Feature'; geometry: Geometry; properties: ZonaProps }[] }
  periodo: { desde: string; hasta: string }
  radio_km: number
  fuentes: string[]
  demo: boolean
}

export type VarPot = 'brecha' | 'potencial' | 'ndvi_medio' | 'pct'
export type Modo = 'vigor' | 'potencial'

/** Recinto de la capa del modo potencial, con su brecha precalculada */
export interface RecintoMapa { ref: string; anillo: number[][]; producto: number; cultivo: string | null; brecha: number | null; pct: number | null }

/** Parcela catastral de la vista, cruzada con el SIGPAC. */
export type EstadoCat = 'urbano' | 'declarado' | 'sin_declarar'
export interface ParcelaCat {
  refcat: string; tipo: 'rustica' | 'urbana'; area_m2: number; estado: EstadoCat
  cultivos: string[]; recintos: string[]; productos: number[]; centro: [number, number]
  anillos: number[][][]
}
export type ColorPot = 'cultivo' | 'brecha' | 'zonas' | 'actual' | 'potencial'
