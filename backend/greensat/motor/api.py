"""Endpoints del motor rápido (/api/rapido/*). Solo leen la base local: responden al instante."""

from __future__ import annotations

from functools import lru_cache

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from .base import Base

router = APIRouter(prefix="/api/rapido", tags=["motor rápido"])


@lru_cache
def base() -> Base:
    return Base()


@lru_cache
def catastro():
    from .catastro import Catastro

    return Catastro()


class PotencialPeticion(BaseModel):
    refs: list[str] = Field(..., min_length=1, max_length=200,
                            description="Referencias SIGPAC 'prov:mun:agr:zona:pol:parc:rec'")


@router.get("/estado")
def estado():
    """Provincias preparadas y modelos entrenados."""
    from .consulta import estado as e

    return e(base())


@router.get("/parcela/punto")
def parcela_por_punto(lon: float = Query(..., ge=-18.5, le=4.5), lat: float = Query(..., ge=27.5, le=44)):
    from .consulta import parcela_por_punto as f

    p = f(base(), lon, lat)
    if p is None:
        raise HTTPException(404, "No hay ningún recinto con cultivo declarado en ese punto "
                                 "(o su provincia aún no está preparada)")
    return p


@router.get("/catastro")
def catastro_vista(oeste: float, sur: float, este: float, norte: float):
    """Todas las parcelas catastrales de la vista, marcadas según el SIGPAC (urbano / declarado / sin declarar)."""
    from .catastro import parcelas_vista

    if (este - oeste) * (norte - sur) > 0.0008:
        raise HTTPException(400, "Zona demasiado grande: acerca más el mapa")
    try:
        return parcelas_vista(catastro(), base(), oeste, sur, este, norte)
    except Exception as e:  # noqa: BLE001
        raise HTTPException(502, f"El Catastro no responde ahora mismo ({type(e).__name__}). Prueba de nuevo.") from e


@router.get("/catastro/punto")
def catastro_punto(lon: float = Query(..., ge=-18.5, le=4.5), lat: float = Query(..., ge=27.5, le=44)):
    from .catastro import parcela_punto

    p = parcela_punto(catastro(), base(), lon, lat)
    if p is None:
        raise HTTPException(404, "No hay ninguna parcela catastral en ese punto")
    return p


@router.get("/catastro/referencia")
def catastro_referencia(refcat: str = Query(..., min_length=14, max_length=20)):
    from .catastro import parcela_referencia

    p = parcela_referencia(catastro(), base(), refcat)
    if p is None:
        raise HTTPException(404, "El Catastro no tiene ninguna parcela con esa referencia")
    return p


@router.get("/finca/punto")
def finca_por_punto(lon: float = Query(..., ge=-18.5, le=4.5), lat: float = Query(..., ge=27.5, le=44)):
    """Todos los recintos de la parcela SIGPAC que hay en el punto."""
    from .consulta import finca_por_punto as f

    r = f(base(), lon, lat)
    if not r:
        raise HTTPException(404, "No hay ninguna parcela con cultivo declarado en ese punto "
                                 "(o su provincia aún no está preparada)")
    return r


@router.get("/finca/referencia")
def finca_por_referencia(ref: str):
    from .consulta import finca_por_referencia as f

    r = f(base(), ref)
    if not r:
        raise HTTPException(404, "Esa parcela no está en la base (o su provincia aún no está preparada)")
    return r


@router.get("/parcela/referencia")
def parcela_por_referencia(ref: str):
    from .consulta import parcela_por_referencia as f

    p = f(base(), ref)
    if p is None:
        raise HTTPException(404, "Esa referencia no está en la base (o su provincia aún no está preparada)")
    return p


@router.get("/recintos")
def recintos(oeste: float, sur: float, este: float, norte: float):
    """Recintos de la vista con su brecha precalculada (con zoom de pueblo o más cerca)."""
    from .consulta import recintos_mapa

    if (este - oeste) * (norte - sur) > 0.05:
        raise HTTPException(400, "Zona demasiado grande: acerca más el mapa")
    return recintos_mapa(base(), oeste, sur, este, norte)


@router.post("/potencial")
def potencial(pet: PotencialPeticion):
    from .consulta import potencial as f

    return f(base(), list(dict.fromkeys(pet.refs)))
