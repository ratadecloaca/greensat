"""Entrenamiento ligero: Earth Engine devuelve solo una MUESTRA de píxeles de cada cultivo.

Antes se descargaba la provincia entera (9 bandas a 10 m, cientos de MB) para luego quedarse con
unos miles de píxeles por cultivo. Ahora se hace al revés:

1. Se descargan los recintos SIGPAC de la provincia a una base TEMPORAL (se borra al acabar).
2. Por cada cultivo se eligen hasta 250 recintos repartidos por la provincia, se les quita la franja
   de 10 m del linde (núcleo, como el buffer de -10 m de ArcGIS) y Earth Engine devuelve unos
   píxeles de cada uno con las mismas 9 bandas que usa la app.
3. Se entrena la misma red de RedNeuronal.pyt y se guarda (y se sube a Supabase).
4. Se guarda una muestra pequeña (float16, comprimida) para entrenar redes con radio ampliado
   para cultivos raros de otras provincias.

En disco queda: redes (KB) + muestras (~100 KB por cultivo y provincia).
"""

from __future__ import annotations

import io
import math
import tempfile
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Callable

import numpy as np
from pyproj import Transformer
from shapely import wkb
from shapely.geometry import mapping

from .base import Base
from .red import a_dict, entrenar, hay_torch
from .teselas import BANDAS, ENTRADAS, ESCALA, IDX, NODATA
from .zonas import proyectar

RECINTOS_POR_CULTIVO = 250      # recintos que se muestrean de cada cultivo (repartidos al azar)
OBJETIVO_PIXELES = 30000        # píxeles de entrenamiento por cultivo
MIN_RECINTOS = 30               # para entrenar la red de la provincia
MIN_PIXELES = 1500
GUARDAR_FILAS = 2000            # filas de muestra que se guardan para el radio ampliado
POR_PETICION = 8                # recintos por petición (lotes grandes se quedaban colgados en Earth Engine)
PLAZO_S = 180                   # tiempo máximo de una petición; si se pasa se reintenta
COLS = ["ndvi_medio"] + ENTRADAS

ESQUEMA = """
CREATE TABLE IF NOT EXISTS muestras (
    provincia INTEGER, producto INTEGER, n_recintos INTEGER, n_filas INTEGER, datos BLOB,
    PRIMARY KEY (provincia, producto));
"""


# ------------------------------------------------------------------------------ almacenamiento
def guardar_muestra(base: Base, provincia: int, producto: int, valores: np.ndarray, xy: np.ndarray,
                    rid: np.ndarray) -> None:
    """valores (n, 8) en unidades reales; xy (n, 2) lon/lat del recinto; rid (n,) id del recinto."""
    if len(valores) > GUARDAR_FILAS:
        sel = np.random.default_rng(producto).choice(len(valores), GUARDAR_FILAS, replace=False)
        valores, xy, rid = valores[sel], xy[sel], rid[sel]
    guardar_blob(base, provincia, producto, int(len(np.unique(rid))), int(len(valores)), empaquetar(valores, xy, rid))


def empaquetar(valores: np.ndarray, xy: np.ndarray, rid: np.ndarray) -> bytes:
    """Formato compacto: valores float16 + índice del recinto (uint16) + centro de cada recinto (float32)."""
    unicos, idx = np.unique(rid, return_inverse=True)
    cxy = np.zeros((len(unicos), 2), dtype=np.float32)
    cxy[idx] = xy
    buf = io.BytesIO()
    np.savez_compressed(buf, v=valores.astype(np.float16), i=idx.astype(np.uint16), c=cxy)
    return buf.getvalue()


def desempaquetar(blob: bytes) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """(valores (n, 8), xy (n, 2), recinto (n,)) — el recinto es un índice local a la muestra."""
    d = np.load(io.BytesIO(blob))
    idx = d["i"].astype(np.int64)
    return d["v"].astype(np.float64), d["c"].astype(np.float64)[idx], idx


def guardar_blob(base: Base, provincia: int, producto: int, n_recintos: int, n_filas: int, blob: bytes) -> None:
    with base.con() as c:
        c.executescript(ESQUEMA)
        c.execute("INSERT OR REPLACE INTO muestras VALUES (?,?,?,?,?)", (provincia, producto, n_recintos, n_filas, blob))


def muestras_cultivo(base: Base, producto: int) -> list[tuple[int, np.ndarray, np.ndarray, np.ndarray]]:
    """[(provincia, valores, xy, recinto)] guardadas de un cultivo en todas las provincias."""
    with base.con() as c:
        c.executescript(ESQUEMA)
        filas = c.execute("SELECT provincia, datos FROM muestras WHERE producto=?", (producto,)).fetchall()
    return [(prov, *desempaquetar(blob)) for prov, blob in filas]


def muestras_provincia(base: Base, provincia: int) -> list[tuple]:
    """[(producto, n_recintos, n_filas, blob)] para subirlas a la nube."""
    with base.con() as c:
        c.executescript(ESQUEMA)
        return c.execute("SELECT producto, n_recintos, n_filas, datos FROM muestras WHERE provincia=?",
                         (provincia,)).fetchall()


# ------------------------------------------------------------------------------ Earth Engine
def _elegir(filas: list[tuple], rng: np.random.Generator) -> dict[int, list[tuple]]:
    por_cultivo: dict[int, list[tuple]] = defaultdict(list)
    for f in filas:
        por_cultivo[f[9]].append(f)
    elegidos = {}
    for p, fs in por_cultivo.items():
        if len(fs) > RECINTOS_POR_CULTIVO:
            fs = [fs[i] for i in rng.choice(len(fs), RECINTOS_POR_CULTIVO, replace=False)]
        elegidos[p] = fs
    return elegidos


def _features(elegidos: dict[int, list[tuple]], epsg: int) -> list[dict]:
    """Recintos a muestrear: núcleo (-10 m), simplificado, en EPSG:4326, con su cuota de píxeles."""
    from .consulta import interior

    ida = Transformer.from_crs(4326, epsg, always_xy=True)
    vuelta = Transformer.from_crs(epsg, 4326, always_xy=True)
    feats = []
    for p, fs in elegidos.items():
        k = int(min(250, max(15, math.ceil(OBJETIVO_PIXELES / max(1, len(fs))))))
        for f in fs:
            g4 = wkb.loads(f[12])
            gp = interior(proyectar(g4, ida)).simplify(2)
            if gp.is_empty or gp.area < 100:
                continue
            c = g4.representative_point()
            feats.append({"geom": mapping(proyectar(gp, vuelta)), "p": int(p), "k": k, "r": int(f[0]),
                          "lon": c.x, "lat": c.y})
    return feats


def _pedir(lote: list[dict], epsg: int):
    """Una petición a Earth Engine: muestras de píxeles de un lote de recintos (array: bandas + p + r)."""
    import ee

    from .teselas import imagen

    fc = ee.FeatureCollection([ee.Feature(ee.Geometry(f["geom"]), {"p": f["p"], "k": f["k"], "r": f["r"]}) for f in lote])
    img = imagen(fc.geometry().bounds())

    def una(f):
        f = ee.Feature(f)
        return img.sample(region=f.geometry(), scale=10, projection=f"EPSG:{epsg}", numPixels=ee.Number(f.get("k")),
                          seed=7, tileScale=4, geometries=False).map(lambda s: s.set({"p": f.get("p"), "r": f.get("r")}))

    nombres = [n for n, _ in BANDAS] + ["p", "r"]
    # reduceColumns + getInfo: una lista de filas. (computeFeatures con estas geometrías se quedaba colgado.)
    filas = fc.map(una).flatten().reduceColumns(ee.Reducer.toList(len(nombres)), nombres).get("list").getInfo()
    return np.array(filas, dtype=np.float64).reshape(-1, len(nombres))


def muestrear(filas: list[tuple], epsg: int, log: Callable[[str], Any] = print, hilos: int = 16,
              semilla: int = 0) -> dict[int, tuple[np.ndarray, np.ndarray, np.ndarray]]:
    """{producto: (valores (n, 8), xy (n, 2), rid (n,))} con píxeles válidos del núcleo de los recintos."""
    rng = np.random.default_rng(semilla)
    elegidos = _elegir(filas, rng)
    feats = _features(elegidos, epsg)
    centro = {f["r"]: (f["lon"], f["lat"]) for f in feats}
    # lotes de recintos CERCANOS (caja pequeña → imagen pequeña en Earth Engine)
    feats.sort(key=lambda f: (round(f["lat"] / 0.05), f["lon"] if round(f["lat"] / 0.05) % 2 else -f["lon"]))
    lotes = [feats[i:i + POR_PETICION] for i in range(0, len(feats), POR_PETICION)]
    try:
        import ee

        ee.data.setDeadline(PLAZO_S * 1000)
    except Exception:  # noqa: BLE001
        pass
    log(f"   {len(elegidos)} cultivos · {len(feats)} recintos de muestra · {len(lotes)} peticiones a Earth Engine")
    t0 = time.time()
    partes = []

    def seguro(lote):
        for intento in range(4):
            try:
                return _pedir(lote, epsg)
            except Exception as e:  # noqa: BLE001  (límite de Earth Engine: se reintenta con calma)
                if intento == 3:
                    log(f"   aviso: un lote de {len(lote)} recintos falló ({str(e)[:120]})")
                    return None
                time.sleep(5 * (intento + 1))

    with ThreadPoolExecutor(hilos) as ex:
        for i, df in enumerate(ex.map(seguro, lotes), 1):
            if df is not None and len(df):
                partes.append(df)
            if i % 100 == 0:
                log(f"   . {i}/{len(lotes)} peticiones · {time.time() - t0:.0f} s")
    if not partes:
        return {}
    todo = np.vstack(partes)
    nb = len(BANDAS)
    crudo = todo[:, :nb]
    ok = ~(crudo == NODATA).any(axis=1) & np.isfinite(crudo).all(axis=1)
    reales = crudo[ok] / ESCALA[None, :]
    valores = reales[:, [IDX[c] for c in COLS]]
    prods = todo[ok, nb].astype(int)
    rids = todo[ok, nb + 1].astype(np.int64)
    xy = np.array([centro.get(int(r), (np.nan, np.nan)) for r in rids], dtype=np.float64).reshape(-1, 2)
    out = {}
    for p in np.unique(prods):
        m = prods == p
        out[int(p)] = (valores[m], xy[m], rids[m])
    log(f"   {int(ok.sum())} píxeles válidos en {time.time() - t0:.0f} s")
    return out


# ------------------------------------------------------------------------------ paso del precálculo
def paso_modelos_ligero(base: Base, provincia: int, epsg: int, geom_provincia,
                        log: Callable[[str], Any] = print) -> dict:
    """Recintos (temporal) → muestra de Earth Engine → redes por cultivo + muestras guardadas."""
    from .recintos import descargar

    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        temporal = Base(Path(tmp) / "recintos.sqlite")
        info = descargar(provincia, geom_provincia, temporal, log=log)
        cuenta = dict(temporal.cuenta_cultivos(provincia))
        nombres = temporal.nombres_cultivos()
        if nombres:
            base.guardar_cultivos(nombres)
        filas = _todas(temporal, provincia)
        temporal.cerrar()
        muestras = muestrear(filas, epsg, log=log, semilla=provincia)

    hechos, rng = [], np.random.default_rng(provincia)
    for p in sorted(muestras, key=lambda c: -cuenta.get(c, 0)):
        valores, xy, rid = muestras[p]
        guardar_muestra(base, provincia, p, valores, xy, rid)
        n_rec = len(np.unique(rid))
        if cuenta.get(p, 0) < MIN_RECINTOS or n_rec < MIN_RECINTOS or len(valores) < MIN_PIXELES:
            continue  # cultivo raro aquí: su muestra queda para el radio ampliado
        datos = valores if len(valores) <= 40000 else valores[rng.choice(len(valores), 40000, replace=False)]
        X, y = datos[:, 1:], datos[:, 0]
        t0 = time.time()
        red, val = entrenar(X, y)
        base.guardar_modelo(provincia, p, a_dict(red), val, {
            "n_recintos": n_rec, "n_muestras": int(len(datos)), "rangos": np.percentile(X, [10, 90], axis=0).T.round(4).tolist(),
            "entradas": ENTRADAS, "segundos": round(time.time() - t0, 1), "origen": "muestra_gee"})
        hechos.append(p)
        log(f"   cultivo {p}: {n_rec} recintos · {len(datos)} píxeles · cobertura {val['cobertura']:.3f} · {time.time() - t0:.0f} s")
    return {"modelos": len(hechos), "cultivos_muestreados": len(muestras), "recintos": info.get("recintos"),
            "motor": "pytorch" if hay_torch() else "numpy"}


def _todas(base: Base, provincia: int) -> list[tuple]:
    with base.con() as c:
        return c.execute("SELECT * FROM recintos WHERE provincia=?", (provincia,)).fetchall()
