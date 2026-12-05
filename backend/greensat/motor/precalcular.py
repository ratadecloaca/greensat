"""Entrena las redes de cada provincia (una vez al año).

Flujo ligero (por defecto): los recintos SIGPAC se bajan a una base temporal, Earth Engine devuelve
solo una muestra de píxeles de cada cultivo (miles de filas, no la provincia entera) y se entrena la red
de RedNeuronal.pyt. En disco quedan las redes y una muestra pequeña por cultivo: unos MB para toda
España, en vez de decenas de GB. La app pide los píxeles de cada parcela al calcular.

    python -m greensat.motor.precalcular 28 23            # Madrid y Jaén
    python -m greensat.motor.precalcular --todas          # toda España (deja el PC varias horas)
    python -m greensat.motor.precalcular --estado         # qué está hecho
    python -m greensat.motor.precalcular 28 --rehacer modelos   # repetir desde un paso
    python -m greensat.motor.precalcular --todas --anual        # ACTUALIZACIÓN ANUAL (después del verano)
    python -m greensat.motor.precalcular --subir                # subir a Supabase lo ya entrenado

Al terminar cada provincia, sus redes se suben a Supabase (proyecto greensat-motor) si en .env
está GREENSAT_SUPABASE_MOTOR_CLAVE. Con --subir-resumen se sube también la brecha de cada recinto.

Actualización anual (``--anual``): una provincia cuyos datos son de un verano anterior se vuelve a
preparar entera (recintos de la nueva campaña PAC, teselas con el nuevo verano, redes y resultados).
Las provincias ya al día se saltan, así que se puede relanzar las veces que haga falta.

Cada paso se guarda al terminar: si se corta (apagón, reposo), al relanzar sigue donde iba.
Mientras trabaja, Windows no entra en reposo.
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from collections import defaultdict
from typing import Any

import numpy as np

from .base import Base
from .provincias import PROVINCIAS, nombre
from .red import a_dict, de_dict, entrenar, hay_torch
from .zonas import epsg_utm, proyectar

PASOS = ["modelos"]                                             # flujo ligero (muestras)
PASOS_COMPLETO = ["recintos", "teselas", "modelos", "resultados"]  # flujo antiguo (provincia entera)
MIN_RECINTOS = 30          # recintos de un cultivo para entrenar su red
MIN_PIXELES = 1500
MAX_PIXELES = 40000        # píxeles de entrenamiento por cultivo
POR_TESELA = 600           # píxeles por cultivo y tesela (reparte las muestras por la provincia)


def log(*a: Any) -> None:
    print(time.strftime("%H:%M:%S"), *a, flush=True)


def no_dormir() -> None:
    if os.name == "nt":
        import ctypes
        ctypes.windll.kernel32.SetThreadExecutionState(0x80000000 | 0x00000001)


def epsg_provincia(provincia: int) -> int:
    _, lon, lat = PROVINCIAS[provincia]
    return epsg_utm(lon, lat)


# ------------------------------------------------------------------------------ recintos por tesela
def _recintos_proyectados(base: Base, provincia: int, epsg: int):
    """(ids, productos, geometrías proyectadas, árbol espacial) de toda la provincia."""
    from pyproj import Transformer
    from shapely import STRtree, wkb

    tr = Transformer.from_crs(4326, epsg, always_xy=True)
    filas = base.recintos_provincia(provincia)
    ids = np.array([f[0] for f in filas], dtype=np.int64)
    prods = np.array([f[1] for f in filas], dtype=np.int64)
    geoms = [proyectar(wkb.loads(f[2]), tr) for f in filas]
    return ids, prods, geoms, STRtree(geoms)


def _por_tesela(base: Base, provincia: int, epsg: int):
    """Para cada tesela: (bandas, ids de recinto por píxel, máscara de núcleo)."""
    from rasterio.features import rasterize
    from shapely.geometry import box

    from .teselas import leer_tesela

    ids, prods, geoms, arbol = _recintos_proyectados(base, provincia, epsg)
    producto_de = np.full(int(ids.max()) + 1 if len(ids) else 1, -1, dtype=np.int32)  # id → producto
    producto_de[ids] = prods
    for t in base.teselas_provincia(provincia):
        cerca = arbol.query(box(t[3], t[4], t[5], t[6]))
        if not len(cerca):
            continue
        arr, tr = leer_tesela(t[7])
        etiqueta = rasterize(((geoms[k], int(ids[k])) for k in cerca), out_shape=arr.shape[1:],
                             transform=tr, fill=0, dtype="int64")
        # núcleo: el píxel y sus 4 vecinos son del mismo recinto (como el buffer de -10 m de ArcGIS)
        nucleo = etiqueta > 0
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            nucleo &= np.roll(etiqueta, (dy, dx), axis=(0, 1)) == etiqueta
        nucleo[[0, -1], :] = False
        nucleo[:, [0, -1]] = False
        yield arr, etiqueta, nucleo, producto_de


# ------------------------------------------------------------------------------ pasos
def paso_recintos(base: Base, provincia: int) -> dict:
    from .recintos import descargar
    from .teselas import geometria_provincia

    _, lon, lat = PROVINCIAS[provincia]
    geom = geometria_provincia(lon, lat)
    return descargar(provincia, geom, base, log=lambda m: log(m))


def paso_teselas(base: Base, provincia: int) -> dict:
    from .teselas import descargar

    return descargar(provincia, epsg_provincia(provincia), base, log=lambda m: log(m))


def paso_modelos(base: Base, provincia: int) -> dict:
    from .teselas import ENTRADAS, IDX

    cols = [IDX["ndvi_medio"]] + [IDX[e] for e in ENTRADAS]
    cuenta = dict(base.cuenta_cultivos(provincia))
    cultivos = {p for p, n in cuenta.items() if n >= MIN_RECINTOS}
    rng = np.random.default_rng(provincia)
    muestras: dict[int, list[np.ndarray]] = defaultdict(list)
    recintos_usados: dict[int, set] = defaultdict(set)
    for arr, etiqueta, nucleo, producto_de in _por_tesela(base, provincia, epsg_provincia(provincia)):
        ok = nucleo & np.isfinite(arr[cols]).all(axis=0)
        if not ok.any():
            continue
        ids_px = etiqueta[ok]
        valores = arr[cols][:, ok].T                     # (n, 1 + entradas)
        prod_px = producto_de[ids_px]
        for p in cultivos & set(np.unique(prod_px).tolist()):
            sel = np.nonzero(prod_px == p)[0]
            if len(sel) > POR_TESELA:
                sel = rng.choice(sel, POR_TESELA, replace=False)
            muestras[p].append(valores[sel])
            recintos_usados[p].update(ids_px[sel].tolist())

    hechos = []
    for p in sorted(cultivos, key=lambda c: -cuenta[c]):
        if not muestras[p]:
            continue
        datos = np.vstack(muestras[p])
        if len(datos) > MAX_PIXELES:
            datos = datos[rng.choice(len(datos), MAX_PIXELES, replace=False)]
        if len(datos) < MIN_PIXELES:
            log(f"   cultivo {p}: {len(datos)} píxeles, insuficientes")
            continue
        X, y = datos[:, 1:].astype(np.float64), datos[:, 0].astype(np.float64)
        t0 = time.time()
        red, val = entrenar(X, y)
        rangos = np.percentile(X, [10, 90], axis=0).T.round(4).tolist()
        base.guardar_modelo(provincia, p, a_dict(red), val, {
            "n_recintos": len(recintos_usados[p]), "n_muestras": int(len(datos)), "rangos": rangos,
            "entradas": ENTRADAS, "segundos": round(time.time() - t0, 1)})
        hechos.append(p)
        log(f"   cultivo {p}: {len(recintos_usados[p])} recintos · {len(datos)} píxeles · cobertura "
            f"{val['cobertura']:.3f} · {time.time() - t0:.0f} s")
    return {"modelos": len(hechos), "motor": "pytorch" if hay_torch() else "numpy"}


def paso_resultados(base: Base, provincia: int) -> dict:
    """Potencial y brecha de TODOS los recintos (con modelo) de la provincia."""
    from .teselas import ENTRADAS, IDX

    redes = {m["producto"]: de_dict(base.modelo(provincia, m["producto"])["red"]) for m in base.modelos(provincia)}
    ent = [IDX[e] for e in ENTRADAS]
    # Dos sumas: solo el núcleo de cada recinto (sin la franja del linde) y todos sus píxeles.
    # Se usa el núcleo; los recintos tan estrechos que no tienen núcleo usan todos.
    sumas = {zona: {k: defaultdict(float) for k in ("n", "ndvi", "pot", "brecha")} for zona in ("nucleo", "todo")}
    for arr, etiqueta, nucleo, producto_de in _por_tesela(base, provincia, epsg_provincia(provincia)):
        ok = (etiqueta > 0) & np.isfinite(arr[[IDX["ndvi_medio"]] + ent]).all(axis=0)
        if not ok.any():
            continue
        ids_px = etiqueta[ok]
        es_nucleo = nucleo[ok]
        prod_px = producto_de[ids_px]
        X = arr[ent][:, ok].T.astype(np.float64)
        ndvi = arr[IDX["ndvi_medio"]][ok].astype(np.float64)
        for p, red in redes.items():
            sel = prod_px == p
            if not sel.any():
                continue
            pot = red.predecir(X[sel])
            br = np.clip(100 * (pot - ndvi[sel]) / np.maximum(pot, 1e-6), 0, 100)
            for zona, m in (("todo", np.ones(len(pot), bool)), ("nucleo", es_nucleo[sel])):
                if not m.any():
                    continue
                uids, inv = np.unique(ids_px[sel][m], return_inverse=True)
                for nombre_v, v in (("n", np.ones(m.sum())), ("ndvi", ndvi[sel][m]), ("pot", pot[m]), ("brecha", br[m])):
                    tot = np.bincount(inv, weights=v)
                    d = sumas[zona][nombre_v]
                    for i, val in zip(uids.tolist(), tot.tolist()):
                        d[i] += val
    filas = []
    for i, n_todo in sumas["todo"]["n"].items():
        z = "nucleo" if sumas["nucleo"]["n"].get(i) else "todo"
        s_ = sumas[z]
        n = s_["n"][i]
        filas.append((i, int(n), s_["ndvi"][i] / n, s_["pot"][i] / n, s_["brecha"][i] / n))
    base.guardar_resultados(provincia, filas)
    return {"recintos_con_resultado": len(filas)}


def paso_modelos_ligero(base: Base, provincia: int) -> dict:
    from .muestras import paso_modelos_ligero as f
    from .teselas import geometria_provincia, ultimo_verano

    _, lon, lat = PROVINCIAS[provincia]
    info = f(base, provincia, epsg_provincia(provincia), geometria_provincia(lon, lat), log=lambda m: log(m))
    return info | {"verano": ultimo_verano()}


FUNCIONES = {"modelos": paso_modelos_ligero}
FUNCIONES_COMPLETO = {"recintos": paso_recintos, "teselas": paso_teselas, "modelos": paso_modelos,
                      "resultados": paso_resultados}


def campana(base: Base, provincia: int) -> int | None:
    for paso in ("modelos", "teselas"):
        h = base.hecho(provincia, paso)
        if h and h.get("verano"):
            return h["verano"]
    return None


def preparar(provincia: int, base: Base, rehacer: str | None = None, anual: bool = False,
             resumen: bool = False) -> None:
    from .teselas import ultimo_verano

    t0 = time.time()
    log(f"===== {provincia} · {nombre(provincia)} =====")
    if anual and base.estado().get(provincia) and campana(base, provincia) != ultimo_verano():
        log(f"Actualización anual: datos del verano {campana(base, provincia)} → {ultimo_verano()}. Se rehace todo.")
        base.borrar_provincia(provincia)
    if rehacer:
        base.desmarcar(provincia, rehacer)
    for paso in PASOS:
        h = base.hecho(provincia, paso)
        if h:
            log(f"{paso}: ya hecho ({h['fecha']})")
            continue
        if paso == "modelos" and modelos_de_la_nube(base, provincia):
            continue
        log(f"{paso}…")
        t1 = time.time()
        info = FUNCIONES[paso](base, provincia)
        if paso == "teselas" and info.get("errores"):
            log(f"{paso}: {info['errores']} teselas con error; relanza para reintentarlas")
            return
        if paso in ("teselas", "modelos"):
            info["verano"] = ultimo_verano()
        base.marcar(provincia, paso, info | {"segundos": round(time.time() - t1)})
        log(f"{paso}: hecho en {(time.time() - t1) / 60:.1f} min · {info}")
    from .radio import olvidar_sin_datos

    olvidar_sin_datos(base)  # con otra provincia lista, quizá ya haya datos para los cultivos raros
    subir(base, provincia, resumen)
    log(f"===== {nombre(provincia)} lista en {(time.time() - t0) / 60:.1f} min =====")


def modelos_de_la_nube(base: Base, provincia: int) -> bool:
    """Si las redes de esta provincia y este verano ya están en Supabase (las entrenó otro ordenador),
    se descargan en vez de volver a entrenarlas. Devuelve True si se han usado."""
    from .nube import bajar_modelos, disponible
    from .teselas import ultimo_verano

    if not disponible(lectura=True):
        return False
    try:
        n = bajar_modelos(base, provincia, log=lambda m: log(m), campana=ultimo_verano())
    except Exception as e:  # sin red o sin tabla: se entrena aquí
        log(f"   nube: no se pudieron consultar los modelos ({e}); se entrenan aquí")
        return False
    if not n:
        return False
    base.marcar(provincia, "modelos", {"modelos": n, "origen": "nube", "segundos": 0})
    log(f"modelos: {n} redes descargadas de Supabase (ya entrenadas, no se repite el entrenamiento)")
    return True


def subir(base: Base, provincia: int, resumen: bool = False) -> None:
    from .nube import subir_provincia

    try:
        subir_provincia(base, provincia, resumen, log=lambda m: log(m))
    except Exception as e:  # la copia en la nube no debe parar el precálculo
        log(f"   nube: no se pudo subir ({e})")


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("provincias", nargs="*", type=int, help="códigos INE (28 Madrid, 23 Jaén…)")
    ap.add_argument("--todas", action="store_true")
    ap.add_argument("--estado", action="store_true")
    ap.add_argument("--rehacer", choices=PASOS, help="repetir desde este paso")
    ap.add_argument("--anual", action="store_true", help="actualizar las provincias con datos de un verano anterior")
    ap.add_argument("--subir", action="store_true", help="solo subir a Supabase lo ya entrenado")
    ap.add_argument("--subir-resumen", action="store_true", help="subir también la brecha de cada recinto")
    a = ap.parse_args(argv)

    base = Base()
    if a.estado:
        est = base.estado()
        for prov in sorted(PROVINCIAS):
            pasos = est.get(prov, {})
            if pasos:
                marcas = " ".join(("✔" if p in pasos else "·") + p for p in PASOS)
                verano = pasos.get("teselas", {}).get("verano", "?")
                log(f"{prov:>2} {nombre(prov):<24} {marcas}  · verano {verano}")
        log(f"Modelos: {len(base.modelos())}")
        return 0
    provincias = sorted(PROVINCIAS) if a.todas else a.provincias
    if a.subir:
        for prov in provincias or sorted(base.estado()):
            if base.hecho(prov, "modelos"):
                subir(base, prov, a.subir_resumen)
        return 0
    if not provincias:
        ap.print_help()
        return 1

    import warnings

    warnings.filterwarnings("ignore")
    import ee

    from ..gee import iniciar

    no_dormir()
    iniciar()
    ee.data.setDeadline(300_000)
    for prov in provincias:
        if prov not in PROVINCIAS:
            log(f"Provincia {prov} desconocida")
            continue
        try:
            preparar(prov, base, a.rehacer, a.anual, a.subir_resumen)
        except KeyboardInterrupt:
            raise
        except Exception as e:  # una provincia que falla no para las demás
            log(f"ERROR en {nombre(prov)}: {e}")
    pendientes = [p for p in provincias if p in PROVINCIAS and not base.hecho(p, "modelos")]
    if pendientes:
        log(f"Quedan {len(pendientes)} provincias sin terminar: {', '.join(nombre(p) for p in pendientes)}")
        return 3  # Entrenar_Espana.bat vuelve a lanzar hasta que no quede ninguna
    log("Todas las provincias pedidas están listas.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
