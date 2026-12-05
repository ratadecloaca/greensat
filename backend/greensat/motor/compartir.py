"""Compartir los datos ya preparados entre ordenadores (sin volver a descargar ni a entrenar).

Exportar (en el ordenador que ha preparado las provincias):
    python -m greensat.motor.compartir exportar            # todas las provincias terminadas
    python -m greensat.motor.compartir exportar 28 1       # solo Madrid y Álava

Crea datos_compartir/greensat-datos-AAAA-MM-DD-<provincias>.zip con la base (solo esas provincias)
y sus teselas. Se puede hacer mientras Entrenar_Espana.bat sigue trabajando.

Importar (en el ordenador de un compañero, con el zip descargado):
    python -m greensat.motor.compartir importar ruta\\al\\zip

Añade esas provincias a su datos_motor (si ya tenía alguna, se sustituye por la del zip).
"""

from __future__ import annotations

import argparse
import shutil
import sqlite3
import sys
import tempfile
import zipfile
from datetime import date
from pathlib import Path

from .base import ESQUEMA, Base, carpeta
from .provincias import nombre

TABLAS_PROVINCIA = ("recintos", "teselas", "modelos", "resultados", "estado")


def _relativa(ruta: str | Path) -> Path:
    """teselas/<año>/<prov>/<archivo>.tif, venga la ruta de Windows o de Linux."""
    partes = Path(str(ruta).replace("\\", "/")).parts
    return Path(*partes[partes.index("teselas"):]) if "teselas" in partes else Path("teselas", "otras", partes[-1])


def _terminadas(base: Base) -> list[int]:
    return sorted(p for p, pasos in base.estado().items() if "resultados" in pasos)


def _copiar(src: sqlite3.Connection, dst: sqlite3.Connection, provincias: list[int]) -> None:
    marcas = ",".join("?" * len(provincias))
    for tabla in TABLAS_PROVINCIA:
        cols = [r[1] for r in src.execute(f"PRAGMA table_info({tabla})")]
        filas = src.execute(f"SELECT {','.join(cols)} FROM {tabla} WHERE provincia IN ({marcas})", provincias)
        dst.executemany(f"INSERT OR REPLACE INTO {tabla} ({','.join(cols)}) VALUES ({','.join('?' * len(cols))})", filas)
    for tabla, padre in (("recintos_rt", "recintos"), ("teselas_rt", "teselas")):
        filas = src.execute(f"SELECT t.id, t.minx, t.maxx, t.miny, t.maxy FROM {tabla} t JOIN {padre} p ON p.id = t.id "
                            f"WHERE p.provincia IN ({marcas})", provincias)
        dst.executemany(f"INSERT OR REPLACE INTO {tabla} VALUES (?,?,?,?,?)", filas)
    dst.executemany("INSERT OR REPLACE INTO cultivos VALUES (?,?)", src.execute("SELECT codigo, nombre FROM cultivos"))


def exportar(provincias: list[int] | None = None, destino: Path | None = None) -> Path:
    base = Base()
    provincias = provincias or _terminadas(base)
    sin_terminar = [p for p in provincias if not base.hecho(p, "resultados")]
    if sin_terminar:
        raise SystemExit(f"Estas provincias no están terminadas: {', '.join(nombre(p) for p in sin_terminar)}")
    if not provincias:
        raise SystemExit("No hay ninguna provincia terminada todavía.")
    destino = destino or Path("datos_compartir")
    destino.mkdir(parents=True, exist_ok=True)
    nombre_zip = destino / f"greensat-datos-{date.today().isoformat()}-{'-'.join(f'{p:02d}' for p in provincias)}.zip"
    with tempfile.TemporaryDirectory() as tmp:
        db = Path(tmp) / "motor.sqlite"
        dst = sqlite3.connect(db)
        dst.executescript(ESQUEMA.replace("PRAGMA journal_mode=WAL;", ""))
        src = sqlite3.connect(f"file:{base.ruta}?mode=ro", uri=True, timeout=60)  # lectura: no estorba al precálculo
        _copiar(src, dst, provincias)
        dst.commit()
        teselas = [Path(r[0]) for r in src.execute(
            f"SELECT ruta FROM teselas WHERE provincia IN ({','.join('?' * len(provincias))})", provincias)]
        src.close()
        dst.execute("VACUUM")
        dst.close()
        print(f"Base: {db.stat().st_size / 1e6:.0f} MB · {len(teselas)} teselas")
        with zipfile.ZipFile(nombre_zip, "w") as z:
            z.write(db, "motor.sqlite", compress_type=zipfile.ZIP_DEFLATED)
            for i, t in enumerate(teselas, 1):
                ruta = t if t.is_absolute() else Path.cwd() / t
                z.write(ruta, _relativa(t).as_posix(), compress_type=zipfile.ZIP_STORED)  # ya van comprimidas
                if i % 100 == 0:
                    print(f"   {i}/{len(teselas)} teselas")
    print(f"Listo: {nombre_zip} ({nombre_zip.stat().st_size / 1e9:.2f} GB) · {', '.join(nombre(p) for p in provincias)}")
    return nombre_zip


def importar(zip_path: Path) -> list[int]:
    base = Base()
    raiz = carpeta()
    with tempfile.TemporaryDirectory() as tmp, zipfile.ZipFile(zip_path) as z:
        z.extract("motor.sqlite", tmp)
        src = sqlite3.connect(Path(tmp) / "motor.sqlite")
        provincias = sorted({r[0] for r in src.execute("SELECT DISTINCT provincia FROM estado")})
        print(f"Provincias en el zip: {', '.join(nombre(p) for p in provincias)}")
        for p in provincias:
            if base.estado().get(p):
                base.borrar_provincia(p)
        for nombre_f in z.namelist():
            if nombre_f.startswith("teselas/"):
                z.extract(nombre_f, raiz)
        # Las rutas de las teselas se guardan como en este ordenador (relativas a la carpeta del backend)
        filas = src.execute("SELECT id, ruta FROM teselas").fetchall()
        for id_, ruta in filas:
            src.execute("UPDATE teselas SET ruta=? WHERE id=?", (str(raiz / _relativa(ruta)), id_))
        src.commit()
        with base.con() as dst:
            _copiar(src, dst, provincias)
        src.close()
    print(f"Importadas: {', '.join(nombre(p) for p in provincias)}. Ya puedes usar GreenSat con ellas.")
    return provincias


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="orden", required=True)
    e = sub.add_parser("exportar")
    e.add_argument("provincias", nargs="*", type=int)
    i = sub.add_parser("importar")
    i.add_argument("zip", type=Path)
    a = ap.parse_args(argv)
    if a.orden == "exportar":
        exportar(a.provincias or None)
    else:
        importar(a.zip)
    return 0


if __name__ == "__main__":
    sys.exit(main())
