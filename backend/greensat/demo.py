"""Datos de DEMOSTRACIÓN (simulados) para enseñar la web sin conexión a Earth Engine.

La geometría y la referencia son REALES (recinto SIGPAC de Aranjuez, Madrid, descargado
de la OGC API del FEGA). Los valores de NDVI, vecinas y meteorología son SIMULADOS con un
modelo fenológico sencillo, y la web los marca siempre como "Datos de demostración".

Uso:  python -m greensat.demo ../frontend/public/demo   (escribe analisis.json y portada.json)
"""

from __future__ import annotations

import json
import math
import random
from datetime import date, timedelta

from shapely.geometry import Point, shape

from .analysis import componer
from .sigpac import Parcela

FECHA_DEMO = date(2026, 6, 20)

# Recinto real: Aranjuez (28-13), polígono 11, parcela 14, recinto 2. Cultivo declarado: producto 4, regadío.
GEOMETRIA = {"type": "Polygon", "coordinates": [[
    [-3.5599701025877954, 40.04484785252275], [-3.560080018681587, 40.04485056909773],
    [-3.5602078393598102, 40.04487322286879], [-3.56029921216811, 40.044935947168526],
    [-3.5603916058922773, 40.04512333635976], [-3.56039668113495, 40.04521473682834],
    [-3.5603263561249587, 40.04534473344876], [-3.5599036374444446, 40.046221208999086],
    [-3.5594670777263984, 40.04706148478383], [-3.5593789235691085, 40.04712664654116],
    [-3.559210397013896, 40.04712405318016], [-3.55916026736261, 40.04715633943491],
    [-3.5546968952758253, 40.04683090699574], [-3.554477243299171, 40.046814870737634],
    [-3.55447641851985, 40.04681481038793], [-3.5544740078843535, 40.04681463436795],
    [-3.554171164675574, 40.04679252458244], [-3.5531006765537367, 40.046714502470316],
    [-3.5541681421611098, 40.046424380476736], [-3.554692445323166, 40.04628196103689],
    [-3.5572526030840037, 40.04558628985427], [-3.5572742292336663, 40.0455804225217],
    [-3.559156774623351, 40.04506891685017], [-3.559506226245685, 40.04497394233787],
    [-3.5599701025877954, 40.04484785252275]]]}

PARCELA = Parcela(
    referencia={"provincia": 28, "municipio": 13, "agregado": 0, "zona": 0,
                "poligono": 11, "parcela": 14, "recinto": 2},
    geometry=GEOMETRIA,
    propiedades={"provincia": 28, "municipio": 13, "agregado": 0, "zona": 0, "poligono": 11,
                 "parcela": 14, "recinto": 2, "parc_producto": 4, "parc_sistexp": "R", "parc_supcult": 76900},
)


def _curva(doy: int, pico: float) -> float:
    """Doble logística de un cultivo de verano en regadío (siembra abril, pico julio-agosto)."""
    sube = 1 / (1 + math.exp(-(doy - 150) / 12))
    baja = 1 / (1 + math.exp((doy - 255) / 10))
    return 0.16 + (pico - 0.16) * sube * baja


def observaciones(rng: random.Random) -> list[dict]:
    obs, d = [], date(2017, 4, 1)
    while d <= FECHA_DEMO:
        if rng.random() > 0.35 or d > FECHA_DEMO - timedelta(days=6):  # ~35 % de pasadas descartadas por nubes
            pico = 0.84 + 0.03 * math.sin(d.year)
            ndvi = _curva(d.timetuple().tm_yday, pico) + rng.gauss(0, 0.02)
            if d > FECHA_DEMO - timedelta(days=120):  # esta campaña va algo por detrás
                ndvi -= 0.06 * (ndvi - 0.16) / (pico - 0.16)
            obs.append({"fecha": d.isoformat(), "ndvi": round(ndvi, 3), "ndmi": round(ndvi * 0.55 - 0.08, 3)})
        d += timedelta(days=5)
    return obs


def pixeles(rng: random.Random, ndvi_medio: float) -> dict:
    """Píxeles de 10 m dentro de la parcela con una zona débil (fallo de riego simulado)."""
    g = shape(GEOMETRIA)
    minx, miny, maxx, maxy = g.bounds
    lat0 = (miny + maxy) / 2
    dx = 10 / (111_320 * math.cos(math.radians(lat0)))
    dy = 10 / 111_320
    debil = (-3.5560, 40.0464)  # centro de la zona débil
    pts = []
    y = miny + dy / 2
    while y < maxy:
        x = minx + dx / 2
        while x < maxx:
            if g.contains(Point(x, y)):
                dist = math.hypot((x - debil[0]) / dx, (y - debil[1]) / dy)  # en píxeles
                caida = 0.30 * math.exp(-(dist / 7) ** 2)
                ondula = 0.035 * math.sin(x / dx * 0.45) * math.cos(y / dy * 0.38)
                v = ndvi_medio + 0.04 + ondula - caida + rng.gauss(0, 0.018)
                v = max(0.12, min(0.92, v))
                pts.append({"lon": round(x, 7), "lat": round(y, 7), "ndvi": round(v, 3),
                            "ndmi": round(v * 0.55 - 0.08 - (0.05 if caida > 0.1 else 0), 3)})
            x += dx
        y += dy
    return {"fecha": (FECHA_DEMO - timedelta(days=2)).isoformat(), "ventana_dias": 20, "pixeles": pts}


def tiempo_demo(rng: random.Random) -> dict:
    dias = []
    for i in range(-30, 7):
        f = FECHA_DEMO + timedelta(days=i)
        lluvia = round(rng.choice([0, 0, 0, 0, 0, 0, 0.4, 2.1, 5.6]), 1)
        dias.append({"fecha": f.isoformat(), "lluvia_mm": lluvia, "tmax": round(31 + rng.gauss(0, 2.5), 1),
                     "tmin": round(15 + rng.gauss(0, 2), 1), "et0_mm": round(6.2 + rng.gauss(0, 0.6), 1)})
    pasado, futuro = dias[:30], dias[30:]
    return {"lluvia_30d_mm": round(sum(x["lluvia_mm"] for x in pasado), 1),
            "lluvia_7d_prevista_mm": round(sum(x["lluvia_mm"] for x in futuro), 1),
            "et0_30d_mm": round(sum(x["et0_mm"] for x in pasado), 1), "dias": dias, "fuente": "Simulado"}


def generar(semilla: int = 7) -> dict:
    rng = random.Random(semilla)
    obs = observaciones(rng)
    doy = FECHA_DEMO.timetuple().tm_yday
    esperado = _curva(doy, 0.85)
    px = pixeles(rng, esperado - 0.06)
    actual = sum(p["ndvi"] for p in px["pixeles"]) / len(px["pixeles"])
    vecinas = [round(esperado - 0.01 + rng.gauss(0, 0.055), 3) for _ in range(26)]
    serie_v = []
    d = FECHA_DEMO - timedelta(days=365)
    while d <= FECHA_DEMO:
        mitad = (d + timedelta(days=5)).timetuple().tm_yday
        serie_v.append(round(_curva(mitad, 0.85) + rng.gauss(0, 0.01), 3) if d <= FECHA_DEMO - timedelta(days=5) else None)
        d += timedelta(days=10)
    r = componer(PARCELA, obs=obs, pixeles=px, ndvi_actual=actual, ndvi_actual_vecinas=vecinas,
                 serie_vecinas=serie_v, tiempo=tiempo_demo(rng), radio_km=3.0, hoy=FECHA_DEMO)
    r["demo"] = True
    r["fuentes"] = [r["fuentes"][0], "Valores de NDVI, vecinas y meteorología SIMULADOS para la demostración"]
    return r


def _escribir(carpeta: str) -> None:
    from pathlib import Path

    d = Path(carpeta)
    d.mkdir(parents=True, exist_ok=True)
    for nombre, datos in (("analisis.json", generar()), ("portada.json", generar_portada())):
        (d / nombre).write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")


# ---------------------------------------------------------------------------------- portada
# Zonas del recorrido de la portada. Geometrías REALES del SIGPAC; NDVI y agricultores FICTICIOS.

def _rejilla(geom: dict) -> list[tuple[float, float, int, int]]:
    """Centros de los píxeles de 10 m dentro de la parcela, con su fila y columna."""
    g = shape(geom)
    minx, miny, maxx, maxy = g.bounds
    lat0 = (miny + maxy) / 2
    dx = 10 / (111_320 * math.cos(math.radians(lat0)))
    dy = 10 / 111_320
    out, j, y = [], 0, miny + dy / 2
    while y < maxy:
        i, x = 0, minx + dx / 2
        while x < maxx:
            if g.contains(Point(x, y)):
                out.append((x, y, i, j))
            x += dx
            i += 1
        y += dy
        j += 1
    return out


def _pixeles_zona(geom: dict, base: float, patron: str, rng: random.Random) -> list[dict]:
    pts = []
    celdas = _rejilla(geom)
    ci = sum(c[2] for c in celdas) / len(celdas)
    cj = sum(c[3] for c in celdas) / len(celdas)
    for x, y, i, j in celdas:
        if patron == "hileras":      # viñedo: calles entre hileras
            v = base + 0.06 * math.cos(i * math.pi) + 0.03 * math.sin(j / 3)
        elif patron == "arboles":    # olivar: copas sobre suelo desnudo
            v = base + 0.07 * math.cos(i * 1.7) * math.cos(j * 1.7) - 0.05 * math.exp(-(((i - ci) / 6) ** 2 + ((j - cj - 4) / 5) ** 2))
        else:                        # cítricos: copa continua, un rodal más débil
            v = base + 0.025 * math.sin(i / 2.5) - 0.14 * math.exp(-(((i - ci - 3) / 3) ** 2 + ((j - cj) / 3) ** 2))
        v = max(0.12, min(0.92, v + rng.gauss(0, 0.02)))
        pts.append({"lon": round(x, 7), "lat": round(y, 7), "ndvi": round(v, 3),
                    "ndmi": round(v * 0.55 - 0.06, 3)})
    return pts


def generar_portada(semilla: int = 11) -> dict:
    from .parcelas_demo import JAEN, RIOJA, VALENCIA

    rng = random.Random(semilla)
    aranjuez = generar()
    zonas = [
        {"id": "aranjuez", "zona": "Vega de Aranjuez (Madrid)", "cultivo": "Cultivo de verano en regadío",
         "referencia": "28 · 13 · 11 · 14 · 2", "producto": 4, "sistema": "R",
         "geometry": GEOMETRIA, "pixeles": aranjuez["pixeles"],
         "agricultor": {"nombre": "Lucía Pérez", "iniciales": "LP",
                        "texto": "Primer riego por aspersión de la campaña. Esta semana toca revisar la esquina norte."}},
        {"id": "valencia", "zona": "La Ribera (Valencia)", "cultivo": "Cítricos",
         "referencia": "46 · 85 · 78 · 210 · 1", "producto": 206, "sistema": "R",
         "geometry": VALENCIA, "pixeles": _pixeles_zona(VALENCIA, 0.67, "copa", rng),
         "agricultor": {"nombre": "Amparo Vidal", "iniciales": "AV",
                        "texto": "Terminado el aclareo. ¿Alguien de la zona ha probado el goteo enterrado?"}},
        {"id": "jaen", "zona": "La Loma (Jaén)", "cultivo": "Olivar",
         "referencia": "23 · 92 · 48 · 504 · 1", "producto": 101, "sistema": "R",
         "geometry": JAEN, "pixeles": _pixeles_zona(JAEN, 0.46, "arboles", rng),
         "agricultor": {"nombre": "Manuel Ortega", "iniciales": "MO",
                        "texto": "Floración muy buena este año. Compartiendo la evolución con la cooperativa."}},
        {"id": "rioja", "zona": "Rioja Alta (La Rioja)", "cultivo": "Viñedo",
         "referencia": "26 · 34 · 35 · 73 · 2", "producto": 102, "sistema": "S",
         "geometry": RIOJA, "pixeles": _pixeles_zona(RIOJA, 0.50, "hileras", rng),
         "agricultor": {"nombre": "Iñaki Sáenz", "iniciales": "IS",
                        "texto": "Brotación algo retrasada en las cepas viejas; comparando con los vecinos."}},
    ]
    for z in zonas:
        c = shape(z["geometry"]).centroid
        z["centroide"] = [round(c.x, 6), round(c.y, 6)]
        z["ndvi"] = round(sum(p["ndvi"] for p in z["pixeles"]) / len(z["pixeles"]), 3)
    return {"fecha": FECHA_DEMO.isoformat(), "zonas": zonas,
            "aviso": "Geometrías reales del SIGPAC (© FEGA, CC BY 4.0). NDVI y agricultores ficticios."}


if __name__ == "__main__":
    import sys

    _escribir(sys.argv[1] if len(sys.argv) > 1 else "../frontend/public/demo")
