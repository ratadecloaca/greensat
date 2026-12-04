"""Lo que hace el motor cuando el usuario elige parcelas: solo leer del disco y aplicar la red.

Nada de esta parte llama a SIGPAC ni a Earth Engine: por eso responde en menos de un segundo.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Any

import numpy as np
from rasterio.features import geometry_mask
from scipy.ndimage import distance_transform_edt
from pyproj import Transformer
from shapely import wkb
from shapely.geometry import Point, mapping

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


def parcela_por_punto(base: Base, lon: float, lat: float) -> dict | None:
    p = Point(lon, lat)
    for fila in base.recintos_en(lon, lat, lon, lat):
        if wkb.loads(fila[12]).contains(p):
            return _parcela(fila, base.nombres_cultivos())
    return None


def finca_por_punto(base: Base, lon: float, lat: float) -> list[dict]:
    """La parcela SIGPAC completa que hay en el punto: todos sus recintos, sean del cultivo que sean."""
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


def _solo_ndvi(base: Base, f: tuple, i: int) -> list[dict]:
    """Píxeles con solo el NDVI de verano (para cultivos sin red entrenada)."""
    geom = wkb.loads(f[12])
    teselas = base.teselas_en(*geom.bounds)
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


def potencial(base: Base, refs: list[str]) -> dict[str, Any]:
    cultivos = base.nombres_cultivos()
    parcelas, pixeles, zonas = [], [], []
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
            m = base.modelo(prov, prod)
            origen = "modelo_provincia"
            if not m and base.hecho(prov, "modelos"):
                # Pocas parcelas del cultivo en la provincia: red con parcelas del mismo cultivo cada vez más lejos
                from .radio import modelo_ampliado

                c0 = wkb.loads(f[12]).representative_point()
                m = modelo_ampliado(base, prod, c0.x, c0.y)
                if m and m.get("sin_datos"):
                    sin_datos[clave] = m
                    m = None
                elif m:
                    origen = "radio"
                    m["provincia_nombre"] = f"parcelas a menos de {m['radio_km']} km" if m["radio_km"] else "toda España"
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
            preparada = base.hecho(prov, "modelos")
            par["potencial"] = {"estado": "sin_modelo" if preparada else "no_preparada"}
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
        teselas = base.teselas_en(*geom.bounds)
        if not teselas:
            par["potencial"] = {"estado": "no_preparada"}
            parcelas.append(par)
            continue
        epsg = teselas[0][2]
        ida = Transformer.from_crs(4326, epsg, always_xy=True)
        gp = proyectar(geom, ida)
        leido = leer_geometria(teselas, gp)
        ok_ent = [IDX[e] for e in ENTRADAS]
        if leido is None:
            par["potencial"] = {"estado": "datos_insuficientes"}
            parcelas.append(par)
            continue
        arr, validos, tr = leido
        validos &= np.isfinite(arr[[IDX["ndvi_medio"]] + ok_ent]).all(axis=0)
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

        # zonas y píxeles: toda la parcela (borde relleno)
        z = delinear(rej["b"], rej["n"], rej["p"], tr, epsg, par["geometry"])
        for zz in z:
            zz["properties"]["p"] = i
        zonas += z

        # píxeles (centros) para las columnas 3D
        filas_px, cols_px = np.nonzero(validos)
        vb, vn, vp = rej["b"][validos], rej["n"][validos], rej["p"][validos]
        xs = tr.c + (cols_px + 0.5) * tr.a
        ys = tr.f + (filas_px + 0.5) * tr.e
        lon, lat = Transformer.from_crs(epsg, 4326, always_xy=True).transform(xs, ys)
        a_ = {e: arr[IDX[e]][validos] for e in ("altitud", "pendiente", "twi")}
        for k in range(len(vb)):
            pixeles.append({"p": i, "lon": round(float(lon[k]), 7), "lat": round(float(lat[k]), 7),
                            "ndvi_medio": round(float(vn[k]), 3), "potencial": round(float(vp[k]), 3),
                            "brecha": round(float(vb[k]), 1), "altitud": round(float(a_["altitud"][k]), 1),
                            "pendiente": round(float(a_["pendiente"][k]), 1), "twi": round(float(a_["twi"][k]), 2)})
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
        "pixeles": pixeles, "zonas": {"type": "FeatureCollection", "features": zonas},
        "periodo": {"desde": "2019-06-15", "hasta": f"{ultimo_verano()}-09-15"},
        "radio_km": None, "ambito": "provincia", "fuentes": FUENTES, "demo": False,
    }


def estado(base: Base) -> dict[str, Any]:
    est = base.estado()
    out = []
    for prov, pasos in sorted(est.items()):
        out.append({"provincia": prov, "nombre": nombre_provincia(prov), "pasos": sorted(pasos),
                    "lista": "resultados" in pasos,
                    "recintos": pasos.get("recintos", {}).get("recintos"),
                    "modelos": pasos.get("modelos", {}).get("modelos")})
    return {"provincias": out, "modelos": base.modelos()}
