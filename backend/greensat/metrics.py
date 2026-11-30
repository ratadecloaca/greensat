"""Cálculos puros (sin Earth Engine) sobre las series de NDVI de una parcela.

Todo lo de este módulo se puede probar sin conexión: recibe listas de observaciones
ya extraídas de Sentinel-2 y devuelve los indicadores que ve el agricultor.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
from statistics import median
from typing import Iterable, Sequence


@dataclass(frozen=True)
class Obs:
    """Media de la parcela en una pasada de Sentinel-2 sin nubes."""

    fecha: date
    ndvi: float
    ndmi: float | None = None


def clamp(x: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, x))


def percentil(valores: Sequence[float], p: float) -> float:
    """Percentil con interpolación lineal (p en 0-100)."""
    if not valores:
        raise ValueError("lista vacía")
    v = sorted(valores)
    if len(v) == 1:
        return v[0]
    k = (len(v) - 1) * p / 100
    i = int(k)
    j = min(i + 1, len(v) - 1)
    return v[i] + (v[j] - v[i]) * (k - i)


def rango_percentil(valor: float, poblacion: Sequence[float]) -> float:
    """Porcentaje de la población con valor inferior (empates cuentan la mitad)."""
    if not poblacion:
        raise ValueError("lista vacía")
    menores = sum(1 for x in poblacion if x < valor)
    iguales = sum(1 for x in poblacion if x == valor)
    return 100 * (menores + 0.5 * iguales) / len(poblacion)


def pct_hacia_maximo(actual: float, maximo: float, suelo: float) -> float:
    """Porcentaje alcanzado del máximo, tomando el suelo desnudo como 0 %."""
    if maximo <= suelo:
        return 100.0
    return clamp(100 * (actual - suelo) / (maximo - suelo))


def maximo_historico(obs: Iterable[Obs], hasta: date) -> float | None:
    """Máximo robusto de la parcela: percentil 95 de sus pasadas anteriores a la campaña.

    Se usa el p95 y no el máximo absoluto para que una sola imagen con ruido
    (bordes de nube, sombras) no fije un techo irreal.
    """
    valores = [o.ndvi for o in obs if o.fecha < hasta]
    if len(valores) < 10:
        return None
    return percentil(valores, 95)


def compuestos(obs: Sequence[Obs], inicio: date, fin: date, dias: int = 10) -> list[dict]:
    """Agrupa las pasadas en periodos de ``dias`` días (mediana), para la gráfica."""
    out = []
    d = inicio
    while d <= fin:
        fin_bin = d + timedelta(days=dias)
        grupo = [o for o in obs if d <= o.fecha < fin_bin]
        out.append({
            "fecha": d.isoformat(),
            "ndvi": round(median(o.ndvi for o in grupo), 3) if grupo else None,
            "ndmi": (round(median(o.ndmi for o in grupo if o.ndmi is not None), 3)
                     if any(o.ndmi is not None for o in grupo) else None),
        })
        d = fin_bin
    return out


def curva_historica(obs: Sequence[Obs], fechas: Sequence[str], antes_de: date, dias: int = 10) -> list[float | None]:
    """NDVI medio de la parcela en esas mismas fechas del año, en años anteriores."""
    out = []
    for f in fechas:
        d = date.fromisoformat(f)
        doy_ini = d.timetuple().tm_yday
        vals = []
        for o in obs:
            if o.fecha >= antes_de:
                continue
            doy = o.fecha.timetuple().tm_yday
            if 0 <= (doy - doy_ini) % 366 < dias:
                vals.append(o.ndvi)
        out.append(round(median(vals), 3) if vals else None)
    return out


def tendencia(serie: Sequence[dict], n: int = 3) -> float | None:
    """Cambio de NDVI entre el último compuesto válido y la media de los ``n`` anteriores."""
    validos = [s["ndvi"] for s in serie if s["ndvi"] is not None]
    if len(validos) < n + 1:
        return None
    previos = validos[-(n + 1):-1]
    return round(validos[-1] - sum(previos) / len(previos), 3)


def fase(serie: Sequence[dict]) -> str:
    """Fase aproximada de la campaña a partir de la forma de la curva."""
    validos = [s["ndvi"] for s in serie if s["ndvi"] is not None]
    if len(validos) < 4:
        return "desconocida"
    ultimo, pico = validos[-1], max(validos)
    t = tendencia(serie) or 0.0
    if pico < 0.3:
        return "suelo_o_barbecho"
    if t > 0.03:
        return "crecimiento"
    if ultimo >= 0.9 * pico:
        return "maximo"
    if t < -0.03:
        return "senescencia"
    return "estable"
