"""Zonas de mejora sobre la cuadrícula ráster (herramienta «Zonas» del proyecto de ArcGIS).

Mismos pasos que en ArcGIS, con NumPy/SciPy/rasterio:
1. Reclasificar la brecha en 4 clases (< 10 %, 10-20 %, 20-30 %, ≥ 30 %)        ← Reclassify
2. Filtro mayoritario 3 × 3                                                       ← MajorityFilter
3. Las manchas de menos de ``min_px`` píxeles se unen a la clase vecina dominante  ← Eliminate
4. Cada mancha continua → polígono, recortado al linde de la parcela              ← RasterToPolygon
"""

from __future__ import annotations

from collections import Counter
from typing import Any

import numpy as np
import shapely
from pyproj import Transformer
from rasterio.features import shapes
from scipy import ndimage
from shapely.geometry import mapping, shape

CORTES = (10.0, 20.0, 30.0)
CLASES = ["Menos del 10 %", "10 - 20 %", "20 - 30 %", "30 % o más"]


def epsg_utm(lon: float, lat: float) -> int:
    """ETRS89 UTM 29-31 en la Península y Baleares; WGS84 UTM 28N en Canarias."""
    if lat < 31:
        return 32628
    return 25800 + min(31, max(29, int((lon + 180) // 6) + 1))


def proyectar(geom, tr: Transformer):
    return shapely.transform(geom, lambda c: np.column_stack(tr.transform(c[:, 0], c[:, 1])))


def _mayoritario(c: np.ndarray, valido: np.ndarray) -> np.ndarray:
    cuentas = np.stack([ndimage.uniform_filter(((c == k) & valido).astype(float), 3, mode="constant")
                        for k in range(len(CLASES))])
    out = np.argmax(cuentas, axis=0)
    return np.where(valido, out, c)


def _fusionar_pequenas(c: np.ndarray, valido: np.ndarray, min_px: int) -> np.ndarray:
    c = c.copy()
    for _ in range(8):
        cambios = False
        for k in range(len(CLASES)):
            etiquetas, n = ndimage.label((c == k) & valido)
            if not n:
                continue
            tam = np.bincount(etiquetas.ravel())
            for e in np.nonzero(tam[1:] < min_px)[0] + 1:
                mancha = etiquetas == e
                vecinas = c[ndimage.binary_dilation(mancha) & ~mancha & valido]
                if vecinas.size:
                    c[mancha] = Counter(vecinas.tolist()).most_common(1)[0][0]
                    cambios = True
        if not cambios:
            break
    return c


def delinear(brecha: np.ndarray, ndvi: np.ndarray, potencial: np.ndarray, transform, epsg: int,
             linde_4326: dict, *, min_px: int = 6, lado_m: float = 10.0) -> list[dict[str, Any]]:
    """Zonas de una parcela. Los arrays son la ventana ráster de la parcela (NaN fuera de ella)."""
    valido = np.isfinite(brecha)
    if not valido.any():
        return []
    c = np.where(valido, np.searchsorted(CORTES, np.nan_to_num(brecha), side="right"), 0)
    c = _fusionar_pequenas(_mayoritario(c, valido), valido, min_px)

    # una etiqueta distinta por mancha (de cualquier clase)
    etiquetas = np.zeros(c.shape, np.int32)
    clase_de: dict[int, int] = {}
    siguiente = 1
    for k in range(len(CLASES)):
        lab, n = ndimage.label((c == k) & valido)
        if n:
            etiquetas[lab > 0] = lab[lab > 0] + siguiente - 1
            for e in range(n):
                clase_de[siguiente + e] = k
            siguiente += n
    ids = np.arange(1, siguiente)
    if not len(ids):
        return []
    media = lambda a: ndimage.mean(np.nan_to_num(a), etiquetas, ids)  # noqa: E731
    m_brecha, m_ndvi, m_pot = media(brecha), media(ndvi), media(potencial)
    n_px = ndimage.sum(np.ones_like(etiquetas), etiquetas, ids)

    ida = Transformer.from_crs(4326, epsg, always_xy=True)
    vuelta = Transformer.from_crs(epsg, 4326, always_xy=True)
    linde = proyectar(shape(linde_4326), ida).buffer(0)
    partes: dict[int, list] = {}
    for geom, valor in shapes(etiquetas, mask=etiquetas > 0, transform=transform, connectivity=4):
        partes.setdefault(int(valor), []).append(shape(geom))

    zonas = []
    for e, trozos in partes.items():
        pol = shapely.union_all(trozos).intersection(linde)
        if pol.is_empty:
            continue
        i = e - 1
        k = clase_de[e]
        zonas.append({
            "type": "Feature",
            "geometry": mapping(proyectar(pol.simplify(lado_m / 20), vuelta)),
            "properties": {"clase": k, "clase_nombre": CLASES[k],
                           "brecha_media": round(float(m_brecha[i]), 1),
                           "ndvi_medio": round(float(m_ndvi[i]), 3),
                           "potencial_medio": round(float(m_pot[i]), 3),
                           "ha": round(pol.area / 10_000, 2), "n_pixeles": int(n_px[i])},
        })
    zonas.sort(key=lambda z: -z["properties"]["brecha_media"])
    return zonas
