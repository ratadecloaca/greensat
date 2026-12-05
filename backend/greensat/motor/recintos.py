"""Paso 1 · Recintos SIGPAC de toda una provincia, en la base local.

Igual que ``descarga_sigpac.py`` del proyecto de ArcGIS: el servicio OGC API del FEGA tarda
mucho con recuadros grandes y responde en 1-2 s con recuadros de ~3 km, así que la provincia
se pide en muchos recuadros pequeños a la vez (12 hilos). Solo se guardan recintos con cultivo
declarado en la PAC (``cultivo_declarado``), que son los que la red puede comparar.

Si un recinto tiene varias líneas de declaración, se queda la de mayor superficie.
"""

from __future__ import annotations

import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable

import httpx
from shapely import wkb
from shapely.geometry import box, shape

from ..config import get_settings
from .base import Base

URL_CODIGOS = "https://sigpac-hubcloud.es/codigossigpac/cod_producto.json"
POR_PAGINA = 250        # máximo que devuelve el servidor
RECUADRO = 0.03         # grados (~3 km), como en ArcGIS
CAMPOS_REF = ("provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto")


def _cliente() -> httpx.Client:
    return httpx.Client(timeout=60, limits=httpx.Limits(max_connections=32))


def _get(c: httpx.Client, url: str, params: dict | None) -> dict:
    for intento in range(4):
        try:
            r = c.get(url, params=params)
            r.raise_for_status()
            return r.json()
        except Exception:
            if intento == 3:
                raise
            time.sleep(2 * (intento + 1))
    return {}


def paginas_recuadro(c: httpx.Client, caja: tuple[float, float, float, float]) -> list[dict]:
    url = f"{get_settings().sigpac_ogcapi_url}/collections/cultivo_declarado/items"
    base = {"f": "json", "limit": POR_PAGINA, "bbox": "%.6f,%.6f,%.6f,%.6f" % caja}
    datos = _get(c, url, base)
    feats = list(datos.get("features", []))
    total = datos.get("numberMatched")
    if isinstance(total, int):
        for o in range(POR_PAGINA, total, POR_PAGINA):
            feats += _get(c, url, dict(base, offset=o)).get("features", [])
    else:
        while True:
            sig = [l["href"] for l in datos.get("links", []) if l.get("rel") == "next"]
            if not sig or len(datos.get("features", [])) < POR_PAGINA:
                break
            datos = _get(c, sig[0], None)
            feats += datos.get("features", [])
    return feats


def recuadros(geom_provincia) -> list[tuple[float, float, float, float]]:
    minx, miny, maxx, maxy = geom_provincia.bounds
    cajas = []
    x = minx
    while x < maxx:
        y = miny
        while y < maxy:
            c = (x, y, min(x + RECUADRO, maxx), min(y + RECUADRO, maxy))
            if geom_provincia.intersects(box(*c)):
                cajas.append(c)
            y += RECUADRO
        x += RECUADRO
    return cajas


def fila(f: dict) -> tuple | None:
    """Feature de cultivo_declarado → fila de la tabla recintos (o None si no vale)."""
    p = f.get("properties") or {}
    if p.get("parc_producto") is None or not f.get("geometry"):
        return None
    try:
        g = shape(f["geometry"])
    except Exception:
        return None
    if g.is_empty or g.area == 0:
        return None
    if not g.is_valid:
        g = g.buffer(0)
    ref = ":".join(str(p.get(k, 0) or 0) for k in CAMPOS_REF)
    minx, miny, maxx, maxy = g.bounds
    return (ref, *(int(p.get(k, 0) or 0) for k in CAMPOS_REF), int(p["parc_producto"]),
            p.get("parc_sistexp"), float(p.get("parc_supcult") or 0), wkb.dumps(g), minx, maxx, miny, maxy)


def nombres_cultivos() -> dict[int, str]:
    with _cliente() as c:
        datos = _get(c, URL_CODIGOS, None)
    return {int(x["codigo"]): str(x["descripcion"]).strip().capitalize() for x in datos.get("codigos", [])}


def descargar(provincia: int, geom_provincia, base: Base, log: Callable[[str], Any] = print) -> dict:
    s = get_settings()
    t0 = time.time()
    if not base.nombres_cultivos():
        try:
            base.guardar_cultivos(nombres_cultivos())
        except Exception as e:  # los nombres son un extra: sin ellos se muestra el código
            log(f"   aviso: no se pudieron leer los nombres de cultivos ({e})")

    cajas = recuadros(geom_provincia)
    log(f"   {len(cajas)} recuadros de ~3 km")
    mejores: dict[str, tuple] = {}
    hechos = 0
    with _cliente() as c, ThreadPoolExecutor(s.motor_hilos_sigpac) as pool:
        for feats in pool.map(lambda caja: paginas_recuadro(c, caja), cajas):
            for f in feats:
                if (f.get("properties") or {}).get("provincia") != provincia:
                    continue
                r = fila(f)
                if r and (r[0] not in mejores or r[10] > mejores[r[0]][10]):
                    mejores[r[0]] = r
            hechos += 1
            if hechos % 200 == 0:
                log(f"   … {hechos}/{len(cajas)} recuadros · {len(mejores)} recintos · {time.time() - t0:.0f} s")
    n = base.guardar_recintos(mejores.values())
    return {"recintos": len(mejores), "nuevos": n, "recuadros": len(cajas), "segundos": round(time.time() - t0)}


# ------------------------------------------------------------------------------ bajo demanda
CELDA = 0.01   # grados (~1 km): los recintos se piden al SIGPAC por celdas de la zona que se mira
_lock_zonas = __import__("threading").Lock()


def asegurar_zona(base: Base, minx: float, miny: float, maxx: float, maxy: float) -> int:
    """Descarga del SIGPAC (OGC API del FEGA) los recintos con cultivo declarado de las celdas de ~1 km
    que cubren la caja y aún no estén en la caché local. Devuelve cuántas celdas ha descargado."""
    import math

    with base.con() as c:
        c.execute("CREATE TABLE IF NOT EXISTS zonas_sigpac (clave TEXT PRIMARY KEY, fecha TEXT)")
    claves = [(i, j) for i in range(math.floor(minx / CELDA), math.floor(maxx / CELDA) + 1)
              for j in range(math.floor(miny / CELDA), math.floor(maxy / CELDA) + 1)]
    with base.con() as c:
        hechas = {r[0] for r in c.execute("SELECT clave FROM zonas_sigpac")} if len(claves) > 200 else {
            r[0] for r in c.execute(f"SELECT clave FROM zonas_sigpac WHERE clave IN ({','.join('?' * len(claves))})",
                                    [f"{i}:{j}" for i, j in claves])}
    faltan = [(i, j) for i, j in claves if f"{i}:{j}" not in hechas]
    if not faltan:
        return 0
    if not base.nombres_cultivos():
        try:
            base.guardar_cultivos(nombres_cultivos())
        except Exception:  # noqa: BLE001  (los nombres son un extra)
            pass
    mejores: dict[str, tuple] = {}
    with _cliente() as cli, ThreadPoolExecutor(min(12, len(faltan))) as pool:
        cajas = [(i * CELDA, j * CELDA, (i + 1) * CELDA, (j + 1) * CELDA) for i, j in faltan]
        for feats in pool.map(lambda caja: paginas_recuadro(cli, caja), cajas):
            for f in feats:
                r = fila(f)
                if r and (r[0] not in mejores or r[10] > mejores[r[0]][10]):
                    mejores[r[0]] = r
    with _lock_zonas:
        base.guardar_recintos(mejores.values())
        with base.con() as c:
            ahora = time.strftime("%Y-%m-%d")
            c.executemany("INSERT OR REPLACE INTO zonas_sigpac VALUES (?,?)", [(f"{i}:{j}", ahora) for i, j in faltan])
    return len(faltan)
