"""Copia en Supabase (proyecto greensat-motor) de lo que entrena el servidor local.

Se sube al terminar cada provincia:
    motor_provincias  provincia, campaña, nº de recintos y de modelos
    motor_modelos     las redes entrenadas (pesos, normalización, validación): unos KB en total
    motor_resumen     (opcional, ``--subir-resumen``) brecha y potencial por recinto

Las teselas NO se suben (son GB): se pueden volver a descargar. Con los modelos en la nube, si se
pierde el disco no hace falta reentrenar, y los compañeros pueden usar las mismas redes.

Lectura pública (no hay datos personales); escribir solo con la clave secreta, que va en .env.
"""

from __future__ import annotations

import json
from typing import Any, Callable

import httpx

from ..config import get_settings
from .base import Base
from .provincias import nombre


def _cabeceras(clave: str) -> dict[str, str]:
    h = {"apikey": clave, "Content-Type": "application/json", "Prefer": "resolution=merge-duplicates,return=minimal"}
    if not clave.startswith("sb_"):      # clave antigua service_role (JWT)
        h["Authorization"] = f"Bearer {clave}"
    return h


def disponible(lectura: bool = False) -> bool:
    """Escribir necesita la clave secreta; leer los modelos basta con la clave pública."""
    s = get_settings()
    return bool(s.supabase_motor_url and (s.supabase_motor_clave or (lectura and s.supabase_motor_publica)))


def _upsert(c: httpx.Client, tabla: str, filas: list[dict], lote: int = 2000) -> None:
    s = get_settings()
    url = f"{s.supabase_motor_url.rstrip('/')}/rest/v1/{tabla}"
    for i in range(0, len(filas), lote):
        r = c.post(url, headers=_cabeceras(s.supabase_motor_clave), content=json.dumps(filas[i:i + lote]))
        if r.status_code >= 300:
            raise RuntimeError(f"Supabase {tabla}: {r.status_code} {r.text[:200]}")


def subir_provincia(base: Base, provincia: int, resumen: bool = False,
                    log: Callable[[str], Any] = print) -> dict:
    if not disponible():
        log("   nube: sin GREENSAT_SUPABASE_MOTOR_CLAVE en .env, no se sube nada")
        return {"subido": False}
    est = base.estado().get(provincia, {})
    campana = est.get("teselas", {}).get("verano")
    if not campana:
        return {"subido": False}
    cultivos = base.nombres_cultivos()
    modelos = []
    for m in base.modelos(provincia):
        d = base.modelo(provincia, m["producto"])
        modelos.append({"provincia": provincia, "producto": d["producto"], "cultivo": cultivos.get(d["producto"]),
                        "campana": campana, "entrenado": d["entrenado"], "red": d["red"], "validacion": d["validacion"],
                        "meta": {k: v for k, v in d.items() if k not in ("provincia", "producto", "entrenado", "red", "validacion")}})
    with httpx.Client(timeout=120) as c:
        _upsert(c, "motor_provincias", [{"provincia": provincia, "nombre": nombre(provincia), "campana": campana,
                                          "recintos": est.get("recintos", {}).get("recintos"),
                                          "modelos": len(modelos)}])
        _upsert(c, "motor_modelos", modelos)
        n_res = 0
        if resumen:
            with base.con() as con:
                filas = con.execute("SELECT r.ref, r.producto, s.n_px, s.ndvi_medio, s.potencial, s.brecha FROM resultados s "
                                    "JOIN recintos r ON r.id = s.id WHERE s.provincia=?", (provincia,)).fetchall()
            datos = [{"ref": f[0], "campana": campana, "provincia": provincia, "producto": f[1], "n_px": f[2],
                      "ndvi_medio": round(f[3], 4), "potencial": round(f[4], 4), "brecha": round(f[5], 2)} for f in filas]
            _upsert(c, "motor_resumen", datos)
            n_res = len(datos)
    log(f"   nube: {len(modelos)} modelos subidos a Supabase" + (f" y {n_res} recintos" if resumen else ""))
    return {"subido": True, "modelos": len(modelos), "recintos": n_res}


def bajar_modelos(base: Base, provincia: int | None = None, log: Callable[[str], Any] = print,
                  campana: int | None = None) -> int:
    """Recupera las redes desde Supabase (lectura pública): útil en otro ordenador o tras perder el disco."""
    s = get_settings()
    url = f"{s.supabase_motor_url.rstrip('/')}/rest/v1/motor_modelos?select=*"
    if provincia is not None:
        url += f"&provincia=eq.{provincia}"
    if campana is not None:
        url += f"&campana=eq.{campana}"
    clave = s.supabase_motor_clave or s.supabase_motor_publica
    with httpx.Client(timeout=120) as c:
        r = c.get(url, headers={"apikey": clave} if clave.startswith("sb_") else _cabeceras(clave))
        r.raise_for_status()
    n = 0
    for m in r.json():
        base.guardar_modelo(m["provincia"], m["producto"], m["red"], m["validacion"], m["meta"])
        n += 1
    log(f"   nube: {n} modelos recuperados")
    return n
