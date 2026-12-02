"""Caché en disco de resultados de Earth Engine.

Las imágenes de Sentinel-2 llegan cada ~5 días, así que repetir un cálculo en pocas horas
devuelve lo mismo. Guardar el resultado evita esperas largas al volver a abrir una parcela.
Los ficheros van a ``backend/.cache/`` (excluido de git).
"""

from __future__ import annotations

import hashlib
import json
import time
from pathlib import Path
from typing import Any, Callable

CARPETA = Path(__file__).resolve().parent.parent / ".cache"


def clave(*partes: Any) -> str:
    return hashlib.sha1(json.dumps(partes, sort_keys=True, default=str).encode()).hexdigest()[:20]


def cacheado(tipo: str, partes: tuple, horas: float, calcular: Callable[[], Any]) -> Any:
    """Devuelve el resultado guardado si tiene menos de ``horas``; si no, lo calcula y lo guarda."""
    ruta = CARPETA / tipo / f"{clave(*partes)}.json"
    if ruta.exists() and time.time() - ruta.stat().st_mtime < horas * 3600:
        try:
            return json.loads(ruta.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            pass
    valor = calcular()
    try:
        ruta.parent.mkdir(parents=True, exist_ok=True)
        ruta.write_text(json.dumps(valor), encoding="utf-8")
    except OSError:
        pass  # sin caché el análisis sigue funcionando
    return valor
