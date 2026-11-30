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
app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_origins.split(","),
                   allow_methods=["*"], allow_headers=["*"])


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


@app.get("/api/demo")
def demo():
    from .demo import generar

    return generar()
