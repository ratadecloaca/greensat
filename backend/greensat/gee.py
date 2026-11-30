"""Extracción de índices Sentinel-2 con Google Earth Engine.

Este es el único módulo que habla con Earth Engine. Devuelve datos "planos" (listas
y diccionarios) que ``analysis.py`` convierte en indicadores con ``metrics.py``.

Datos:
  - COPERNICUS/S2_SR_HARMONIZED          Sentinel-2 L2A (reflectancia de superficie)
  - GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED  máscara de nubes Cloud Score+
Índices:
  - NDVI = (B8 - B4) / (B8 + B4)        vigor de la vegetación (10 m)
  - NDMI = (B8A - B11) / (B8A + B11)    humedad de la vegetación (20 m)
"""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone
from typing import Any

import ee

from .config import get_settings

S2 = "COPERNICUS/S2_SR_HARMONIZED"
CLOUD_SCORE = "GOOGLE/CLOUD_SCORE_PLUS/V1/S2_HARMONIZED"
SCL_VALIDOS = [4, 5, 7]  # vegetación, suelo, sin clasificar (descarta nubes, sombras, agua, nieve)

_iniciado = False


def iniciar() -> None:
    """Inicializa Earth Engine con cuenta de servicio (producción) o usuario (desarrollo)."""
    global _iniciado
    if _iniciado:
        return
    s = get_settings()
    if s.gee_service_account_key:
        with open(s.gee_service_account_key, encoding="utf-8") as fh:
            email = json.load(fh)["client_email"]
        cred = ee.ServiceAccountCredentials(email, s.gee_service_account_key)
        ee.Initialize(cred, project=s.gee_project)
    else:
        ee.Initialize(project=s.gee_project)
    _iniciado = True


# --------------------------------------------------------------------------- colección
def _preparar(img: ee.Image) -> ee.Image:
    s = get_settings()
    scl = img.select("SCL")
    claro = img.select("cs_cdf").gte(s.cloud_score_threshold).And(
        scl.eq(SCL_VALIDOS[0]).Or(scl.eq(SCL_VALIDOS[1])).Or(scl.eq(SCL_VALIDOS[2])))
    ndvi = img.normalizedDifference(["B8", "B4"]).rename("ndvi")
    ndmi = img.normalizedDifference(["B8A", "B11"]).rename("ndmi")
    return ndvi.addBands(ndmi).updateMask(claro).copyProperties(img, ["system:time_start"])


def coleccion(region: ee.Geometry, inicio: str, fin: str) -> ee.ImageCollection:
    s2 = ee.ImageCollection(S2).filterBounds(region).filterDate(inicio, fin)
    return s2.linkCollection(ee.ImageCollection(CLOUD_SCORE), ["cs_cdf"]).map(_preparar)


def _geom(geojson: dict) -> ee.Geometry:
    return ee.Geometry(geojson)


def _interior(geojson: dict) -> ee.Geometry:
    """Buffer interior para no mezclar píxeles del linde con caminos o parcelas vecinas.
    En parcelas muy pequeñas se usa la geometría completa."""
    g = _geom(geojson)
    s = get_settings()
    dentro = g.buffer(s.inner_buffer_m, 1)
    return ee.Geometry(ee.Algorithms.If(dentro.area(1).gt(400), dentro, g))


# --------------------------------------------------------------------------- consultas
def serie_parcela(geojson: dict) -> list[dict]:
    """Media de NDVI/NDMI de la parcela en cada pasada sin nubes desde 2017.

    Solo se aceptan pasadas con al menos el 60 % de los píxeles despejados.
    """
    s = get_settings()
    zona = _interior(geojson)
    hoy = date.today().isoformat()
    total = ee.Image.constant(1).reduceRegion(ee.Reducer.count(), zona, 10).getNumber("constant")

    def por_imagen(img):
        r = img.reduceRegion(
            reducer=ee.Reducer.mean().combine(ee.Reducer.count(), sharedInputs=True),
            geometry=zona, scale=10, maxPixels=1e8)
        return ee.Feature(None, {
            "t": img.get("system:time_start"),
            "ndvi": r.get("ndvi_mean"), "ndmi": r.get("ndmi_mean"), "n": r.get("ndvi_count"),
        })

    fc = ee.FeatureCollection(coleccion(zona, s.history_start, hoy).map(por_imagen))
    fc = fc.filter(ee.Filter.notNull(["ndvi"])).filter(ee.Filter.gte("n", total.multiply(0.6)))
    filas = fc.reduceColumns(ee.Reducer.toList(3), ["t", "ndvi", "ndmi"]).get("list").getInfo()
    out = []
    for t, ndvi, ndmi in filas:
        out.append({"fecha": datetime.fromtimestamp(t / 1000, tz=timezone.utc).date().isoformat(),
                    "ndvi": ndvi, "ndmi": ndmi})
    out.sort(key=lambda o: o["fecha"])
    return out


def _compuesto_reciente(region: ee.Geometry, dias: int) -> tuple[ee.Image, ee.ImageCollection]:
    hoy = date.today()
    col = coleccion(region, (hoy - timedelta(days=dias)).isoformat(), (hoy + timedelta(days=1)).isoformat())
    proj = ee.ImageCollection(S2).filterBounds(region).first().select("B8").projection()
    return col.median().setDefaultProjection(proj), col


def pixeles(geojson: dict, dias: int = 20) -> dict[str, Any]:
    """Valores de cada píxel de 10 m de la parcela (para las columnas 3D).

    Si en ``dias`` no hay ninguna imagen despejada se amplía la ventana hasta 60 días.
    """
    g = _geom(geojson)
    for ventana in (dias, 40, 60):
        img, col = _compuesto_reciente(g, ventana)
        if col.size().getInfo() == 0:
            continue
        muestras = img.sample(region=g, scale=10, geometries=True, dropNulls=True).getInfo()
        if not muestras.get("features"):
            continue
        ultima = col.aggregate_max("system:time_start").getInfo()
        pts = [{"lon": f["geometry"]["coordinates"][0], "lat": f["geometry"]["coordinates"][1],
                "ndvi": round(f["properties"]["ndvi"], 3),
                "ndmi": round(f["properties"].get("ndmi"), 3) if f["properties"].get("ndmi") is not None else None}
               for f in muestras["features"]]
        return {"fecha": datetime.fromtimestamp(ultima / 1000, tz=timezone.utc).date().isoformat(),
                "ventana_dias": ventana, "pixeles": pts}
    return {"fecha": None, "ventana_dias": 60, "pixeles": []}


def ndvi_vecinas(vecinas: list[dict], dias: int) -> list[float | None]:
    """NDVI medio actual de cada vecina (mismo compuesto temporal que la parcela)."""
    if not vecinas:
        return []
    s = get_settings()
    fc = ee.FeatureCollection([
        ee.Feature(_geom(v["geometry"]).buffer(s.inner_buffer_m, 1), {"i": i}) for i, v in enumerate(vecinas)])
    img, _ = _compuesto_reciente(fc.geometry(), dias)
    res = img.select("ndvi").reduceRegions(fc, ee.Reducer.mean(), 10)
    filas = res.reduceColumns(ee.Reducer.toList(2), ["i", "mean"]).get("list").getInfo()
    valores: list[float | None] = [None] * len(vecinas)
    for i, v in filas:
        valores[int(i)] = v
    return valores


def serie_vecinas(vecinas: list[dict], inicio: date, fin: date, paso: int = 10) -> list[float | None]:
    """Mediana del NDVI de las vecinas en cada periodo de ``paso`` días (línea de la gráfica)."""
    if not vecinas:
        return []
    s = get_settings()
    fc = ee.FeatureCollection([ee.Feature(_geom(v["geometry"]).buffer(s.inner_buffer_m, 1)) for v in vecinas])
    col = coleccion(fc.geometry(), inicio.isoformat(), (fin + timedelta(days=1)).isoformat())
    inicios = []
    d = inicio
    while d <= fin:
        inicios.append(d.isoformat())
        d += timedelta(days=paso)

    def por_periodo(f):
        ini = ee.Date(f)
        sub = col.filterDate(ini, ini.advance(paso, "day")).select("ndvi")
        medias = sub.median().reduceRegions(fc, ee.Reducer.mean(), 10).filter(ee.Filter.notNull(["mean"]))
        # En Earth Engine, un map que devuelve null ELIMINA el elemento de la lista;
        # se usa -999 como "sin dato" para conservar la alineación con las fechas.
        med = ee.Algorithms.If(medias.size().gt(0),
                               medias.reduceColumns(ee.Reducer.median(), ["mean"]).get("median"), -999)
        return ee.Algorithms.If(sub.size().gt(0), med, -999)

    valores = ee.List(inicios).map(por_periodo).getInfo()
    return [None if v is None or v <= -998 else round(v, 3) for v in valores]
