"""Paso 2 · Teselas ráster de 8 × 8 km a 10 m con todo lo que necesita la red.

Cada tesela es un GeoTIFF comprimido de 800 × 800 píxeles en la cuadrícula UTM de la provincia,
con estas bandas en enteros de 16 bits (valor guardado = valor real × escala):

    ndvi_medio   media de los veranos (15 jun - 15 sep) desde 2019; cada verano es la mediana de
                 sus pasadas despejadas (Cloud Score+ y SCL)                 → OBJETIVO de la red
    ndvi_cv      coeficiente de variación entre veranos (zona estable o no)
    altitud, pendiente, norte, este   Copernicus DEM GLO-30 (orientación como coseno y seno)
    twi          ln(a / tan β) con el área drenada de MERIT Hydro
    temp, lluvia temperatura media y lluvia anual (WorldClim)

Se calculan en Earth Engine (``computePixels``) y se guardan en disco: después nadie vuelve a
preguntar a Earth Engine por esa zona. Es el equivalente a ``descarga_sentinel.py``,
``descarga_mde.py`` y la herramienta «Covariables» del proyecto de ArcGIS.
"""

from __future__ import annotations

import io
import math
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date
from pathlib import Path
from typing import Any, Callable

import numpy as np
from pyproj import Transformer

from ..config import get_settings
from .base import Base, carpeta

LADO_PX = 800
RES = 10.0
LADO_M = LADO_PX * RES
NODATA = -32768
# (nombre, escala) en el orden de las bandas del fichero
BANDAS: list[tuple[str, float]] = [
    ("ndvi_medio", 10000), ("ndvi_cv", 10000), ("altitud", 1), ("pendiente", 100),
    ("norte", 10000), ("este", 10000), ("twi", 100), ("temp", 100), ("lluvia", 1),
]
ENTRADAS = ["altitud", "pendiente", "norte", "este", "twi", "temp", "lluvia"]   # entradas de la red
IDX = {n: i for i, (n, _) in enumerate(BANDAS)}
ESCALA = np.array([e for _, e in BANDAS], dtype=np.float32)

GAUL2 = "FAO/GAUL_SIMPLIFIED_500m/2015/level2"


def ultimo_verano(hoy: date | None = None) -> int:
    hoy = hoy or date.today()
    return hoy.year if hoy >= date(hoy.year, 9, 16) else hoy.year - 1


# ------------------------------------------------------------------------------ Earth Engine
def imagen(region) -> Any:
    """Imagen de 9 bandas en int16 para la región (ee.Geometry)."""
    import ee

    from ..gee import coleccion

    s = get_settings()
    anos = range(s.motor_ndvi_desde, ultimo_verano() + 1)
    veranos = ee.ImageCollection([coleccion(region, f"{a}-06-15", f"{a}-09-16").select("ndvi").median()
                                  for a in anos])
    media = veranos.mean().rename("ndvi_medio")
    cv = veranos.reduce(ee.Reducer.stdDev()).divide(media.abs().max(0.05)).rename("ndvi_cv")

    dem_col = ee.ImageCollection("COPERNICUS/DEM/GLO30_2024_1").filterBounds(region).select("DEM")
    dem = dem_col.mosaic().setDefaultProjection(dem_col.first().projection()).rename("altitud")
    pendiente = ee.Terrain.slope(dem).rename("pendiente")
    asp = ee.Terrain.aspect(dem).multiply(math.pi / 180)
    tan_b = pendiente.multiply(math.pi / 180).tan().max(0.001)
    twi = ee.Image("MERIT/Hydro/v1_0_1").select("upa").multiply(1e6).divide(90).divide(tan_b).log().rename("twi")
    clima = ee.Image("WORLDCLIM/V1/BIO")
    bandas = {
        "ndvi_medio": media, "ndvi_cv": cv, "altitud": dem, "pendiente": pendiente,
        "norte": asp.cos().rename("norte"), "este": asp.sin().rename("este"), "twi": twi,
        "temp": clima.select("bio01").divide(10).rename("temp"), "lluvia": clima.select("bio12").rename("lluvia"),
    }
    return ee.Image.cat([bandas[n].multiply(e).round().clamp(-32767, 32767).toInt16().rename(n)
                         for n, e in BANDAS]).unmask(NODATA, False)


def geometria_provincia(lon: float, lat: float):
    """Contorno de la provincia que contiene el punto (FAO GAUL), como shapely en EPSG:4326."""
    import ee
    from shapely.geometry import shape

    f = ee.FeatureCollection(GAUL2).filterBounds(ee.Geometry.Point(lon, lat)).first()
    return shape(f.geometry().getInfo())


def descargar_tesela(epsg: int, x0: float, y1: float, ruta: Path, lado_px: int = LADO_PX) -> None:
    import ee
    import rasterio

    lado_m = lado_px * RES
    region = ee.Geometry.Rectangle([x0, y1 - lado_m, x0 + lado_m, y1], f"EPSG:{epsg}", False)
    datos = ee.data.computePixels({
        "expression": imagen(region), "fileFormat": "GEO_TIFF",
        "grid": {"dimensions": {"width": lado_px, "height": lado_px},
                 "affineTransform": {"scaleX": RES, "shearX": 0, "translateX": x0,
                                     "shearY": 0, "scaleY": -RES, "translateY": y1},
                 "crsCode": f"EPSG:{epsg}"},
    })
    with rasterio.MemoryFile(datos) as mem, mem.open() as src:
        arr = src.read()
        perfil = src.profile
    perfil.update(driver="GTiff", compress="deflate", predictor=2, tiled=True, blockxsize=256,
                  blockysize=256, nodata=NODATA, dtype="int16", count=arr.shape[0])
    tmp = ruta.with_suffix(".tmp")
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with rasterio.open(tmp, "w", **perfil) as dst:
        dst.write(arr.astype(np.int16))
        dst.descriptions = tuple(n for n, _ in BANDAS)
    tmp.replace(ruta)


# ------------------------------------------------------------------------------ bajo demanda
LADO_CACHE_PX = 100            # teselas de 1 km: lo justo para las parcelas que se consultan
LADO_CACHE_M = LADO_CACHE_PX * RES


def asegurar(base: Base, provincia: int, bounds4326: tuple[float, float, float, float], hilos: int = 8) -> int:
    """Descarga de Earth Engine (y guarda en caché) las teselas de 1 km que faltan para cubrir una caja.
    Así solo se guarda lo que alguien consulta: unos MB en vez de decenas de GB. Devuelve cuántas bajó."""
    from concurrent.futures import ThreadPoolExecutor

    from .provincias import PROVINCIAS
    from .zonas import epsg_utm

    _, lonp, latp = PROVINCIAS.get(provincia, ("", (bounds4326[0] + bounds4326[2]) / 2, (bounds4326[1] + bounds4326[3]) / 2))
    epsg = epsg_utm(lonp, latp)  # la misma cuadrícula que el precálculo antiguo: se reutilizan sus teselas
    tr = Transformer.from_crs(4326, epsg, always_xy=True)
    minx, miny, maxx, maxy = bounds4326
    xs, ys = tr.transform([minx, maxx, minx, maxx], [miny, miny, maxy, maxy])
    hay = [t for t in base.teselas_en(*bounds4326) if t[2] == epsg]
    faltan = []
    for i in range(math.floor(min(xs) / LADO_CACHE_M), math.floor(max(xs) / LADO_CACHE_M) + 1):
        for j in range(math.floor(min(ys) / LADO_CACHE_M), math.floor(max(ys) / LADO_CACHE_M) + 1):
            x0, y0 = i * LADO_CACHE_M, j * LADO_CACHE_M
            cubierta = any(t[3] <= x0 and t[4] <= y0 and t[5] >= x0 + LADO_CACHE_M and t[6] >= y0 + LADO_CACHE_M for t in hay)
            if not cubierta:
                faltan.append((x0, y0))
    if not faltan:
        return 0
    vuelta = Transformer.from_crs(epsg, 4326, always_xy=True)
    carpeta_cache = carpeta() / "cache" / str(ultimo_verano())

    def una(xy: tuple[float, float]) -> None:
        x0, y0 = xy
        ruta = carpeta_cache / f"{epsg}_{int(x0 // LADO_CACHE_M)}_{int(y0 // LADO_CACHE_M)}.tif"
        if not ruta.exists():
            for intento in range(3):
                try:
                    descargar_tesela(epsg, x0, y0 + LADO_CACHE_M, ruta, LADO_CACHE_PX)
                    break
                except Exception:  # noqa: BLE001
                    if intento == 2:
                        raise
                    time.sleep(2 * (intento + 1))
        lx, ly = vuelta.transform([x0, x0 + LADO_CACHE_M, x0, x0 + LADO_CACHE_M], [y0, y0, y0 + LADO_CACHE_M, y0 + LADO_CACHE_M])
        base.guardar_tesela(provincia, epsg, (x0, y0, x0 + LADO_CACHE_M, y0 + LADO_CACHE_M), str(ruta),
                            (min(lx), min(ly), max(lx), max(ly)))

    with ThreadPoolExecutor(min(hilos, len(faltan))) as ex:
        list(ex.map(una, faltan))
    return len(faltan)


# ------------------------------------------------------------------------------ cuadrícula
def claves_teselas(recintos_bbox: list[tuple[float, float, float, float]], epsg: int) -> set[tuple[int, int]]:
    """Teselas (índices i, j de 8 km) que tocan algún recinto."""
    tr = Transformer.from_crs(4326, epsg, always_xy=True)
    claves: set[tuple[int, int]] = set()
    for minx, miny, maxx, maxy in recintos_bbox:
        xs, ys = tr.transform([minx, maxx, minx, maxx], [miny, miny, maxy, maxy])
        for i in range(int(math.floor(min(xs) / LADO_M)), int(math.floor(max(xs) / LADO_M)) + 1):
            for j in range(int(math.floor(min(ys) / LADO_M)), int(math.floor(max(ys) / LADO_M)) + 1):
                claves.add((i, j))
    return claves


def descargar(provincia: int, epsg: int, base: Base, log: Callable[[str], Any] = print) -> dict:
    from shapely import wkb

    s = get_settings()
    t0 = time.time()
    bboxes = [wkb.loads(g).bounds for _, _, g in base.recintos_provincia(provincia)]
    claves = sorted(claves_teselas(bboxes, epsg))
    hechas = {Path(t[7]).name for t in base.teselas_provincia(provincia)}
    # Una carpeta por campaña: al actualizar el año siguiente no se reutilizan teselas viejas
    dir_prov = carpeta() / "teselas" / str(ultimo_verano()) / f"{provincia:02d}"
    pendientes = [(i, j) for i, j in claves if f"{epsg}_{i}_{j}.tif" not in hechas]
    log(f"   {len(claves)} teselas de 8 km con cultivos · faltan {len(pendientes)}")
    vuelta = Transformer.from_crs(epsg, 4326, always_xy=True)

    def una(ij: tuple[int, int]) -> str | None:
        i, j = ij
        x0, y0 = i * LADO_M, j * LADO_M
        ruta = dir_prov / f"{epsg}_{i}_{j}.tif"
        for intento in range(4):
            try:
                if not ruta.exists():
                    descargar_tesela(epsg, x0, y0 + LADO_M, ruta)
                xs, ys = vuelta.transform([x0, x0 + LADO_M, x0, x0 + LADO_M], [y0, y0, y0 + LADO_M, y0 + LADO_M])
                base.guardar_tesela(provincia, epsg, (x0, y0, x0 + LADO_M, y0 + LADO_M), str(ruta),
                                    (min(xs), min(ys), max(xs), max(ys)))
                return None
            except Exception as e:
                if intento == 3:
                    return f"{ruta.name}: {str(e)[:120]}"
                time.sleep(5 * (intento + 1))
        return None

    errores, hechas_n = [], 0
    with ThreadPoolExecutor(s.motor_hilos_gee) as pool:
        for err in pool.map(una, pendientes):
            hechas_n += 1
            if err:
                errores.append(err)
            if hechas_n % 20 == 0:
                transc = time.time() - t0
                resto = transc / hechas_n * (len(pendientes) - hechas_n)
                log(f"   … {hechas_n}/{len(pendientes)} teselas · {transc / 60:.0f} min · faltan ~{resto / 60:.0f} min")
    for e in errores[:5]:
        log(f"   aviso: {e}")
    return {"teselas": len(claves), "errores": len(errores), "segundos": round(time.time() - t0)}


# ------------------------------------------------------------------------------ lectura
def leer_tesela(ruta: str) -> tuple[np.ndarray, Any]:
    """Tesela completa en valores reales (float32, NaN donde no hay dato) y su transform."""
    import rasterio

    with rasterio.open(ruta) as src:
        arr = src.read().astype(np.float32)
        tr = src.transform
    arr[:, (arr == NODATA).any(axis=0)] = np.nan
    arr /= ESCALA[:, None, None]
    return arr, tr


def leer_geometria(teselas: list[tuple], geom_proj, *, conservar_fuera: bool = False) -> tuple[np.ndarray, np.ndarray, Any] | None:
    """Bandas de la cuadrícula de 10 m que cubre una geometría proyectada, uniendo las teselas
    que toque (todas comparten cuadrícula). Devuelve (bandas, máscara interior, transform).
    ``conservar_fuera`` deja disponibles los valores válidos de las celdas que tocan el borde,
    aunque su centro quede fuera; sirve para dibujarlas recortadas a la geometría."""
    import rasterio
    from rasterio.features import geometry_mask
    from rasterio.transform import from_origin
    from rasterio.windows import from_bounds

    minx, miny, maxx, maxy = geom_proj.bounds
    x0, y1 = math.floor(minx / RES) * RES, math.ceil(maxy / RES) * RES
    ancho = max(1, math.ceil((maxx - x0) / RES))
    alto = max(1, math.ceil((y1 - miny) / RES))
    tr = from_origin(x0, y1, RES, RES)
    out = np.full((len(BANDAS), alto, ancho), NODATA, dtype=np.int16)
    algo = False
    for t in teselas:
        tx0, ty0, tx1, ty1, ruta = t[3], t[4], t[5], t[6], t[7]
        ix0, iy0 = max(x0, tx0), max(y1 - alto * RES, ty0)
        ix1, iy1 = min(x0 + ancho * RES, tx1), min(y1, ty1)
        if ix0 >= ix1 or iy0 >= iy1:
            continue
        with rasterio.open(ruta) as src:
            w = from_bounds(ix0, iy0, ix1, iy1, transform=src.transform).round_offsets().round_lengths()
            datos = src.read(window=w)
        c0, f0 = round((ix0 - x0) / RES), round((y1 - iy1) / RES)
        out[:, f0:f0 + datos.shape[1], c0:c0 + datos.shape[2]] = datos
        algo = True
    if not algo:
        return None
    dentro = ~geometry_mask([geom_proj], out_shape=(alto, ancho), transform=tr)
    if not dentro.any():  # parcela más pequeña que un píxel: se cogen los que toca
        dentro = ~geometry_mask([geom_proj], out_shape=(alto, ancho), transform=tr, all_touched=True)
    arr = out.astype(np.float32)
    datos_validos = ~(out == NODATA).any(axis=0)
    validos = dentro & datos_validos
    arr /= ESCALA[:, None, None]
    arr[:, ~datos_validos] = np.nan
    if not conservar_fuera:
        arr[:, ~validos] = np.nan
    return arr, validos, tr
