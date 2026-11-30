"""Lluvia y temperatura de la parcela con Open-Meteo (gratuito para uso no comercial)."""

from __future__ import annotations

import httpx

from .config import get_settings


def tiempo(lon: float, lat: float, client: httpx.Client | None = None) -> dict | None:
    s = get_settings()
    params = {
        "latitude": round(lat, 4), "longitude": round(lon, 4),
        "daily": "precipitation_sum,temperature_2m_max,temperature_2m_min,et0_fao_evapotranspiration",
        "past_days": 30, "forecast_days": 7, "timezone": "Europe/Madrid",
    }
    try:
        c = client or httpx.Client(timeout=10)
        r = c.get(s.open_meteo_url, params=params)
        r.raise_for_status()
        d = r.json()["daily"]
    except (httpx.HTTPError, KeyError, ValueError):
        return None  # el análisis sigue funcionando sin meteorología

    dias = [
        {"fecha": f, "lluvia_mm": p or 0.0, "tmax": tx, "tmin": tn, "et0_mm": e}
        for f, p, tx, tn, e in zip(d["time"], d["precipitation_sum"], d["temperature_2m_max"],
                                   d["temperature_2m_min"], d["et0_fao_evapotranspiration"])
    ]
    pasado, futuro = dias[:30], dias[30:]
    return {
        "lluvia_30d_mm": round(sum(x["lluvia_mm"] for x in pasado), 1),
        "lluvia_7d_prevista_mm": round(sum(x["lluvia_mm"] for x in futuro), 1),
        "et0_30d_mm": round(sum(x["et0_mm"] or 0 for x in pasado), 1),
        "dias": dias,
        "fuente": "Open-Meteo",
    }
