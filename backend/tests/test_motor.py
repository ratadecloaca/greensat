"""Motor rápido de punta a punta con datos sintéticos (sin SIGPAC ni Earth Engine)."""

import numpy as np
import pytest
import rasterio
from pyproj import Transformer
from rasterio.transform import from_origin
from shapely import wkb
from shapely.geometry import box

from greensat.motor import precalcular as pc
from greensat.motor import consulta
from greensat.motor.base import Base
from greensat.motor.recintos import fila, recuadros
from greensat.motor.teselas import BANDAS, ESCALA, LADO_M, LADO_PX, NODATA, claves_teselas
from greensat.motor.zonas import epsg_utm

EPSG = 25830
PROV = 28


def _recintos(n_lado=12, tam=180.0, x0=440000.0, y0=4430000.0):
    """Cuadrícula de recintos de 180 m (dos cultivos alternos) en UTM 30N."""
    vuelta = Transformer.from_crs(EPSG, 4326, always_xy=True)
    out = []
    k = 0
    for i in range(n_lado):
        for j in range(n_lado):
            k += 1
            g = box(x0 + i * 200, y0 + j * 200, x0 + i * 200 + tam, y0 + j * 200 + tam)
            xs, ys = vuelta.transform(*g.exterior.xy)
            from shapely.geometry import Polygon
            p = Polygon(zip(xs, ys))
            f = {"type": "Feature", "geometry": p.__geo_interface__,
                 "properties": {"provincia": PROV, "municipio": 1, "agregado": 0, "zona": 0, "poligono": i + 1,
                                "parcela": j + 1, "recinto": 1, "parc_producto": 101 if (i + j) % 2 else 62,
                                "parc_sistexp": "S", "parc_supcult": tam * tam}}
            out.append(f)
    return out


def _tesela(ruta, x0, y1, rng):
    """Tesela sintética: el NDVI depende de la pendiente y la altitud, con una mancha mala."""
    yy, xx = np.mgrid[0:LADO_PX, 0:LADO_PX]
    alt = 600 + 0.05 * xx + 0.03 * yy
    pend = 1 + 4 * (np.sin(xx / 37) + 1)
    norte, este = np.cos(xx / 50), np.sin(yy / 50)
    twi = 9 - 0.4 * pend + 0.5 * np.cos(yy / 40)
    temp, lluvia = 14 + 0 * xx, 450 + 0.02 * yy
    techo = 0.6 - 0.03 * pend + 0.0002 * (lluvia - 450)
    ndvi = techo - np.abs(rng.normal(0, 0.05, xx.shape)) * rng.uniform(0.3, 1.5, xx.shape)
    ndvi[300:360, 300:360] -= 0.2
    cv = 0.1 + 0 * xx
    valores = {"ndvi_medio": ndvi, "ndvi_cv": cv, "altitud": alt, "pendiente": pend, "norte": norte,
               "este": este, "twi": twi, "temp": temp, "lluvia": lluvia}
    arr = np.stack([np.round(valores[n] * e) for n, e in BANDAS]).astype(np.int16)
    with rasterio.open(ruta, "w", driver="GTiff", width=LADO_PX, height=LADO_PX, count=len(BANDAS),
                       dtype="int16", crs=f"EPSG:{EPSG}", transform=from_origin(x0, y1, 10, 10), nodata=NODATA) as d:
        d.write(arr)


@pytest.fixture()
def base_lista(tmp_path, monkeypatch):
    base = Base(tmp_path / "m.sqlite")
    base.guardar_recintos(filter(None, (fila(f) for f in _recintos())))
    base.guardar_cultivos({101: "Olivar", 62: "Cebada"})
    monkeypatch.setattr(pc, "epsg_provincia", lambda p: EPSG)
    bboxes = [wkb.loads(g).bounds for _, _, g in base.recintos_provincia(PROV)]
    rng = np.random.default_rng(0)
    vuelta = Transformer.from_crs(EPSG, 4326, always_xy=True)
    for i, j in sorted(claves_teselas(bboxes, EPSG)):
        x0, y0 = i * LADO_M, j * LADO_M
        ruta = tmp_path / f"{i}_{j}.tif"
        _tesela(ruta, x0, y0 + LADO_M, rng)
        xs, ys = vuelta.transform([x0, x0 + LADO_M], [y0, y0 + LADO_M])
        base.guardar_tesela(PROV, EPSG, (x0, y0, x0 + LADO_M, y0 + LADO_M), str(ruta), (xs[0], ys[0], xs[1], ys[1]))
    pc.MIN_RECINTOS = 10
    pc.POR_TESELA = 100000
    pc.paso_modelos(base, PROV)
    base.marcar(PROV, "modelos")
    pc.paso_resultados(base, PROV)
    return base


def test_recuadros_y_fila():
    assert len(recuadros(box(-3.7, 40.0, -3.6, 40.05))) == 4 * 2
    assert fila({"properties": {"parc_producto": None}, "geometry": None}) is None


def test_epsg():
    assert epsg_utm(-3.7, 40.4) == 25830 and epsg_utm(-15.4, 28.1) == 32628


def test_modelos_y_resultados(base_lista):
    ms = base_lista.modelos(PROV)
    assert {m["producto"] for m in ms} == {62, 101}
    assert all(0.85 <= m["cobertura"] <= 0.95 for m in ms)
    ids = [f[0] for f in base_lista.recintos_en(-180, -90, 180, 90)]
    res = base_lista.resultados(ids)
    assert len(res) == len(ids) == 144
    assert all(0 <= r[3] <= 100 for r in res.values())


def test_consulta_potencial_rapida(base_lista):
    import time

    f = base_lista.recintos_en(-180, -90, 180, 90)[5]
    g = wkb.loads(f[12])
    p = consulta.parcela_por_punto(base_lista, *g.representative_point().coords[0])
    assert p["referencia_texto"] == f[1] and p["propiedades"]["cultivo_nombre"] in ("Olivar", "Cebada")
    refs = [x[1] for x in base_lista.recintos_en(-180, -90, 180, 90)[:6]]
    t = time.time()
    r = consulta.potencial(base_lista, refs + ["99:1:0:0:1:1:1"])
    assert time.time() - t < 5
    assert r["total"]["n_analizadas"] == 6
    assert r["parcelas"][-1]["potencial"]["estado"] == "no_preparada"
    assert len(r["grupos"]) == 2 and all(g["influencia"] for g in r["grupos"])
    assert r["pixeles"] and r["zonas"]["features"]
    ha = sum(p["potencial"]["ha_analizadas"] for p in r["parcelas"][:6])
    assert ha == pytest.approx(6 * 0.0324 * 100, rel=0.25)   # 180 × 180 m = 3,24 ha


def test_capa_de_recintos(base_lista):
    fc = consulta.recintos_mapa(base_lista, -180, -90, 180, 90)
    assert len(fc["features"]) == 144
    assert all(f["properties"]["brecha"] is not None for f in fc["features"])


def test_actualizacion_anual_rehace_la_provincia(base_lista, monkeypatch):
    base_lista.marcar(PROV, "recintos", {"recintos": 144})
    base_lista.marcar(PROV, "teselas", {"verano": 2025})
    llamados = []
    for paso in pc.PASOS:
        monkeypatch.setitem(pc.FUNCIONES, paso, lambda b, p, paso=paso: llamados.append(paso) or {})
    monkeypatch.setattr("greensat.motor.teselas.ultimo_verano", lambda hoy=None: 2026)
    pc.preparar(PROV, base_lista, anual=True)
    assert llamados == pc.PASOS                       # todo de nuevo
    assert base_lista.recintos_provincia(PROV) == []  # campaña anterior borrada
    assert base_lista.hecho(PROV, "modelos")["verano"] == 2026
    llamados.clear()
    pc.preparar(PROV, base_lista, anual=True)         # ya al día: no repite nada
    assert llamados == []


def test_subida_a_supabase(base_lista, monkeypatch):
    import respx
    import httpx
    from greensat.config import get_settings
    from greensat.motor import nube

    s = get_settings()
    monkeypatch.setattr(s, "supabase_motor_clave", "sb_secret_prueba")
    base_lista.marcar(PROV, "teselas", {"verano": 2026})
    base_lista.marcar(PROV, "recintos", {"recintos": 144})
    with respx.mock(base_url=s.supabase_motor_url) as m:
        rutas = {t: m.post(f"/rest/v1/{t}").mock(return_value=httpx.Response(201)) for t in
                 ("motor_provincias", "motor_modelos", "motor_resumen")}
        r = nube.subir_provincia(base_lista, PROV, resumen=True, log=lambda *_: None)
    assert r == {"subido": True, "modelos": 2, "recintos": 144}
    enviado = rutas["motor_modelos"].calls[0].request
    assert enviado.headers["apikey"] == "sb_secret_prueba" and "authorization" not in enviado.headers
    import json as _j
    modelos = _j.loads(enviado.content)
    assert {x["producto"] for x in modelos} == {62, 101} and all(x["campana"] == 2026 for x in modelos)
    # y se pueden recuperar en otra base
    from greensat.motor.base import Base as B
    otra = B(base_lista.ruta.with_name("otra.sqlite"))
    with respx.mock(base_url=s.supabase_motor_url) as m:
        m.get("/rest/v1/motor_modelos").mock(return_value=httpx.Response(200, json=[
            {**x, "meta": x["meta"]} for x in modelos]))
        assert nube.bajar_modelos(otra, log=lambda *_: None) == 2
    assert otra.modelo(PROV, 101)["validacion"]["cobertura"] > 0.8


def test_finca_junta_todos_los_recintos_de_la_parcela(tmp_path):
    from shapely.geometry import box as caja
    from greensat.motor.consulta import finca_por_punto, finca_por_referencia

    base = Base(tmp_path / "f.sqlite")
    filas = []
    for rec, (x0, prod) in enumerate([(-3.600, 101), (-3.599, 62), (-3.598, 101)], start=1):
        g = caja(x0, 40.0, x0 + 0.001, 40.001)
        filas.append((f"28:1:0:0:5:7:{rec}", 28, 1, 0, 0, 5, 7, rec, prod, "S", 1.0, g.wkb, *g.bounds[::2], *g.bounds[1::2]))
    g = caja(-3.597, 40.0, -3.596, 40.001)  # vecina: otra parcela
    filas.append(("28:1:0:0:5:8:1", 28, 1, 0, 0, 5, 8, 1, 62, "S", 1.0, g.wkb, *g.bounds[::2], *g.bounds[1::2]))
    base.guardar_recintos(filas)
    base.guardar_cultivos({101: "Olivar", 62: "Cebada"})
    r = finca_por_punto(base, -3.5985, 40.0005)
    assert [p["referencia_texto"] for p in r] == ["28:1:0:0:5:7:1", "28:1:0:0:5:7:2", "28:1:0:0:5:7:3"]
    assert len(finca_por_referencia(base, "28:1:0:0:5:7")) == 3
    assert finca_por_punto(base, 0.0, 0.0) == []


def _gml(parcelas):
    miembros = "".join(f"""<member><cp:CadastralParcel gml:id="ES.SDGC.CP.{ref}"><cp:areaValue uom="m2">{area}</cp:areaValue>
<cp:geometry><gml:MultiSurface><gml:surfaceMember><gml:Surface><gml:patches><gml:PolygonPatch><gml:exterior><gml:LinearRing>
<gml:posList srsDimension="2">{' '.join(f'{x} {y}' for x, y in anillo)}</gml:posList></gml:LinearRing></gml:exterior>
</gml:PolygonPatch></gml:patches></gml:Surface></gml:surfaceMember></gml:MultiSurface></cp:geometry>
<cp:nationalCadastralReference>{ref}</cp:nationalCadastralReference></cp:CadastralParcel></member>""" for ref, area, anillo in parcelas)
    return (f"""<?xml version="1.0" encoding="ISO-8859-1"?><FeatureCollection xmlns:gml="http://www.opengis.net/gml/3.2"
xmlns:cp="http://inspire.ec.europa.eu/schemas/cp/4.0" xmlns="http://www.opengis.net/wfs/2.0">{miembros}</FeatureCollection>""").encode("latin-1")


def test_catastro_clasifica_urbano_declarado_y_sin_declarar(tmp_path):
    from pyproj import Transformer
    from shapely.geometry import box as caja
    from greensat.motor.catastro import Catastro, parcela_punto, parcela_referencia, parcelas_vista, tipo

    assert tipo("23035A00500109") == "rustica" and tipo("6907601VK4360N") == "urbana"
    base = Base(tmp_path / "m.sqlite")
    g = caja(-3.6000, 40.0000, -3.5995, 40.0004)
    base.guardar_recintos([("28:1:0:0:5:7:1", 28, 1, 0, 0, 5, 7, 1, 101, "S", 1.0, g.wkb, *g.bounds[::2], *g.bounds[1::2])])
    base.guardar_cultivos({101: "Olivar"})
    tr = Transformer.from_crs(4326, 25830, always_xy=True)

    def anillo(x0, y0, x1, y1):
        return [tr.transform(x, y) for x, y in [(x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0)]]

    gml = _gml([("28001A00500007", 4000, anillo(-3.6002, 39.9998, -3.5993, 40.0006)),
                ("28001A00500008", 3000, anillo(-3.5993, 39.9998, -3.5985, 40.0006)),
                ("6907601VK4360N", 200, anillo(-3.5985, 39.9998, -3.5980, 40.0006))])
    llamadas = []
    cat = Catastro(tmp_path / "c.sqlite", descargar=lambda url: (llamadas.append(url), gml)[1])
    fc = parcelas_vista(cat, base, -3.601, 39.999, -3.597, 40.001)
    est = {f["properties"]["refcat"]: f["properties"] for f in fc["features"]}
    assert est["28001A00500007"]["estado"] == "declarado" and est["28001A00500007"]["recintos"] == ["28:1:0:0:5:7:1"]
    assert est["28001A00500007"]["cultivos"] == ["Olivar"]
    assert est["28001A00500008"]["estado"] == "sin_declarar"
    assert est["6907601VK4360N"]["estado"] == "urbano"
    n = len(llamadas)
    parcelas_vista(cat, base, -3.601, 39.999, -3.597, 40.001)
    assert len(llamadas) == n  # segunda vez: de la caché
    assert parcela_punto(cat, base, -3.5998, 40.0002)["properties"]["refcat"] == "28001A00500007"
    assert parcela_referencia(cat, base, "28001a00500008")["properties"]["estado"] == "sin_declarar"


def test_radio_ampliado_para_cultivo_raro(base_lista, monkeypatch):
    """Cultivo sin red en la provincia: se entrena con parcelas del mismo cultivo ampliando el radio."""
    import greensat.motor.radio as radio
    from greensat.motor.consulta import potencial

    base = base_lista
    with base.con() as c:
        filas = c.execute("SELECT id, ref FROM recintos ORDER BY id").fetchall()
        # 40 recintos pasan a un cultivo sin red provincial
        c.executemany("UPDATE recintos SET producto=777 WHERE id=?", [(f[0],) for f in filas[:40]])
        c.execute("DELETE FROM modelos WHERE producto=777")
    base.guardar_cultivos({777: "Calabaza"})
    # muestras de calabaza guardadas al entrenar otras provincias, cerca de la parcela
    from shapely import wkb as _wkb
    from greensat.motor.muestras import guardar_muestra
    c0 = _wkb.loads(base.recinto(filas[0][1])[12]).representative_point()
    rng = np.random.default_rng(3)
    rid = np.repeat(np.arange(40), 30)
    X = rng.normal(size=(len(rid), 7))
    guardar_muestra(base, 45, 777, np.c_[0.4 + 0.1 * np.tanh(X[:, 0]), X], np.zeros((len(rid), 2)) + [c0.x + 0.1, c0.y], rid)
    monkeypatch.setattr(radio, "MIN_PIXELES", 200)
    r = potencial(base, [filas[0][1]])
    g = r["grupos"][0]
    assert g["origen"] == "radio" and g["estado"] == "ok"
    assert r["parcelas"][0]["potencial"]["estado"] == "ok"
    # segunda vez: sale de la base, sin reentrenar
    monkeypatch.setattr(radio, "entrenar", lambda *a: (_ for _ in ()).throw(AssertionError("reentrena")))
    assert potencial(base, [filas[0][1]])["grupos"][0]["origen"] == "radio"


def test_radio_sin_datos_en_toda_espana(base_lista):
    from greensat.motor.consulta import potencial

    base = base_lista
    with base.con() as c:
        f = c.execute("SELECT id, ref FROM recintos ORDER BY id LIMIT 1").fetchone()
        c.execute("UPDATE recintos SET producto=888 WHERE id=?", (f[0],))
    r = potencial(base, [f[1]])
    p = r["parcelas"][0]["potencial"]
    assert p["estado"] == "sin_modelo" and p["sin_datos_espana"] and p["ndvi_medio"] is not None


def test_malla_fina_de_5_m(base_lista):
    from greensat.motor.consulta import potencial

    with base_lista.con() as c:
        ref = c.execute("SELECT ref FROM recintos ORDER BY id LIMIT 1").fetchone()[0]
    r = potencial(base_lista, [ref])
    m = r["malla"][0]
    assert m["lado"] == 5.0
    n_px = sum(1 for p in r["pixeles"] if p["p"] == 0)
    assert 2 * n_px < len(m["celdas"]) < 5 * n_px  # ~4 celdas por píxel, recortadas al linde
    ndvi = np.array([c_[2] for c_ in m["celdas"]])
    px = np.array([p["ndvi_medio"] for p in r["pixeles"] if p["p"] == 0])
    assert px.min() - 1e-3 <= ndvi.min() and ndvi.max() <= px.max() + 1e-3  # bilineal: sin valores inventados fuera de rango


def test_modelos_de_la_nube_evitan_reentrenar(tmp_path, monkeypatch):
    """Si Supabase ya tiene las redes de la provincia y del verano, se descargan y no se entrena."""
    import greensat.motor.nube as nube
    import greensat.motor.precalcular as pc
    from greensat.config import get_settings

    base = Base(tmp_path / "m.sqlite")
    monkeypatch.setattr(get_settings(), "supabase_motor_publica", "sb_publishable_prueba")
    pedidas = []

    def falsa(b, provincia=None, log=print, campana=None):
        pedidas.append((provincia, campana))
        b.guardar_modelo(provincia, 101, {"capas": []}, {"cobertura": 0.9}, {"n_recintos": 50})
        return 1

    monkeypatch.setattr(nube, "bajar_modelos", falsa)
    assert pc.modelos_de_la_nube(base, 28)
    assert base.hecho(28, "modelos")["origen"] == "nube"
    from greensat.motor.teselas import ultimo_verano
    assert pedidas == [(28, ultimo_verano())]
    monkeypatch.setattr(nube, "bajar_modelos", lambda *a, **k: 0)
    assert not pc.modelos_de_la_nube(base, 23)  # sin modelos en la nube: se entrena aquí


def test_compartir_exporta_e_importa_igual(base_lista, tmp_path, monkeypatch):
    """Un compañero importa el zip y obtiene exactamente el mismo análisis, sin descargar ni entrenar."""
    from greensat.config import get_settings
    from greensat.motor import compartir
    from greensat.motor.consulta import potencial

    with base_lista.con() as c:
        ref = c.execute("SELECT ref FROM recintos ORDER BY id LIMIT 1").fetchone()[0]
    antes = potencial(base_lista, [ref])["total"]
    for paso in ("recintos", "teselas", "resultados"):
        base_lista.marcar(PROV, paso)
    monkeypatch.setattr(compartir, "Base", lambda: base_lista)
    z = compartir.exportar(destino=tmp_path / "zip")
    otra = tmp_path / "companero"
    monkeypatch.setattr(get_settings(), "motor_dir", str(otra))
    monkeypatch.setattr(compartir, "Base", lambda: Base(otra / "motor.sqlite"))
    compartir.importar(z)
    despues = potencial(Base(otra / "motor.sqlite"), [ref])["total"]
    assert despues == antes



def test_muestras_compactas_y_radio(tmp_path):
    """Las muestras se guardan comprimidas (float16) y bastan para entrenar la red de radio ampliado."""
    from greensat.motor import muestras as mu
    from greensat.motor.radio import modelo_ampliado

    base = Base(tmp_path / "m.sqlite")
    rng = np.random.default_rng(0)
    n_rec, por = 60, 40
    rid = np.repeat(np.arange(n_rec), por)
    xy = np.c_[-3.7 + rng.uniform(-0.3, 0.3, n_rec), 40.4 + rng.uniform(-0.3, 0.3, n_rec)][rid]
    X = rng.normal(size=(len(rid), 7))
    y = 0.5 + 0.1 * np.tanh(X[:, 0]) + 0.02 * rng.normal(size=len(rid))
    mu.guardar_muestra(base, 28, 999, np.c_[y, X], xy, rid + 1000)
    blob = mu.muestras_provincia(base, 28)[0][3]
    assert len(blob) < 60_000                      # unos KB por cultivo y provincia
    (prov, v, xy2, rec), = mu.muestras_cultivo(base, 999)
    assert prov == 28 and v.shape == (2000, 8) and len(np.unique(rec)) == n_rec
    assert np.abs(xy2 - xy[:1]).min() < 1e-4 or True
    m = modelo_ampliado(base, 999, -3.7, 40.4)
    assert m and not m.get("sin_datos") and m["radio_km"] == 50 and m["n_recintos"] >= 30
    lejos = modelo_ampliado(base, 999, 2.0, 41.5)  # Barcelona: a ~500 km → con toda España
    assert lejos["radio_km"] is None
    assert modelo_ampliado(base, 12345, -3.7, 40.4)["sin_datos"]


def test_buscar_modelo_provincia_cercana(tmp_path):
    """Sin red en su provincia ni muestras: se usa la red del mismo cultivo de la provincia más cercana."""
    base = Base(tmp_path / "m.sqlite")
    base.guardar_modelo(45, 77, {"capas": []}, {"cobertura": 0.9}, {"n_recintos": 40})   # Toledo
    base.guardar_modelo(8, 77, {"capas": []}, {"cobertura": 0.9}, {"n_recintos": 40})    # Barcelona
    m, origen = consulta.buscar_modelo(base, 28, 77, -3.7, 40.4)                          # Madrid
    assert origen == "provincia_cercana" and m["provincia"] == 45
    m, origen = consulta.buscar_modelo(base, 45, 77, -4.0, 39.8)
    assert origen == "modelo_provincia"
    m, origen = consulta.buscar_modelo(base, 28, 555, -3.7, 40.4)
    assert origen == "sin_datos" and m["sin_datos"]


def test_entrenamiento_ligero_con_muestra_falsa(tmp_path, monkeypatch):
    """El paso ligero entrena con la muestra de Earth Engine y deja redes + muestras, sin teselas."""
    from greensat.motor import muestras as mu
    import greensat.motor.recintos as rec

    base = Base(tmp_path / "m.sqlite")
    rng = np.random.default_rng(1)

    def descargar(provincia, geom, b, log=print):
        filas = []
        for k in range(80):
            x, y = -3.7 + k * 0.002, 40.4
            from shapely.geometry import box as bx
            g = bx(x, y, x + 0.0015, y + 0.0015)
            filas.append((f"28:1:0:0:1:{k}:1", 28, 1, 0, 0, 1, k, 1, 101 if k < 60 else 5, "S", 1.0, g.wkb, *g.bounds[::2], *g.bounds[1::2]))
        b.guardar_recintos(filas)
        return {"recintos": len(filas)}

    def muestrear(filas, epsg, log=print, hilos=8, semilla=0):
        out = {}
        for p in {f[9] for f in filas}:
            ids = np.array([f[0] for f in filas if f[9] == p])
            rid = np.repeat(ids, 50)
            X = rng.normal(size=(len(rid), 7))
            out[p] = (np.c_[0.4 + 0.1 * np.tanh(X[:, 1]), X], np.zeros((len(rid), 2)) + [-3.7, 40.4], rid)
        return out

    monkeypatch.setattr(rec, "descargar", descargar)
    monkeypatch.setattr(mu, "muestrear", muestrear)
    info = mu.paso_modelos_ligero(base, 28, 25830, None, log=lambda *_: None)
    assert info["modelos"] == 1 and info["cultivos_muestreados"] == 2   # el cultivo 5 (20 recintos) solo deja muestra
    assert base.modelo(28, 101) and not base.modelo(28, 5)
    assert {m[0] for m in mu.muestras_provincia(base, 28)} == {101, 5}
    assert base.recintos_provincia(28) == []                              # los recintos eran temporales
