"""Red de un cultivo cuando su provincia no tiene bastantes parcelas para entrenarla.

Se amplía el radio de búsqueda alrededor de la parcela (50 → 100 → 200 → 400 km → toda España, es decir,
todas las provincias ya preparadas) hasta reunir los recintos y píxeles mínimos, se entrena la misma
red de RedNeuronal.pyt con ellos y se guarda en la base para la próxima vez. Si ni con toda España hay
datos, se devuelve None y el resultado lo dice.
"""

from __future__ import annotations

import json
import math
import threading
import time
from datetime import datetime, timezone

import numpy as np
from pyproj import Transformer
from shapely import wkb

from .base import Base
from .red import a_dict, entrenar, hay_torch
from .teselas import ENTRADAS, IDX, leer_geometria
from .zonas import proyectar

RADIOS = [50, 100, 200, 400, None]  # km; None = toda España (todas las provincias preparadas)
MIN_RECINTOS = 30
MIN_PIXELES = 1500
MAX_RECINTOS = 350                  # recintos que se leen para entrenar (repartidos al azar)
MAX_PIXELES = 40000
_lock = threading.Lock()

ESQUEMA = """
CREATE TABLE IF NOT EXISTS modelos_radio (
    producto INTEGER, celda TEXT, radio_km INTEGER, entrenado TEXT, red TEXT, validacion TEXT, meta TEXT,
    PRIMARY KEY (producto, celda));
"""
INDICE = "CREATE INDEX IF NOT EXISTS recintos_producto ON recintos(producto)"


def _celda(lon: float, lat: float) -> str:
    """Celda de ~50 km: parcelas cercanas comparten la misma red ampliada."""
    return f"{round(lon * 2) / 2:.1f}:{round(lat * 2) / 2:.1f}"


def _candidatos(base: Base, producto: int, lon: float, lat: float, radio_km: int | None) -> list[tuple]:
    with base.con() as c:
        if radio_km is None:
            return c.execute("SELECT id, geom FROM recintos WHERE producto=? ORDER BY random() LIMIT ?",
                             (producto, MAX_RECINTOS * 3)).fetchall()
        dy = radio_km / 111.32
        dx = dy / max(0.2, math.cos(math.radians(lat)))
        filas = c.execute("SELECT r.id, r.geom FROM recintos_rt t JOIN recintos r ON r.id = t.id "
                          "WHERE t.maxx >= ? AND t.minx <= ? AND t.maxy >= ? AND t.miny <= ? AND r.producto=?",
                          (lon - dx, lon + dx, lat - dy, lat + dy, producto)).fetchall()
    res = []
    for f in filas:  # círculo, no cuadrado
        x0, y0, x1, y1 = wkb.loads(f[1]).bounds
        d = math.hypot(((x0 + x1) / 2 - lon) * 111.32 * math.cos(math.radians(lat)), ((y0 + y1) / 2 - lat) * 111.32)
        if d <= radio_km:
            res.append(f)
    return res


def _muestras(base: Base, filas: list[tuple], rng: np.random.Generator) -> tuple[np.ndarray, int]:
    from .consulta import interior

    cols = [IDX["ndvi_medio"]] + [IDX[e] for e in ENTRADAS]
    if len(filas) > MAX_RECINTOS:
        filas = [filas[i] for i in rng.choice(len(filas), MAX_RECINTOS, replace=False)]
    por_recinto = max(20, MAX_PIXELES // max(1, len(filas)))
    bloques, usados = [], 0
    trs: dict[int, Transformer] = {}
    for _, g in filas:
        geom = wkb.loads(g)
        teselas = base.teselas_en(*geom.bounds)
        if not teselas:
            continue
        epsg = teselas[0][2]
        tr = trs.setdefault(epsg, Transformer.from_crs(4326, epsg, always_xy=True))
        leido = leer_geometria(teselas, interior(proyectar(geom, tr)))
        if leido is None:
            continue
        arr, validos, _ = leido
        v = arr[cols][:, validos].T
        v = v[np.isfinite(v).all(axis=1)]
        if not len(v):
            continue
        if len(v) > por_recinto:
            v = v[rng.choice(len(v), por_recinto, replace=False)]
        bloques.append(v)
        usados += 1
    return (np.vstack(bloques) if bloques else np.empty((0, len(cols)))), usados


def modelo_ampliado(base: Base, producto: int, lon: float, lat: float, log=lambda m: None) -> dict | None:
    """Red del cultivo con el radio mínimo que tenga datos suficientes (o None si no hay ni en toda España)."""
    with _lock:
        with base.con() as c:
            c.executescript(ESQUEMA)
            try:
                c.execute(INDICE)
            except Exception:  # noqa: BLE001  (base ocupada por el precálculo: se crea otra vez)
                pass
            f = c.execute("SELECT radio_km, entrenado, red, validacion, meta FROM modelos_radio WHERE producto=? AND celda=?",
                          (producto, _celda(lon, lat))).fetchone()
        if f:
            if f[2] is None:
                return {"sin_datos": True, **json.loads(f[4])}
            return {"radio_km": f[0], "entrenado": f[1], "red": json.loads(f[2]), "validacion": json.loads(f[3]), **json.loads(f[4])}

        rng = np.random.default_rng(producto)
        mejor = (0, 0)
        for radio in RADIOS:
            filas = _candidatos(base, producto, lon, lat, radio)
            if len(filas) < MIN_RECINTOS:
                mejor = max(mejor, (len(filas), 0))
                continue
            datos, usados = _muestras(base, filas, rng)
            mejor = max(mejor, (usados, len(datos)))
            if usados < MIN_RECINTOS or len(datos) < MIN_PIXELES:
                continue
            t0 = time.time()
            X, y = datos[:, 1:].astype(np.float64), datos[:, 0].astype(np.float64)
            red, val = entrenar(X, y)
            meta = {"n_recintos": usados, "n_muestras": int(len(datos)), "rangos": np.percentile(X, [10, 90], axis=0).T.round(4).tolist(),
                    "entradas": ENTRADAS, "segundos": round(time.time() - t0, 1), "motor": "pytorch" if hay_torch() else "numpy",
                    "radio_km": radio}
            ahora = datetime.now(timezone.utc).isoformat(timespec="seconds")
            with base.con() as c:
                c.execute("INSERT OR REPLACE INTO modelos_radio VALUES (?,?,?,?,?,?,?)", (
                    producto, _celda(lon, lat), radio, ahora, json.dumps(a_dict(red)), json.dumps(val), json.dumps(meta)))
            log(f"red ampliada cultivo {producto}: radio {radio or 'España'} · {usados} recintos · {len(datos)} px")
            return {"radio_km": radio, "entrenado": ahora, "red": a_dict(red), "validacion": val, **meta}
        meta = {"n_recintos": mejor[0], "n_muestras": mejor[1]}
        with base.con() as c:  # se recuerda que no hay datos (se vuelve a intentar cuando se prepare otra provincia)
            c.execute("INSERT OR REPLACE INTO modelos_radio VALUES (?,?,?,?,?,?,?)",
                      (producto, _celda(lon, lat), -1, datetime.now(timezone.utc).isoformat(timespec="seconds"), None, None, json.dumps(meta)))
        return {"sin_datos": True, **meta}


def olvidar_sin_datos(base: Base) -> None:
    """Al preparar una provincia nueva, los cultivos sin datos pueden tenerlos ya: se vuelve a intentar."""
    with base.con() as c:
        c.executescript(ESQUEMA)
        c.execute("DELETE FROM modelos_radio WHERE red IS NULL")
