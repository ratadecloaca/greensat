"""Base de datos local del motor (un único fichero SQLite).

Tablas:
    recintos     un recinto SIGPAC con cultivo declarado por fila (geometría en WKB, EPSG:4326)
    recintos_rt  índice espacial R*Tree de los recintos (bbox en grados)
    cultivos     código de producto PAC → nombre (FEGA)
    teselas      rásteres de 8 × 8 km ya descargados (índice teselas_rt)
    modelos      red entrenada por provincia × cultivo
    resultados   NDVI medio, potencial y brecha precalculados por recinto
    estado       pasos terminados por provincia (para reanudar)
"""

from __future__ import annotations

import json
import sqlite3
import threading
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterable, Iterator

from ..config import get_settings

ESQUEMA = """
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS recintos (
    id INTEGER PRIMARY KEY,
    ref TEXT UNIQUE NOT NULL,
    provincia INTEGER, municipio INTEGER, agregado INTEGER, zona INTEGER,
    poligono INTEGER, parcela INTEGER, recinto INTEGER,
    producto INTEGER, sistexp TEXT, supcult REAL,
    geom BLOB NOT NULL
);
CREATE INDEX IF NOT EXISTS recintos_prov ON recintos(provincia, producto);
CREATE VIRTUAL TABLE IF NOT EXISTS recintos_rt USING rtree(id, minx, maxx, miny, maxy);
CREATE TABLE IF NOT EXISTS cultivos (codigo INTEGER PRIMARY KEY, nombre TEXT);
CREATE TABLE IF NOT EXISTS teselas (
    id INTEGER PRIMARY KEY, provincia INTEGER, epsg INTEGER,
    x0 REAL, y0 REAL, x1 REAL, y1 REAL, ruta TEXT UNIQUE
);
CREATE VIRTUAL TABLE IF NOT EXISTS teselas_rt USING rtree(id, minx, maxx, miny, maxy);
CREATE TABLE IF NOT EXISTS modelos (
    provincia INTEGER, producto INTEGER, entrenado TEXT, red TEXT, validacion TEXT, meta TEXT,
    PRIMARY KEY (provincia, producto)
);
CREATE TABLE IF NOT EXISTS resultados (
    id INTEGER PRIMARY KEY, provincia INTEGER, n_px INTEGER,
    ndvi_medio REAL, potencial REAL, brecha REAL
);
CREATE TABLE IF NOT EXISTS estado (provincia INTEGER, paso TEXT, fecha TEXT, info TEXT,
                                   PRIMARY KEY (provincia, paso));
"""

_LOCAL = threading.local()


def carpeta() -> Path:
    p = Path(get_settings().motor_dir)
    p.mkdir(parents=True, exist_ok=True)
    return p


class Base:
    """Acceso a la base. Una conexión por hilo (SQLite no comparte conexiones entre hilos)."""

    def __init__(self, ruta: str | Path | None = None):
        self.ruta = Path(ruta) if ruta else carpeta() / "motor.sqlite"
        self.ruta.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()
        with self.con() as c:
            c.executescript(ESQUEMA)

    @contextmanager
    def con(self) -> Iterator[sqlite3.Connection]:
        clave = f"con_{self.ruta}"
        c = getattr(_LOCAL, clave, None)
        if c is None:
            c = sqlite3.connect(self.ruta, timeout=60, check_same_thread=False)
            setattr(_LOCAL, clave, c)
        try:
            yield c
            c.commit()
        except Exception:
            c.rollback()
            raise

    def cerrar(self) -> None:
        """Cierra la conexión de este hilo (para poder borrar una base temporal en Windows)."""
        c = getattr(_LOCAL, f"con_{self.ruta}", None)
        if c is not None:
            c.close()
            delattr(_LOCAL, f"con_{self.ruta}")

    # ------------------------------------------------------------------ estado
    def hecho(self, provincia: int, paso: str) -> dict | None:
        with self.con() as c:
            f = c.execute("SELECT fecha, info FROM estado WHERE provincia=? AND paso=?", (provincia, paso)).fetchone()
        return {"fecha": f[0], **json.loads(f[1] or "{}")} if f else None

    def marcar(self, provincia: int, paso: str, info: dict | None = None) -> None:
        with self._lock, self.con() as c:
            c.execute("INSERT OR REPLACE INTO estado VALUES (?,?,?,?)",
                      (provincia, paso, datetime.now(timezone.utc).isoformat(timespec="seconds"), json.dumps(info or {})))

    def desmarcar(self, provincia: int, desde: str) -> None:
        orden = ["recintos", "teselas", "modelos", "resultados"]
        with self._lock, self.con() as c:
            for p in orden[orden.index(desde):]:
                c.execute("DELETE FROM estado WHERE provincia=? AND paso=?", (provincia, p))

    def borrar_provincia(self, provincia: int) -> None:
        """Vacía todo lo de una provincia (actualización anual: nueva campaña PAC y nuevo verano).
        Los ficheros de teselas viejos se quedan en su carpeta de campaña y se pueden borrar a mano."""
        with self._lock, self.con() as c:
            c.execute("DELETE FROM recintos_rt WHERE id IN (SELECT id FROM recintos WHERE provincia=?)", (provincia,))
            c.execute("DELETE FROM recintos WHERE provincia=?", (provincia,))
            c.execute("DELETE FROM teselas_rt WHERE id IN (SELECT id FROM teselas WHERE provincia=?)", (provincia,))
            c.execute("DELETE FROM teselas WHERE provincia=?", (provincia,))
            c.execute("DELETE FROM modelos WHERE provincia=?", (provincia,))
            c.execute("DELETE FROM resultados WHERE provincia=?", (provincia,))
            c.execute("DELETE FROM estado WHERE provincia=?", (provincia,))
            for sql in ("DELETE FROM muestras WHERE provincia=?", "DELETE FROM zonas_sigpac"):
                try:  # tablas del flujo ligero (pueden no existir aún)
                    c.execute(sql, (provincia,) if "?" in sql else ())
                except sqlite3.OperationalError:
                    pass

    def estado(self) -> dict[int, dict[str, Any]]:
        with self.con() as c:
            filas = c.execute("SELECT provincia, paso, fecha, info FROM estado").fetchall()
        out: dict[int, dict[str, Any]] = {}
        for prov, paso, fecha, info in filas:
            out.setdefault(prov, {})[paso] = {"fecha": fecha, **json.loads(info or "{}")}
        return out

    # ------------------------------------------------------------------ recintos
    def guardar_recintos(self, filas: Iterable[tuple]) -> int:
        """filas: (ref, provincia, municipio, agregado, zona, poligono, parcela, recinto,
        producto, sistexp, supcult, wkb, minx, maxx, miny, maxy)."""
        n = 0
        with self._lock, self.con() as c:
            for f in filas:
                cur = c.execute("INSERT OR IGNORE INTO recintos (ref, provincia, municipio, agregado, zona, poligono,"
                                " parcela, recinto, producto, sistexp, supcult, geom) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
                                f[:12])
                if cur.rowcount:
                    c.execute("INSERT INTO recintos_rt VALUES (?,?,?,?,?)", (cur.lastrowid, *f[12:]))
                    n += 1
        return n

    def guardar_cultivos(self, nombres: dict[int, str]) -> None:
        with self._lock, self.con() as c:
            c.executemany("INSERT OR REPLACE INTO cultivos VALUES (?,?)", nombres.items())

    def nombres_cultivos(self) -> dict[int, str]:
        with self.con() as c:
            return dict(c.execute("SELECT codigo, nombre FROM cultivos").fetchall())

    def recintos_en(self, minx: float, miny: float, maxx: float, maxy: float, provincia: int | None = None,
                    limite: int | None = None) -> list[tuple]:
        """(id, ref, provincia, ..., producto, sistexp, supcult, geom) de los recintos cuyo bbox toca la caja."""
        sql = ("SELECT r.* FROM recintos_rt t JOIN recintos r ON r.id = t.id "
               "WHERE t.maxx >= ? AND t.minx <= ? AND t.maxy >= ? AND t.miny <= ?")
        args: list[Any] = [minx, maxx, miny, maxy]
        if provincia is not None:
            sql += " AND r.provincia = ?"
            args.append(provincia)
        if limite:
            sql += f" LIMIT {int(limite)}"
        with self.con() as c:
            return c.execute(sql, args).fetchall()

    def recinto(self, ref: str) -> tuple | None:
        with self.con() as c:
            return c.execute("SELECT * FROM recintos WHERE ref=?", (ref,)).fetchone()

    def recintos_de_parcela(self, fila: tuple, margen: float = 0.02) -> list[tuple]:
        """Todos los recintos de la misma parcela SIGPAC (prov, mun, agr, zona, pol, parc) que un recinto dado.
        Busca en el índice espacial alrededor del recinto (una parcela no mide más de ~2 km)."""
        from shapely import wkb

        minx, miny, maxx, maxy = wkb.loads(fila[12]).bounds
        with self.con() as c:
            return c.execute(
                "SELECT r.* FROM recintos_rt t JOIN recintos r ON r.id = t.id "
                "WHERE t.maxx >= ? AND t.minx <= ? AND t.maxy >= ? AND t.miny <= ? "
                "AND r.provincia=? AND r.municipio=? AND r.agregado=? AND r.zona=? AND r.poligono=? AND r.parcela=? "
                "ORDER BY r.recinto",
                (minx - margen, maxx + margen, miny - margen, maxy + margen, *fila[2:8])).fetchall()

    def recintos_provincia(self, provincia: int) -> list[tuple]:
        with self.con() as c:
            return c.execute("SELECT id, producto, geom FROM recintos WHERE provincia=?", (provincia,)).fetchall()

    def cuenta_cultivos(self, provincia: int) -> list[tuple[int, int]]:
        with self.con() as c:
            return c.execute("SELECT producto, COUNT(*) n FROM recintos WHERE provincia=? GROUP BY producto "
                             "ORDER BY n DESC", (provincia,)).fetchall()

    # ------------------------------------------------------------------ teselas
    def guardar_tesela(self, provincia: int, epsg: int, caja: tuple[float, float, float, float],
                       ruta: str, bbox4326: tuple[float, float, float, float]) -> None:
        with self._lock, self.con() as c:
            cur = c.execute("INSERT OR IGNORE INTO teselas (provincia, epsg, x0, y0, x1, y1, ruta) VALUES (?,?,?,?,?,?,?)",
                            (provincia, epsg, *caja, ruta))
            if cur.rowcount:
                minx, miny, maxx, maxy = bbox4326
                c.execute("INSERT INTO teselas_rt VALUES (?,?,?,?,?)", (cur.lastrowid, minx, maxx, miny, maxy))

    def teselas_en(self, minx: float, miny: float, maxx: float, maxy: float) -> list[tuple]:
        with self.con() as c:
            return c.execute("SELECT s.* FROM teselas_rt t JOIN teselas s ON s.id = t.id "
                             "WHERE t.maxx >= ? AND t.minx <= ? AND t.maxy >= ? AND t.miny <= ?",
                             (minx, maxx, miny, maxy)).fetchall()

    def teselas_provincia(self, provincia: int) -> list[tuple]:
        with self.con() as c:
            return c.execute("SELECT * FROM teselas WHERE provincia=?", (provincia,)).fetchall()

    # ------------------------------------------------------------------ modelos
    def guardar_modelo(self, provincia: int, producto: int, red: dict, validacion: dict, meta: dict) -> None:
        with self._lock, self.con() as c:
            c.execute("INSERT OR REPLACE INTO modelos VALUES (?,?,?,?,?,?)", (
                provincia, producto, datetime.now(timezone.utc).isoformat(timespec="seconds"),
                json.dumps(red), json.dumps(validacion), json.dumps(meta)))

    def modelo(self, provincia: int, producto: int) -> dict | None:
        with self.con() as c:
            f = c.execute("SELECT entrenado, red, validacion, meta FROM modelos WHERE provincia=? AND producto=?",
                          (provincia, producto)).fetchone()
        if not f:
            return None
        return {"provincia": provincia, "producto": producto, "entrenado": f[0], "red": json.loads(f[1]),
                "validacion": json.loads(f[2]), **json.loads(f[3])}

    def modelos(self, provincia: int | None = None) -> list[dict]:
        sql = "SELECT provincia, producto, entrenado, validacion, meta FROM modelos"
        args: tuple = ()
        if provincia is not None:
            sql += " WHERE provincia=?"
            args = (provincia,)
        with self.con() as c:
            filas = c.execute(sql + " ORDER BY provincia, producto", args).fetchall()
        return [{"provincia": p, "producto": q, "entrenado": e, "cobertura": json.loads(v).get("cobertura"),
                 **{k: m for k, m in json.loads(meta).items() if k != "rangos"}} for p, q, e, v, meta in filas]

    # ------------------------------------------------------------------ resultados
    def guardar_resultados(self, provincia: int, filas: Iterable[tuple]) -> None:
        with self._lock, self.con() as c:
            c.executemany("INSERT OR REPLACE INTO resultados VALUES (?,?,?,?,?,?)",
                          ((i, provincia, n, a, p, b) for i, n, a, p, b in filas))

    def resultados(self, ids: list[int]) -> dict[int, tuple]:
        if not ids:
            return {}
        out = {}
        with self.con() as c:
            for k in range(0, len(ids), 900):
                trozo = ids[k:k + 900]
                q = ",".join("?" * len(trozo))
                for f in c.execute(f"SELECT id, n_px, ndvi_medio, potencial, brecha FROM resultados WHERE id IN ({q})", trozo):
                    out[f[0]] = f[1:]
        return out
