import httpx
import respx

from greensat.demo import GEOMETRIA
from greensat.sigpac import SigpacClient

BASE = "https://sigpac.test/ogcapi"
REF = {"provincia": 28, "municipio": 13, "agregado": 0, "zona": 0, "poligono": 11, "parcela": 14, "recinto": 2}


def feature(geom, **props):
    return {"type": "Feature", "geometry": geom, "properties": props}


def cuadrado(lon, lat, d=0.001):
    return {"type": "Polygon", "coordinates": [[[lon, lat], [lon + d, lat], [lon + d, lat + d], [lon, lat + d], [lon, lat]]]}


@respx.mock
def test_por_punto_filtra_campos_privados():
    respx.get(f"{BASE}/collections/recintos/items").mock(
        return_value=httpx.Response(200, json={"features": [feature(GEOMETRIA, **REF, altitud=503)]}))
    respx.get(f"{BASE}/collections/cultivo_declarado/items").mock(
        return_value=httpx.Response(200, json={"features": [feature(
            GEOMETRIA, **REF, parc_producto=4, parc_sistexp="R", exp_num="1328003325", parc_ayudasol="18,5")]}))
    p = SigpacClient(BASE).por_punto(-3.556, 40.0463)
    assert p is not None
    assert p.referencia_texto == "28:13:0:0:11:14:2"
    assert p.producto == 4 and p.sistema == "R"
    assert "exp_num" not in p.propiedades and "parc_ayudasol" not in p.propiedades


@respx.mock
def test_por_punto_fuera_de_recinto():
    respx.get(f"{BASE}/collections/recintos/items").mock(
        return_value=httpx.Response(200, json={"features": [feature(GEOMETRIA, **REF)]}))
    assert SigpacClient(BASE).por_punto(-3.50, 40.10) is None


@respx.mock
def test_vecinas_mismo_cultivo_y_radio():
    from greensat.sigpac import Parcela

    origen = Parcela(REF, GEOMETRIA, {"parc_producto": 4, "parc_sistexp": "R"})
    cerca = [feature(cuadrado(-3.556 + i * 0.002, 40.05), **(REF | {"parcela": 100 + i}), parc_producto=4,
                     parc_sistexp="R") for i in range(10)]
    otro_cultivo = feature(cuadrado(-3.55, 40.05), **(REF | {"parcela": 300}), parc_producto=1)
    lejos = feature(cuadrado(-3.30, 40.05), **(REF | {"parcela": 400}), parc_producto=4, parc_sistexp="R")
    misma = feature(GEOMETRIA, **REF, parc_producto=4)
    respx.get(f"{BASE}/collections/cultivo_declarado/items").mock(
        return_value=httpx.Response(200, json={"features": cerca + [otro_cultivo, lejos, misma]}))
    v = SigpacClient(BASE).vecinas(origen, radio_km=3, maximo=5)
    assert len(v) == 5
    assert all(x.producto == 4 for x in v)
    assert all(x.referencia != REF for x in v)
