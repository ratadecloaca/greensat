"""API web de GreenSat (FastAPI).

Arranque en desarrollo:  uvicorn greensat.api:app --reload
Documentación interactiva: http://localhost:8000/docs
"""

from __future__ import annotations

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from .config import get_settings
from .sigpac import Parcela, SigpacClient

app = FastAPI(title="GreenSat API", version="0.1.0",
              description="Vigor (NDVI) de parcelas agrícolas frente a sus vecinas.")
# allow_private_network: Chrome exige este permiso cuando una web publicada (GitHub Pages)
# llama a un servidor en el propio ordenador (localhost).
app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_origins.split(","),
                   allow_methods=["*"], allow_headers=["*"], allow_private_network=True)


class AnalisisPeticion(BaseModel):
    referencia: dict[str, int]
    geometry: dict
    propiedades: dict = Field(default_factory=dict)
    radio_km: float | None = Field(None, ge=0.5, le=10)


@app.get("/api/salud")
def salud() -> dict:
    return {"ok": True}


@app.get("/api/parcela/punto")
def parcela_por_punto(lon: float = Query(..., ge=-18.5, le=4.5), lat: float = Query(..., ge=27.5, le=44)):
    p = SigpacClient().por_punto(lon, lat)
    if p is None:
        raise HTTPException(404, "No hay ningún recinto SIGPAC en ese punto")
    return p.to_dict()


@app.get("/api/recintos")
def recintos(oeste: float, sur: float, este: float, norte: float):
    """Lindes de los recintos SIGPAC visibles en el mapa (solo con zoom cercano)."""
    if (este - oeste) * (norte - sur) > 0.004:
        raise HTTPException(400, "Zona demasiado grande: acerca más el mapa")
    return {"type": "FeatureCollection", "features": SigpacClient().recintos_en(oeste, sur, este, norte)}


@app.get("/api/parcela/referencia")
def parcela_por_referencia(provincia: int, municipio: int, poligono: int, parcela: int,
                           recinto: int = 1, agregado: int = 0, zona: int = 0):
    p = SigpacClient().por_referencia(provincia, municipio, poligono, parcela, recinto, agregado, zona)
    if p is None:
        raise HTTPException(404, "No se encuentra esa referencia SIGPAC")
    return p.to_dict()


@app.post("/api/analisis")
def analisis(pet: AnalisisPeticion):
    from .analysis import analizar

    parcela = Parcela(pet.referencia, pet.geometry, pet.propiedades)
    try:
        return analizar(parcela, pet.radio_km)
    except Exception as e:  # errores de Earth Engine: se devuelven legibles a la web
        raise HTTPException(502, f"No se pudo completar el análisis: {e}") from e


@app.post("/api/analisis/serie-vecinas")
def analisis_serie_vecinas(pet: AnalisisPeticion):
    """Línea de las vecinas en la gráfica. Va aparte porque es el cálculo más lento."""
    from .analysis import serie_de_vecinas

    try:
        return {"vecinas": serie_de_vecinas(Parcela(pet.referencia, pet.geometry, pet.propiedades), pet.radio_km)}
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, f"No se pudo calcular la serie de las vecinas: {e}") from e


@app.get("/api/demo")
def demo():
    from .demo import generar

    return generar()


# ----------------------------------------------------------------------------- motor rápido
import httpx as _httpx  # noqa: E402
from fastapi.responses import JSONResponse as _JSON  # noqa: E402


@app.exception_handler(_httpx.TransportError)
async def _sin_conexion(_req, exc):  # Catastro, SIGPAC o Supabase no responden (caída de internet)
    return _JSON(status_code=503, content={"detail": "Sin conexión con los servicios públicos (Catastro/SIGPAC). "
                                                      "Revisa internet y vuelve a intentarlo."})


from .motor.api import router as _router_rapido  # noqa: E402

app.include_router(_router_rapido)

# App de escritorio: si la web está compilada (frontend/dist), el mismo servidor la sirve en
# http://localhost:8000 y no hace falta nada más (ver GreenSat.bat).
from pathlib import Path as _Path  # noqa: E402

_WEB = _Path(__file__).resolve().parents[2] / "frontend" / "dist"
if _WEB.is_dir():
    from fastapi.staticfiles import StaticFiles  # noqa: E402

    app.mount("/", StaticFiles(directory=_WEB, html=True), name="web")
