"""Red de un cultivo cuando su provincia no tiene bastantes parcelas para entrenarla.

Se amplía el radio de búsqueda alrededor de la parcela (50 → 100 → 200 → 400 km → toda España, es decir,
todas las provincias entrenadas) hasta reunir los recintos y píxeles mínimos
en las MUESTRAS guardadas al entrenar cada provincia (sin descargar nada más), se entrena la misma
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

from .base import Base
from .red import a_dict, entrenar, hay_torch
from .teselas import ENTRADAS

RADIOS = [50, 100, 200, 400, None]  # km; None = toda España (todas las provincias preparadas)
MIN_RECINTOS = 30
MIN_PIXELES = 1500
MAX_PIXELES = 40000
_lock = threading.Lock()

ESQUEMA = """
CREATE TABLE IF NOT EXISTS modelos_radio (
    producto INTEGER, celda TEXT, radio_km INTEGER, entrenado TEXT, red TEXT, validacion TEXT, meta TEXT,
    PRIMARY KEY (producto, celda));
"""


def _celda(lon: float, lat: float) -> str:
    """Celda de ~50 km: parcelas cercanas comparten la misma red ampliada."""
    return f"{round(lon * 2) / 2:.1f}:{round(lat * 2) / 2:.1f}"


def _filas_radio(muestras: list[tuple], lon: float, lat: float, radio_km: int | None) -> tuple[np.ndarray, int]:
    """Filas de muestra (ndvi + entradas) de recintos a menos de radio_km, y cuántos recintos son."""
    bloques, n_rec = [], 0
    kx = 111.32 * math.cos(math.radians(lat))
    for prov, v, xy, rec in muestras:
        if radio_km is None:
            sel = np.ones(len(v), dtype=bool)
        else:
            d = np.hypot((xy[:, 0] - lon) * kx, (xy[:, 1] - lat) * 111.32)
            sel = d <= radio_km
        if sel.any():
            bloques.append(v[sel])
            n_rec += len(np.unique(rec[sel]))
    return (np.vstack(bloques) if bloques else np.empty((0, 1 + len(ENTRADAS)))), n_rec


def modelo_ampliado(base: Base, producto: int, lon: float, lat: float, log=lambda m: None) -> dict | None:
    """Red del cultivo con el radio mínimo que tenga datos suficientes (o None si no hay ni en toda España)."""
    with _lock:
        with base.con() as c:
            c.executescript(ESQUEMA)
            f = c.execute("SELECT radio_km, entrenado, red, validacion, meta FROM modelos_radio WHERE producto=? AND celda=?",
                          (producto, _celda(lon, lat))).fetchone()
        if f:
            if f[2] is None:
                return {"sin_datos": True, **json.loads(f[4])}
            return {"radio_km": f[0], "entrenado": f[1], "red": json.loads(f[2]), "validacion": json.loads(f[3]), **json.loads(f[4])}

        from .muestras import muestras_cultivo
        from .nube import bajar_muestras

        try:  # las muestras de las provincias que entrenaron otros ordenadores
            bajar_muestras(base, producto)
        except Exception:  # noqa: BLE001  (sin red: con las locales)
            pass
        muestras = muestras_cultivo(base, producto)
        rng = np.random.default_rng(producto)
        mejor = (0, 0)
        for radio in RADIOS:
            datos, usados = _filas_radio(muestras, lon, lat, radio)
            if len(datos) > MAX_PIXELES:
                datos = datos[rng.choice(len(datos), MAX_PIXELES, replace=False)]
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
