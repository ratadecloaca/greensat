"""Orquesta un análisis completo de una parcela: SIGPAC + Sentinel-2 + meteorología + reglas."""

from __future__ import annotations

from datetime import date, timedelta
from statistics import mean, median, pstdev
from typing import Any

from shapely.geometry import shape

from . import metrics as m
from .config import get_settings
from .recommendations import Indicadores, evaluar
from .sigpac import Parcela

FUENTES = [
    "Recintos y cultivo declarado: © FEGA O.A. (SIGPAC), CC BY 4.0",
    "Imágenes: Copernicus Sentinel-2, procesadas con Google Earth Engine",
    "Meteorología: Open-Meteo",
]


def componer(parcela: Parcela, *, obs: list[dict], pixeles: dict, ndvi_actual_vecinas: list[float | None],
             ndvi_actual: float | None, serie_vecinas: list[float | None], tiempo: dict | None,
             radio_km: float, hoy: date | None = None) -> dict[str, Any]:
    """Combina los datos crudos en el resultado que consume la web. Función pura (testeable)."""
    s = get_settings()
    hoy = hoy or date.today()
    inicio_campana = hoy - timedelta(days=365)
    observaciones = [m.Obs(date.fromisoformat(o["fecha"]), o["ndvi"], o.get("ndmi")) for o in obs]

    # --- Serie de la campaña (últimos 12 meses en periodos de 10 días)
    serie = m.compuestos(observaciones, inicio_campana, hoy)
    historico = m.curva_historica(observaciones, [p["fecha"] for p in serie], antes_de=inicio_campana)
    for i, p in enumerate(serie):
        p["historico"] = historico[i]
        p["vecinas"] = serie_vecinas[i] if i < len(serie_vecinas) else None

    # --- Valores actuales
    px = pixeles.get("pixeles", [])
    ndvis = [p["ndvi"] for p in px]
    ndmis = [p["ndmi"] for p in px if p.get("ndmi") is not None]
    if ndvi_actual is None and ndvis:
        ndvi_actual = mean(ndvis)
    ndmi_actual = mean(ndmis) if ndmis else None
    cv = (pstdev(ndvis) / mean(ndvis)) if len(ndvis) > 3 and mean(ndvis) > 0 else None

    # --- Frente a sí misma
    maximo = m.maximo_historico(observaciones, hasta=inicio_campana)
    pct_propio = m.pct_hacia_maximo(ndvi_actual, maximo, s.soil_ndvi) if (ndvi_actual is not None and maximo) else None

    # --- Frente a sus vecinas
    vals = [v for v in ndvi_actual_vecinas if v is not None]
    vecinas: dict[str, Any] = {"n": len(vals), "radio_km": radio_km}
    if vals and ndvi_actual is not None:
        p95 = m.percentil(vals, 95)
        vecinas |= {
            "mediana": round(median(vals), 3),
            "p95": round(p95, 3),
            "percentil": round(m.rango_percentil(ndvi_actual, vals), 1),
            "pct_mejores": round(m.pct_hacia_maximo(ndvi_actual, p95, s.soil_ndvi), 1),
            "diferencia_mediana": round(ndvi_actual - median(vals), 3),
        }

    fecha_img = pixeles.get("fecha")
    dias_img = (hoy - date.fromisoformat(fecha_img)).days if fecha_img else 999

    ind = Indicadores(
        ndvi=ndvi_actual or 0.0, ndmi=ndmi_actual, tendencia=m.tendencia(serie), fase=m.fase(serie),
        percentil_vecinas=vecinas.get("percentil"), diff_mediana_vecinas=vecinas.get("diferencia_mediana"),
        n_vecinas=vecinas["n"], cv_intraparcela=cv, pct_max_propio=pct_propio,
        lluvia_30d_mm=(tiempo or {}).get("lluvia_30d_mm"),
        lluvia_7d_prevista_mm=(tiempo or {}).get("lluvia_7d_prevista_mm"),
        sistema=parcela.sistema, uso_sigpac=parcela.propiedades.get("uso_sigpac"), dias_desde_imagen=dias_img,
    )

    c = shape(parcela.geometry).centroid
    return {
        "parcela": parcela.to_dict() | {"centroide": [c.x, c.y]},
        "fecha_imagen": fecha_img,
        "dias_desde_imagen": dias_img,
        "actual": {"ndvi": _r(ndvi_actual), "ndmi": _r(ndmi_actual), "cv": _r(cv)},
        "maximo_propio": _r(maximo),
        "pct_max_propio": _r(pct_propio, 1),
        "vecinas": vecinas,
        "fase": ind.fase,
        "tendencia": ind.tendencia,
        "serie": serie,
        "pixeles": px,
        "tiempo": tiempo,
        **evaluar(ind),
        "suelo_ndvi": s.soil_ndvi,
        "fuentes": FUENTES,
        "demo": False,
    }


def _r(x: float | None, n: int = 3) -> float | None:
    return None if x is None else round(x, n)


def analizar(parcela: Parcela, radio_km: float | None = None) -> dict[str, Any]:
    """Análisis completo bajo demanda (llama a SIGPAC, Earth Engine y Open-Meteo)."""
    from . import gee
    from .sigpac import SigpacClient
    from .weather import tiempo as obtener_tiempo

    s = get_settings()
    radio = radio_km or s.neighbor_radius_km
    gee.iniciar()

    vecinas = SigpacClient().vecinas(parcela, radio, s.max_neighbors)
    obs = gee.serie_parcela(parcela.geometry)
    px = gee.pixeles(parcela.geometry)
    ventana = px.get("ventana_dias", 20)
    # La parcela va en la posición 0 para que use exactamente el mismo compuesto que sus vecinas.
    actuales = gee.ndvi_vecinas([parcela.to_dict()] + [v.to_dict() for v in vecinas], ventana)
    hoy = date.today()
    serie_v = gee.serie_vecinas([v.to_dict() for v in vecinas], hoy - timedelta(days=365), hoy)
    c = shape(parcela.geometry).centroid

    return componer(parcela, obs=obs, pixeles=px, ndvi_actual=actuales[0] if actuales else None,
                    ndvi_actual_vecinas=actuales[1:], serie_vecinas=serie_v,
                    tiempo=obtener_tiempo(c.x, c.y), radio_km=radio, hoy=hoy)
