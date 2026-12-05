"""Parcelas del Catastro (servicio INSPIRE WFS de la D.G. del Catastro) cruzadas con el SIGPAC.

Las parcelas se piden por teselas de 500 m y se guardan en datos_motor/catastro.sqlite: la primera vez
que se ve una zona tarda unos segundos; después sale al instante. Cada parcela se clasifica así:

* ``urbano``: referencia catastral urbana (la 6.ª posición es un número, no la letra del sector rústico).
* ``declarado``: rústica con recintos SIGPAC de cultivo declarado dentro (se puede analizar).
* ``sin_declarar``: rústica sin ningún cultivo declarado en el SIGPAC (pastos, monte, erial, no declarada…).
"""

from __future__ import annotations

import math
import sqlite3
import threading
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Callable

import httpx
from pyproj import Transformer
from shapely import STRtree, wkb
from shapely.geometry import MultiPolygon, Polygon, mapping

from .base import Base, carpeta
from .zonas import proyectar

WFS = "https://ovc.catastro.meh.es/INSPIRE/wfsCP.aspx"
LADO = 500.0  # metros de cada tesela de descarga
NS = {"gml": "http://www.opengis.net/gml/3.2", "cp": "http://inspire.ec.europa.eu/schemas/cp/4.0"}
_lock = threading.Lock()

ESQUEMA = """
CREATE TABLE IF NOT EXISTS cat_teselas (clave TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS cat_parcelas (id INTEGER PRIMARY KEY, refcat TEXT UNIQUE, area REAL, geom BLOB);
CREATE VIRTUAL TABLE IF NOT EXISTS cat_rt USING rtree(id, minx, maxx, miny, maxy);
"""


def epsg_catastro(lon: float, lat: float) -> int:
    if lat < 31:
        return 25828  # Canarias
    return 25800 + min(31, max(29, int((lon + 180) // 6) + 1))


def tipo(refcat: str) -> str:
    """Rústica: 5 cifras (prov+mun), la letra del sector y polígono/parcela (p. ej. 23035A00500109)."""
    return "rustica" if len(refcat) == 14 and refcat[5].isalpha() and refcat[6:].isdigit() else "urbana"


class Catastro:
    def __init__(self, ruta: str | Path | None = None, descargar: Callable[[str], bytes] | None = None):
        self.ruta = Path(ruta) if ruta else carpeta() / "catastro.sqlite"
        self._local = threading.local()
        self._descargar = descargar or _descargar
        with self.con() as c:
            c.executescript(ESQUEMA)

    def con(self) -> sqlite3.Connection:
        c = getattr(self._local, "c", None)
        if c is None:
            c = sqlite3.connect(self.ruta, timeout=30, check_same_thread=False)
            c.execute("PRAGMA journal_mode=WAL")
            self._local.c = c
        return c

    # ------------------------------------------------------------------ descarga
    def _claves(self, oeste: float, sur: float, este: float, norte: float) -> list[tuple[str, int, float, float]]:
        epsg = epsg_catastro((oeste + este) / 2, (sur + norte) / 2)
        tr = Transformer.from_crs(4326, epsg, always_xy=True)
        xs, ys = tr.transform([oeste, este, oeste, este], [sur, sur, norte, norte])
        i0, i1 = math.floor(min(xs) / LADO), math.floor(max(xs) / LADO)
        j0, j1 = math.floor(min(ys) / LADO), math.floor(max(ys) / LADO)
        return [(f"{epsg}:{i}:{j}", epsg, i * LADO, j * LADO) for i in range(i0, i1 + 1) for j in range(j0, j1 + 1)]

    def asegurar(self, oeste: float, sur: float, este: float, norte: float, hilos: int = 8) -> int:
        """Descarga las teselas de la caja que aún no estén en la caché. Devuelve cuántas ha bajado."""
        claves = self._claves(oeste, sur, este, norte)
        with self.con() as c:
            hechas = {r[0] for r in c.execute(
                f"SELECT clave FROM cat_teselas WHERE clave IN ({','.join('?' * len(claves))})", [k[0] for k in claves])}
        faltan = [k for k in claves if k[0] not in hechas]
        if not faltan:
            return 0

        def una(k: tuple[str, int, float, float]):
            clave, epsg, x0, y0 = k
            url = (f"{WFS}?service=WFS&version=2.0.0&request=GetFeature&typeNames=CP:CadastralParcel"
                   f"&srsName=EPSG::{epsg}&bbox={x0},{y0},{x0 + LADO},{y0 + LADO},EPSG::{epsg}")
            return clave, epsg, leer_gml(self._descargar(url))

        with ThreadPoolExecutor(min(hilos, len(faltan))) as ex:
            for clave, epsg, parcelas in ex.map(una, faltan):
                self._guardar(parcelas, epsg, clave)
        return len(faltan)

    def _guardar(self, parcelas: list[tuple[str, float, Any]], epsg: int, clave: str | None) -> None:
        vuelta = Transformer.from_crs(epsg, 4326, always_xy=True)
        with _lock, self.con() as c:
            for ref, area, g in parcelas:
                g4 = proyectar(g, vuelta).simplify(0.000004)
                cur = c.execute("INSERT OR IGNORE INTO cat_parcelas (refcat, area, geom) VALUES (?,?,?)", (ref, area, g4.wkb))
                if cur.rowcount:
                    x0, y0, x1, y1 = g4.bounds
                    c.execute("INSERT INTO cat_rt VALUES (?,?,?,?,?)", (cur.lastrowid, x0, x1, y0, y1))
            if clave:
                c.execute("INSERT OR IGNORE INTO cat_teselas VALUES (?)", (clave,))

    def por_referencia(self, refcat: str) -> tuple | None:
        refcat = refcat.strip().upper()[:14]
        with self.con() as c:
            f = c.execute("SELECT * FROM cat_parcelas WHERE refcat=?", (refcat,)).fetchone()
        if f:
            return f
        for parametro in ("STOREDQUERIE_ID", "STOREDQUERY_ID"):  # el Catastro usa la primera (sic)
            for epsg in (25830, 25829, 25831, 25828):
                url = f"{WFS}?service=WFS&version=2.0.0&request=GetFeature&{parametro}=GetParcel&refcat={refcat}&srsName=EPSG::{epsg}"
                try:
                    ps = leer_gml(self._descargar(url))
                except Exception:  # noqa: BLE001
                    continue
                if ps:
                    self._guardar(ps, epsg, None)
                    with self.con() as c:
                        return c.execute("SELECT * FROM cat_parcelas WHERE refcat=?", (refcat,)).fetchone()
                break
        return None

    def en(self, oeste: float, sur: float, este: float, norte: float) -> list[tuple]:
        with self.con() as c:
            return c.execute("SELECT p.* FROM cat_rt t JOIN cat_parcelas p ON p.id = t.id "
                             "WHERE t.maxx >= ? AND t.minx <= ? AND t.maxy >= ? AND t.miny <= ?",
                             (oeste, este, sur, norte)).fetchall()


def _descargar(url: str) -> bytes:
    for intento in range(3):
        try:
            r = httpx.get(url, timeout=90)
            r.raise_for_status()
            return r.content
        except httpx.HTTPError:
            if intento == 2:
                raise
    return b""


def _anillo(pos: str) -> list[tuple[float, float]]:
    v = [float(x) for x in pos.split()]
    return list(zip(v[0::2], v[1::2]))


def leer_gml(datos: bytes) -> list[tuple[str, float, Any]]:
    """(refcat, área m², geometría proyectada) de cada cp:CadastralParcel de una respuesta WFS."""
    if not datos:
        return []
    raiz = ET.fromstring(datos)
    res = []
    for p in raiz.iter(f"{{{NS['cp']}}}CadastralParcel"):
        ref = p.findtext("cp:nationalCadastralReference", default="", namespaces=NS).strip()
        try:
            area = float(p.findtext("cp:areaValue", default="0", namespaces=NS))
        except ValueError:
            area = 0.0
        pols = []
        for parche in p.iter(f"{{{NS['gml']}}}PolygonPatch"):
            ext = parche.find("gml:exterior//gml:posList", NS)
            if ext is None or not ext.text:
                continue
            huecos = [_anillo(i.text) for i in parche.findall("gml:interior//gml:posList", NS) if i.text]
            pol = Polygon(_anillo(ext.text), huecos)
            if not pol.is_valid:
                pol = pol.buffer(0)
            if not pol.is_empty:
                pols.extend(pol.geoms if hasattr(pol, "geoms") else [pol])
        if ref and pols:
            res.append((ref, area, pols[0] if len(pols) == 1 else MultiPolygon(pols)))
    return res


# ---------------------------------------------------------------------- cruce con el SIGPAC
def _cruce(base: Base, filas: list[tuple]) -> dict[int, list[tuple]]:
    """Recintos SIGPAC con cultivo declarado que caen dentro de cada parcela catastral.
    Los recintos de la zona se piden al SIGPAC la primera vez (y quedan en caché)."""
    if not filas:
        return {}
    geoms = [wkb.loads(f[3]) for f in filas]
    x0 = min(g.bounds[0] for g in geoms); y0 = min(g.bounds[1] for g in geoms)
    x1 = max(g.bounds[2] for g in geoms); y1 = max(g.bounds[3] for g in geoms)
    try:
        from .recintos import asegurar_zona

        asegurar_zona(base, x0, y0, x1, y1)
    except Exception:  # noqa: BLE001  (SIGPAC caído: se usa lo que haya en caché)
        pass
    arbol = STRtree(geoms)
    res: dict[int, list[tuple]] = {}
    for r in base.recintos_en(x0, y0, x1, y1):
        pt = wkb.loads(r[12]).representative_point()
        for i in arbol.query(pt, predicate="within"):
            res.setdefault(int(i), []).append(r)
            break
    return res


def feature(fila: tuple, recintos: list[tuple], cultivos: dict[int, str]) -> dict:
    ref = fila[1]
    t = tipo(ref)
    nombres = sorted({cultivos.get(r[9], f"Cultivo {r[9]}") for r in recintos})
    estado = "urbano" if t == "urbana" and not recintos else "declarado" if recintos else "sin_declarar"
    g = wkb.loads(fila[3])
    return {"type": "Feature", "geometry": mapping(g), "properties": {
        "refcat": ref, "tipo": t, "area_m2": round(fila[2] or g.area, 1), "estado": estado,
        "cultivos": nombres, "recintos": [r[1] for r in recintos],
        "productos": sorted({r[9] for r in recintos}),
        "centro": [round(c, 6) for c in g.representative_point().coords[0]]}}


def parcelas_vista(cat: Catastro, base: Base, oeste: float, sur: float, este: float, norte: float) -> dict:
    nuevas = cat.asegurar(oeste, sur, este, norte)
    filas = cat.en(oeste, sur, este, norte)
    cruce = _cruce(base, filas)
    cult = base.nombres_cultivos()
    return {"type": "FeatureCollection", "descargadas": nuevas,
            "features": [feature(f, cruce.get(i, []), cult) for i, f in enumerate(filas)]}


def parcela_punto(cat: Catastro, base: Base, lon: float, lat: float) -> dict | None:
    from shapely.geometry import Point

    d = 0.0005
    cat.asegurar(lon - d, lat - d, lon + d, lat + d)
    p = Point(lon, lat)
    for f in cat.en(lon, lat, lon, lat):
        if wkb.loads(f[3]).contains(p):
            return feature(f, _cruce(base, [f]).get(0, []), base.nombres_cultivos())
    return None


def parcela_referencia(cat: Catastro, base: Base, refcat: str) -> dict | None:
    f = cat.por_referencia(refcat)
    return feature(f, _cruce(base, [f]).get(0, []), base.nombres_cultivos()) if f else None
