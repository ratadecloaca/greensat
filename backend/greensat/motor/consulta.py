"""Lo que hace el motor cuando el usuario elige parcelas: solo leer del disco y aplicar la red.

Nada de esta parte llama a SIGPAC ni a Earth Engine: por eso responde en menos de un segundo.
"""

from __future__ import annotations

import math

from collections import defaultdict
from typing import Any

import numpy as np
from rasterio.features import geometry_mask
from scipy.ndimage import binary_erosion, distance_transform_edt
from pyproj import Transformer
from shapely import wkb
from shapely.geometry import Point, box, mapping

from .base import Base
from .provincias import nombre as nombre_provincia
from .red import de_dict
from .teselas import ENTRADAS, IDX, leer_geometria, ultimo_verano
from .zonas import delinear, proyectar

NOMBRES_ENTRADAS = {"altitud": "Altitud", "pendiente": "Pendiente", "norte": "Orientación N-S",
                    "este": "Orientación E-O", "twi": "Humedad topográfica (TWI)",
                    "temp": "Temperatura media", "lluvia": "Lluvia anual"}
CAMPOS = ("provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto")
FUENTES = ["Recintos y cultivo declarado: © FEGA (SIGPAC), CC BY 4.0",
           "NDVI de verano: Copernicus Sentinel-2 L2A (Earth Engine)",
           "Relieve: Copernicus DEM GLO-30 · Área drenada: MERIT Hydro · Clima: WorldClim"]


def _parcela(fila: tuple, cultivos: dict[int, str]) -> dict[str, Any]:
    _, ref, *vals = fila
    referencia = dict(zip(CAMPOS, vals[:7]))
    producto, sistexp, supcult, geom = vals[7], vals[8], vals[9], vals[10]
    g = wkb.loads(geom)
    c = g.representative_point()
    return {"referencia": referencia, "referencia_texto": ref, "geometry": mapping(g),
            "centroide": [c.x, c.y],
            "propiedades": {**referencia, "parc_producto": producto, "parc_sistexp": sistexp,
                            "parc_supcult": supcult, "cultivo_nombre": cultivos.get(producto)}}


def interior(geom_proj, metros: float = 10.0):
    """Quita una franja de 10 m junto al linde: ahí el píxel mezcla la parcela con caminos,
    lindes o la parcela vecina y la brecha sale disparada (como el buffer de -10 m de ArcGIS).
    En parcelas muy estrechas, donde no quedaría casi nada, se usa la parcela entera."""
    dentro = geom_proj.buffer(-metros)
    if dentro.is_empty or dentro.area < 0.3 * geom_proj.area:
        return geom_proj
    return dentro


def _zona(base: Base, lon: float, lat: float, d: float = 0.004) -> None:
    """Recintos SIGPAC alrededor del punto (se piden la primera vez)."""
    try:
        from .recintos import asegurar_zona

        asegurar_zona(base, lon - d, lat - d, lon + d, lat + d)
    except Exception:  # noqa: BLE001
        pass


def parcela_por_punto(base: Base, lon: float, lat: float) -> dict | None:
    _zona(base, lon, lat)
    p = Point(lon, lat)
    for fila in base.recintos_en(lon, lat, lon, lat):
        if wkb.loads(fila[12]).contains(p):
            return _parcela(fila, base.nombres_cultivos())
    return None


def finca_por_punto(base: Base, lon: float, lat: float) -> list[dict]:
    """La parcela SIGPAC completa que hay en el punto: todos sus recintos, sean del cultivo que sean."""
    _zona(base, lon, lat)
    p = Point(lon, lat)
    for fila in base.recintos_en(lon, lat, lon, lat):
        if wkb.loads(fila[12]).contains(p):
            cult = base.nombres_cultivos()
            return [_parcela(f, cult) for f in base.recintos_de_parcela(fila)]
    return []


def finca_por_referencia(base: Base, ref: str) -> list[dict]:
    """Parcela por referencia 'prov:mun:agr:zona:pol:parc' (o la de un recinto concreto)."""
    partes = ref.split(":")
    if len(partes) == 7:
        f = base.recinto(ref)
    else:
        with base.con() as c:
            f = c.execute("SELECT * FROM recintos WHERE provincia=? AND municipio=? AND agregado=? AND zona=? "
                          "AND poligono=? AND parcela=? LIMIT 1", [int(x) for x in partes[:6]]).fetchone()
    if not f:
        return []
    cult = base.nombres_cultivos()
    return [_parcela(x, cult) for x in base.recintos_de_parcela(f)]


def parcela_por_referencia(base: Base, ref: str) -> dict | None:
    f = base.recinto(ref)
    return _parcela(f, base.nombres_cultivos()) if f else None


def recintos_mapa(base: Base, oeste: float, sur: float, este: float, norte: float, limite: int = 6000) -> dict:
    """Recintos de la vista con su brecha precalculada (para colorear el mapa)."""
    filas = base.recintos_en(oeste, sur, este, norte, limite=limite)
    res = base.resultados([f[0] for f in filas])
    cultivos = base.nombres_cultivos()
    feats = []
    for f in filas:
        r = res.get(f[0])
        g = wkb.loads(f[12]).simplify(0.00002)
        feats.append({"type": "Feature", "geometry": mapping(g), "properties": {
            "ref": f[1], "producto": f[9], "cultivo": cultivos.get(f[9]),
            "brecha": round(r[3], 1) if r else None,
            "pct": round(min(100.0, 100 * r[1] / r[2]), 1) if r and r[2] else None,
            "ndvi_medio": round(r[1], 3) if r else None}})
    return {"type": "FeatureCollection", "features": feats, "truncado": len(filas) >= limite}


def _consejo(brecha: float, pct_alta: float) -> dict[str, str]:
    if brecha < 8:
        return {"nivel": "info", "titulo": "Cerca de su potencial",
                "texto": "Tu parcela ya rinde casi como las mejores de tu provincia con el mismo cultivo y terreno."}
    if brecha < 20:
        t = "Hay margen de mejora moderado."
        if pct_alta >= 15:
            t += f" Se concentra en zonas concretas ({pct_alta:.0f} % de la superficie): empieza por ahí."
        return {"nivel": "media", "titulo": "Margen de mejora", "texto": t}
    return {"nivel": "alta", "titulo": "Mucho margen de mejora",
            "texto": "Las mejores parcelas de tu provincia con el mismo terreno tienen bastante más vigor. Revisa en las "
                     "zonas marcadas: riego, marras o fallos de nascencia, compactación, malas hierbas."}


def teselas_para(base: Base, provincia: int, geom):
    """Teselas que cubren la geometría; las que falten se piden a Earth Engine en ese momento."""
    from .teselas import asegurar

    asegurar(base, provincia, geom.bounds)
    teselas = base.teselas_en(*geom.bounds)
    if not teselas:
        return []
    from .provincias import PROVINCIAS
    from .zonas import epsg_utm

    _, lonp, latp = PROVINCIAS.get(provincia, ("", geom.centroid.x, geom.centroid.y))
    epsg = epsg_utm(lonp, latp)
    return [t for t in teselas if t[2] == epsg] or teselas


def buscar_modelo(base: Base, prov: int, prod: int, lon: float, lat: float) -> tuple[dict | None, str]:
    """Red para un cultivo en un punto. Orden: la de su provincia (local o de Supabase) → una entrenada con
    las muestras del mismo cultivo cada vez más lejos (50 km … toda España) → la de la provincia más
    cercana que tenga ese cultivo. Si no hay nada devuelve {"sin_datos": True, ...}."""
    from .provincias import PROVINCIAS
    from .teselas import ultimo_verano

    m = base.modelo(prov, prod)
    if not m:
        try:
            from .nube import bajar_provincia

            if bajar_provincia(base, prov, ultimo_verano()):
                m = base.modelo(prov, prod)
        except Exception:  # noqa: BLE001  (sin red: se sigue con lo local)
            pass
    if m:
        return m, "modelo_provincia"
    from .radio import modelo_ampliado

    m = modelo_ampliado(base, prod, lon, lat)
    if m and not m.get("sin_datos"):
        m["provincia_nombre"] = f"parcelas a menos de {m['radio_km']} km" if m["radio_km"] else "toda España"
        return m, "radio"
    try:
        from .nube import bajar_cultivo

        bajar_cultivo(base, prod, ultimo_verano())
    except Exception:  # noqa: BLE001
        pass
    kx = math.cos(math.radians(lat))
    cerca = sorted((math.hypot((PROVINCIAS[p["provincia"]][1] - lon) * kx, PROVINCIAS[p["provincia"]][2] - lat), p["provincia"])
                   for p in base.modelos() if p["producto"] == prod and p["provincia"] in PROVINCIAS)
    if cerca:
        d, p2 = cerca[0]
        m2 = base.modelo(p2, prod)
        m2["provincia_nombre"] = f"{nombre_provincia(p2)} (provincia más cercana con este cultivo)"
        m2["radio_km"] = round(d * 111.32)
        return m2, "provincia_cercana"
    return m, "sin_datos"


def _solo_ndvi(base: Base, f: tuple, i: int) -> list[dict]:
    """Píxeles con solo el NDVI de verano (para cultivos sin red entrenada)."""
    geom = wkb.loads(f[12])
    try:
        teselas = teselas_para(base, f[2], geom)
    except Exception:  # noqa: BLE001
        return []
    if not teselas:
        return []
    epsg = teselas[0][2]
    leido = leer_geometria(teselas, proyectar(geom, Transformer.from_crs(4326, epsg, always_xy=True)))
    if leido is None:
        return []
    arr, validos, tr = leido
    validos &= np.isfinite(arr[IDX["ndvi_medio"]])
    filas_px, cols_px = np.nonzero(validos)
    xs = tr.c + (cols_px + 0.5) * tr.a
    ys = tr.f + (filas_px + 0.5) * tr.e
    lon, lat = Transformer.from_crs(epsg, 4326, always_xy=True).transform(xs, ys)
    n = arr[IDX["ndvi_medio"]][validos]
    return [{"p": i, "lon": round(float(lon[k]), 7), "lat": round(float(lat[k]), 7), "ndvi_medio": round(float(n[k]), 3),
             "potencial": None, "brecha": None} for k in range(len(n))]


MALLA_MAX = 40000  # celdas finas como mucho en una respuesta (después, los píxeles de 10 m)


def _malla(rej: dict, tr, gp, epsg: int, i: int, f: int) -> dict:
    """Malla fina para el mapa: cada píxel de 10 m se divide en f×f celdas (2,5 m con f=4) con
    interpolación bilineal entre centros de píxel, y solo se dejan las celdas cuyo centro cae
    dentro del linde real. No añade información (Sentinel-2 mide a 10 m): suaviza la lectura."""
    from affine import Affine
    from scipy.ndimage import zoom

    finito = np.isfinite(rej["n"])
    if not finito.any():
        return {"p": i, "lado": 10.0 / f, "celdas": []}
    _, (fi, ci) = distance_transform_edt(~finito, return_indices=True)
    finas = {}
    for k in ("n", "p", "b"):
        g = rej[k][fi, ci]  # sin huecos: cada celda vacía toma el valor válido más cercano
        g = np.where(np.isfinite(g), g, np.nanmean(g) if np.isfinite(g).any() else 0.0)
        finas[k] = zoom(g, f, order=1, mode="nearest", grid_mode=True)
    tr_f = tr * Affine.scale(1 / f)
    dentro = ~geometry_mask([gp], out_shape=finas["n"].shape, transform=tr_f)
    filas, cols = np.nonzero(dentro)
    xs = tr_f.c + (cols + 0.5) * tr_f.a
    ys = tr_f.f + (filas + 0.5) * tr_f.e
    lon, lat = Transformer.from_crs(epsg, 4326, always_xy=True).transform(xs, ys)
    n, p_, b = finas["n"][dentro], finas["p"][dentro], finas["b"][dentro]
    return {"p": i, "lado": round(abs(tr.a) / f, 3), "celdas": [
        [round(float(lon[k]), 7), round(float(lat[k]), 7), round(float(n[k]), 3), round(float(p_[k]), 3), round(float(b[k]), 1)]
        for k in range(len(n))]}


def potencial(base: Base, refs: list[str]) -> dict[str, Any]:
    cultivos = base.nombres_cultivos()
    parcelas, pixeles, zonas = [], [], []
    malla: list[dict] = []
    celdas_malla = 0
    grupos: dict[tuple[int, int], dict] = {}
    redes: dict[tuple[int, int], Any] = {}
    sin_datos: dict[tuple[int, int], dict] = {}
    for i, ref in enumerate(refs):
        f = base.recinto(ref)
        if not f:
            parcelas.append({"referencia_texto": ref, "potencial": {"estado": "no_preparada"}})
            continue
        par = _parcela(f, cultivos)
        prov, prod = par["referencia"]["provincia"], par["propiedades"]["parc_producto"]
        clave = (prov, prod)
        if clave not in redes:
            c0 = wkb.loads(f[12]).representative_point()
            m, origen = buscar_modelo(base, prov, prod, c0.x, c0.y)
            if m and m.get("sin_datos"):
                sin_datos[clave] = m
                m = None
            redes[clave] = (de_dict(m["red"]), m) if m else None
            if m:
                grupos[clave] = {
                    "id": len(grupos), "parcelas": [], "cultivo": f"producto:{prod}", "producto": prod,
                    "cultivo_nombre": cultivos.get(prod), "origen": origen, "estado": "ok", "radio_km": m.get("radio_km"),
                    "n_referencias": m.get("n_recintos", 0), "n_muestras": m.get("n_muestras", 0),
                    "validacion": m["validacion"],
                    "red": {"entradas": [NOMBRES_ENTRADAS[e] for e in ENTRADAS], "neuronas": m["red"]["neuronas"],
                            "tau": m["red"]["tau"], "parametros": m["validacion"].get("parametros")},
                    "modelo": {"provincia": prov, "provincia_nombre": m.get("provincia_nombre") or nombre_provincia(prov),
                               "entrenado": m["entrenado"]},
                    "_X": [], "_rangos": m.get("rangos")}
        if not redes[clave]:
            preparada = True  # bajo demanda: siempre se intenta al menos el NDVI
            par["potencial"] = {"estado": "sin_modelo"}
            if clave in sin_datos:  # ni ampliando el radio a toda España hay parcelas suficientes de este cultivo
                par["potencial"]["sin_datos_espana"] = True
                par["potencial"]["recintos_encontrados"] = sin_datos[clave].get("n_recintos", 0)
            if preparada:
                # Sin red para este cultivo (pocos recintos para entrenarla): al menos el NDVI actual
                px = _solo_ndvi(base, f, i)
                if px:
                    pixeles += px
                    v = [q["ndvi_medio"] for q in px]
                    par["potencial"].update({"n_pixeles": len(v), "ha_analizadas": round(len(v) * 0.01, 2),
                                             "ndvi_medio": round(float(np.mean(v)), 3)})
            parcelas.append(par)
            continue
        red, _ = redes[clave]
        g = grupos[clave]
        g["parcelas"].append(i)

        geom = wkb.loads(f[12])
        try:
            teselas = teselas_para(base, prov, geom)
        except Exception:  # noqa: BLE001  (Earth Engine no responde)
            teselas = []
        if not teselas:
            par["potencial"] = {"estado": "sin_conexion"}
            parcelas.append(par)
            continue
        epsg = teselas[0][2]
        ida = Transformer.from_crs(4326, epsg, always_xy=True)
        gp = proyectar(geom, ida)
        leido = leer_geometria(teselas, gp, conservar_fuera=True)
        ok_ent = [IDX[e] for e in ENTRADAS]
        if leido is None:
            par["potencial"] = {"estado": "datos_insuficientes"}
            parcelas.append(par)
            continue
        arr, validos, tr = leido
        validos &= np.isfinite(arr[[IDX["ndvi_medio"]] + ok_ent]).all(axis=0)
        dentro_parcela = ~geometry_mask([gp], out_shape=validos.shape, transform=tr)
        toca_parcela = ~geometry_mask([gp], out_shape=validos.shape, transform=tr, all_touched=True)
        borde_parcela = toca_parcela & ~binary_erosion(
            dentro_parcela, structure=np.ones((3, 3), dtype=bool), border_value=0)
        # Núcleo: sin la franja de 10 m del linde (caminos, lindes, vecina). Las cifras salen solo
        # del núcleo; los píxeles del borde toman el valor del píxel del núcleo más cercano, así el
        # mapa cubre toda la parcela sin bordes disparados.
        dentro = interior(gp)
        nucleo = validos & (~geometry_mask([dentro], out_shape=validos.shape, transform=tr) if dentro is not gp else True)
        if not nucleo.any():
            nucleo = validos
        if not validos.any():
            par["potencial"] = {"estado": "datos_insuficientes"}
            parcelas.append(par)
            continue
        X = arr[ok_ent][:, nucleo].T.astype(np.float64)
        ndvi = arr[IDX["ndvi_medio"]][nucleo].astype(np.float64)
        pot = red.predecir(X)
        br = np.clip(100 * (pot - ndvi) / np.maximum(pot, 1e-6), 0, 100)
        g["_X"].append(X)
        forma = validos.shape
        rej = {k: np.full(forma, np.nan) for k in ("b", "n", "p")}
        rej["b"][nucleo], rej["n"][nucleo], rej["p"][nucleo] = br, ndvi, pot
        borde = validos & ~nucleo
        if borde.any():
            _, (fi, ci) = distance_transform_edt(~nucleo, return_indices=True)
            for k in rej:
                rej[k][borde] = rej[k][fi[borde], ci[borde]]

        # zonas analíticas: solo celdas con centro válido dentro del recinto.
        z = delinear(rej["b"], rej["n"], rej["p"], tr, epsg, par["geometry"])
        for zz in z:
            zz["properties"]["p"] = i
        zonas += z

        # Para el mapa se añaden celdas que tocan el linde aunque su centro caiga fuera.
        # Heredan el valor interior más cercano y se recortan a la forma real del recinto.
        dibujables = toca_parcela & np.isfinite(arr[[IDX["ndvi_medio"]] + ok_ent]).all(axis=0)
        borde_exterior = dibujables & ~validos
        if borde_exterior.any():
            _, (fi, ci) = distance_transform_edt(~validos, return_indices=True)
            for campo in rej:
                rej[campo][borde_exterior] = rej[campo][fi[borde_exterior], ci[borde_exterior]]
        filas_px, cols_px = np.nonzero(dibujables)
        vb, vn, vp = rej["b"][dibujables], rej["n"][dibujables], rej["p"][dibujables]
        xs = tr.c + (cols_px + 0.5) * tr.a
        ys = tr.f + (filas_px + 0.5) * tr.e
        lon, lat = Transformer.from_crs(epsg, 4326, always_xy=True).transform(xs, ys)
        a_ = {e: arr[IDX[e]][dibujables] for e in ("altitud", "pendiente", "twi")}
        vuelta = Transformer.from_crs(epsg, 4326, always_xy=True)
        for k in range(len(vb)):
            pixel = {"p": i, "lon": round(float(lon[k]), 7), "lat": round(float(lat[k]), 7),
                     "ndvi_medio": round(float(vn[k]), 3), "potencial": round(float(vp[k]), 3),
                     "brecha": round(float(vb[k]), 1), "altitud": round(float(a_["altitud"][k]), 1),
                     "pendiente": round(float(a_["pendiente"][k]), 1), "twi": round(float(a_["twi"][k]), 2)}
            fila, columna = int(filas_px[k]), int(cols_px[k])
            if borde_parcela[fila, columna]:
                x0, x1 = tr.c + columna * tr.a, tr.c + (columna + 1) * tr.a
                y0, y1 = tr.f + fila * tr.e, tr.f + (fila + 1) * tr.e
                celda = box(min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1))
                recorte = celda.intersection(gp)
                if recorte.is_empty or recorte.area <= 0 or recorte.geom_type not in ("Polygon", "MultiPolygon"):
                    continue
                pixel["huella"] = mapping(proyectar(recorte, vuelta))
            pixeles.append(pixel)
        if celdas_malla < MALLA_MAX:
            m_ = _malla(rej, tr, gp, epsg, i, 2)  # celdas de 5 m: más detalle que 10 m y el mapa sigue ágil
            celdas_malla += len(m_["celdas"])
            malla.append(m_)
        act, pm = float(ndvi.mean()), float(pot.mean())
        pct_alta = float(100 * np.mean(br >= 20))
        par["potencial"] = {
            "grupo": g["id"], "estado": "ok", "n_pixeles": int(len(pot)), "ha_analizadas": round(int(validos.sum()) * 0.01, 2),
            "ndvi_medio": round(act, 3), "potencial_medio": round(pm, 3), "brecha_media": round(float(br.mean()), 1),
            "pct_del_potencial": round(min(100.0, 100 * act / pm), 1),
            "pct_superficie_brecha_alta": round(pct_alta, 1), "n_zonas": len(z),
            "consejo": _consejo(float(br.mean()), pct_alta)}
        parcelas.append(par)

    salida_grupos = []
    for clave, g in grupos.items():
        red, _ = redes[clave]
        X = np.vstack(g.pop("_X")) if g["_X"] else None
        rangos = g.pop("_rangos")
        if X is not None and rangos:
            infl = []
            for j, e in enumerate(ENTRADAS):
                a, b = X.copy(), X.copy()
                a[:, j], b[:, j] = rangos[j]
                infl.append({"variable": e, "nombre": NOMBRES_ENTRADAS[e],
                             "efecto": round(float(np.mean(red.predecir(b) - red.predecir(a))), 3)})
            tot = sum(abs(o["efecto"]) for o in infl) or 1.0
            for o in infl:
                o["peso"] = round(100 * abs(o["efecto"]) / tot, 1)
            g["influencia"] = sorted(infl, key=lambda o: -o["peso"])
        salida_grupos.append(g)

    todas = [p["potencial"] for p in parcelas if p.get("potencial", {}).get("n_pixeles")]
    con = [r for r in todas if r["estado"] == "ok"]  # con red: potencial y brecha
    tot_px = sum(r["n_pixeles"] for r in con)
    px_todas = sum(r["n_pixeles"] for r in todas)
    media = lambda k: round(sum(r[k] * r["n_pixeles"] for r in con) / tot_px, 1) if tot_px else None  # noqa: E731
    return {
        "parcelas": parcelas, "grupos": salida_grupos,
        "total": {"n_parcelas": len(refs), "n_analizadas": len(con), "ha_analizadas": round(sum(r["ha_analizadas"] for r in con), 2),
                  "ha_con_ndvi": round(sum(r["ha_analizadas"] for r in todas), 2),
                  "brecha_media": media("brecha_media"), "pct_del_potencial": media("pct_del_potencial"),
                  "ndvi_medio": round(sum(r["ndvi_medio"] * r["n_pixeles"] for r in todas) / px_todas, 3) if px_todas else None,
                  "ndvi_con_modelo": round(sum(r["ndvi_medio"] * r["n_pixeles"] for r in con) / tot_px, 3) if tot_px else None,
                  "potencial_medio": round(sum(r["potencial_medio"] * r["n_pixeles"] for r in con) / tot_px, 3) if tot_px else None},
        "pixeles": pixeles, "malla": malla, "zonas": {"type": "FeatureCollection", "features": zonas},
        "periodo": {"desde": "2019-06-15", "hasta": f"{ultimo_verano()}-09-15"},
        "radio_km": None, "ambito": "provincia", "fuentes": FUENTES, "demo": False,
    }


def estado(base: Base) -> dict[str, Any]:
    est = base.estado()
    out = []
    for prov, pasos in sorted(est.items()):
        out.append({"provincia": prov, "nombre": nombre_provincia(prov), "pasos": sorted(pasos),
                    "lista": "modelos" in pasos,
                    "recintos": pasos.get("recintos", {}).get("recintos"),
                    "modelos": pasos.get("modelos", {}).get("modelos")})
    return {"provincias": out, "modelos": base.modelos()}
