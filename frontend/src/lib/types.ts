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
