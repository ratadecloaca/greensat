"""Cliente de la OGC API Features del SIGPAC (FEGA).

Colecciones usadas (verificadas en https://sigpac-hubcloud.es/ogcapi/collections):
  - ``recintos``           geometría del recinto + provincia/municipio/polígono/parcela/recinto
  - ``cultivo_declarado``  cultivo declarado en la PAC (parc_producto, parc_sistexp, parc_supcult…)

Licencia: CC BY 4.0. Hay que citar "© FEGA O.A." y la fecha de extracción.

Privacidad: ``cultivo_declarado`` incluye el número de expediente (``exp_num``) y datos
de ayudas. GreenSat NO los expone nunca: solo se devuelven los campos de ``PUBLIC_FIELDS``.
"""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Any

import httpx
from shapely.geometry import Point, shape

from .config import get_settings

# Campos que se pueden mostrar al usuario. Cualquier otro se descarta.
PUBLIC_FIELDS = {
    "provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto",
    "parc_producto", "parc_sistexp", "parc_supcult", "cultsecun_producto",
    "uso_sigpac", "pendiente_media", "altitud", "superficie",
}

REF_FIELDS = ("provincia", "municipio", "agregado", "zona", "poligono", "parcela", "recinto")


@dataclass
class Parcela:
    """Recinto SIGPAC con su cultivo declarado (si lo hay)."""

    referencia: dict[str, int]
    geometry: dict[str, Any]
    propiedades: dict[str, Any] = field(default_factory=dict)

    @property
    def producto(self) -> int | None:
        return self.propiedades.get("parc_producto")

    @property
    def sistema(self) -> str | None:
        """'S' secano, 'R' regadío."""
        return self.propiedades.get("parc_sistexp")

    @property
    def referencia_texto(self) -> str:
        r = self.referencia
        return ":".join(str(r.get(k, 0)) for k in REF_FIELDS)

    def to_dict(self) -> dict[str, Any]:
        return {
            "referencia": self.referencia,
            "referencia_texto": self.referencia_texto,
            "geometry": self.geometry,
            "propiedades": self.propiedades,
        }


def _public(props: dict[str, Any]) -> dict[str, Any]:
    return {k: v for k, v in props.items() if k in PUBLIC_FIELDS}


def _ref(props: dict[str, Any]) -> dict[str, int]:
    return {k: int(props.get(k) or 0) for k in REF_FIELDS}


def _bbox_around(lon: float, lat: float, radius_m: float) -> tuple[float, float, float, float]:
    dlat = radius_m / 111_320
    dlon = radius_m / (111_320 * math.cos(math.radians(lat)))
    return (lon - dlon, lat - dlat, lon + dlon, lat + dlat)


def _haversine_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    lon1, lat1, lon2, lat2 = map(math.radians, (*a, *b))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6_371_008.8 * math.asin(math.sqrt(h))


class SigpacClient:
    def __init__(self, base_url: str | None = None, client: httpx.Client | None = None):
        s = get_settings()
        self.base_url = (base_url or s.sigpac_ogcapi_url).rstrip("/")
        self._client = client or httpx.Client(timeout=s.sigpac_timeout_s)

    # ------------------------------------------------------------------ bajo nivel
    def _items(self, collection: str, *, bbox=None, limit: int = 100, **filters) -> list[dict]:
        """Descarga todas las features (paginando) de una colección."""
        params: dict[str, Any] = {"f": "json", "limit": limit, **filters}
        if bbox:
            params["bbox"] = ",".join(f"{v:.7f}" for v in bbox)
        url = f"{self.base_url}/collections/{collection}/items"
        features: list[dict] = []
        offset = 0
        while True:
            params["offset"] = offset
            r = self._client.get(url, params=params)
            r.raise_for_status()
            page = r.json().get("features", [])
            features.extend(page)
            if len(page) < limit or len(features) >= 2000:
                return features
            offset += limit

    def _cultivo_de(self, ref: dict[str, int]) -> dict[str, Any]:
        """Cultivo declarado del recinto (vacío si no se declaró en la PAC)."""
        feats = self._items("cultivo_declarado", limit=10, **ref)
        return _public(feats[0]["properties"]) if feats else {}

    # ------------------------------------------------------------------ consultas
    def por_punto(self, lon: float, lat: float) -> Parcela | None:
        """Recinto que contiene el punto (clic en el mapa)."""
        pt = Point(lon, lat)
        for f in self._items("recintos", bbox=_bbox_around(lon, lat, 25), limit=50):
            if shape(f["geometry"]).buffer(0).contains(pt):
                ref = _ref(f["properties"])
                props = _public(f["properties"]) | self._cultivo_de(ref)
                return Parcela(ref, f["geometry"], props)
        return None

    def por_referencia(self, provincia: int, municipio: int, poligono: int, parcela: int,
                       recinto: int = 1, agregado: int = 0, zona: int = 0) -> Parcela | None:
        """Búsqueda por referencia SIGPAC, la que conoce el agricultor por la PAC."""
        ref = dict(provincia=provincia, municipio=municipio, agregado=agregado, zona=zona,
                   poligono=poligono, parcela=parcela, recinto=recinto)
        feats = self._items("recintos", limit=5, **ref)
        if not feats:
            return None
        f = feats[0]
        props = _public(f["properties"]) | self._cultivo_de(ref)
        return Parcela(ref, f["geometry"], props)

    def recintos_en(self, oeste: float, sur: float, este: float, norte: float, maximo: int = 1500) -> list[dict]:
        """Lindes de los recintos de una zona (para dibujarlos en el mapa)."""
        feats = self._items("recintos", bbox=(oeste, sur, este, norte), limit=500)[:maximo]
        return [{"type": "Feature", "geometry": f["geometry"], "properties": {"ref": ":".join(
            str(int(f["properties"].get(k) or 0)) for k in REF_FIELDS)}} for f in feats]

    def vecinas(self, parcela: Parcela, radio_km: float, maximo: int) -> list[Parcela]:
        """Parcelas con el MISMO cultivo declarado dentro del radio.

        Si hay suficientes, se priorizan las del mismo sistema (secano/regadío).
        Se ordenan por distancia y se limita el número para acotar el coste en GEE.
        """
        if parcela.producto is None:
            return []
        c = shape(parcela.geometry).centroid
        origen = (c.x, c.y)
        feats = self._items("cultivo_declarado", bbox=_bbox_around(c.x, c.y, radio_km * 1000),
                            limit=200, parc_producto=parcela.producto)
        candidatas: list[tuple[float, Parcela]] = []
        for f in feats:
            props = f["properties"]
            ref = _ref(props)
            if ref == parcela.referencia or props.get("parc_producto") != parcela.producto:
                continue
            g = shape(f["geometry"])
            if g.is_empty or g.area == 0:
                continue
            d = _haversine_m(origen, (g.centroid.x, g.centroid.y))
            if d <= radio_km * 1000:
                candidatas.append((d, Parcela(ref, f["geometry"], _public(props))))
        candidatas.sort(key=lambda t: t[0])
        mismo_sistema = [p for _, p in candidatas if p.sistema == parcela.sistema]
        elegidas = mismo_sistema if len(mismo_sistema) >= 8 else [p for _, p in candidatas]
        return elegidas[:maximo]
