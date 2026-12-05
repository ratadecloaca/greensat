"""Configuración de GreenSat leída de variables de entorno (o de un fichero .env)."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="GREENSAT_", extra="ignore")

    # --- Google Earth Engine ---
    gee_project: str = "greensat"
    # Ruta a la clave JSON de la cuenta de servicio. NUNCA se sube al repositorio.
    # Si se deja vacía se usan las credenciales de `earthengine authenticate`.
    gee_service_account_key: str = ""

    # --- SIGPAC (FEGA, OGC API Features, licencia CC BY 4.0) ---
    sigpac_ogcapi_url: str = "https://sigpac-hubcloud.es/ogcapi"
    sigpac_timeout_s: float = 20.0

    # --- Meteorología (Open-Meteo, uso no comercial) ---
    open_meteo_url: str = "https://api.open-meteo.com/v1/forecast"

    # --- Parámetros del análisis ---
    soil_ndvi: float = 0.12          # NDVI de referencia de suelo desnudo
    neighbor_radius_km: float = 3.0  # radio por defecto para buscar vecinas
    max_neighbors: int = 60          # máximo de vecinas analizadas (coste en GEE)
    inner_buffer_m: float = -10.0    # buffer interior para evitar píxeles de borde
    cloud_score_threshold: float = 0.60  # Cloud Score+ (cs_cdf); más alto = más estricto
    history_start: str = "2017-04-01"    # inicio del histórico Sentinel-2 L2A

    # --- Motor rápido (todo precalculado por provincia, ver greensat/motor) ---
    motor_dir: str = "datos_motor"        # base SQLite + teselas ráster (varios GB con toda España)
    motor_ndvi_desde: int = 2019          # primer verano del NDVI medio
    motor_hilos_gee: int = 8              # teselas pedidas a la vez a Earth Engine
    motor_hilos_sigpac: int = 12          # recuadros pedidos a la vez a SIGPAC
    # Copia en la nube de las redes entrenadas (Supabase, proyecto greensat-motor).
    # La clave SECRETA (Supabase → Project Settings → API Keys → secret) va solo en .env, nunca en el repo.
    supabase_motor_url: str = "https://begrsgqfzbdwtdjfneid.supabase.co"
    supabase_motor_clave: str = ""  # clave secreta: solo en el ordenador que entrena y sube (backend/.env)
    # Clave publicable del mismo proyecto: es pública por diseño (solo deja leer lo que las políticas RLS permiten,
    # aquí los modelos). Con ella cualquier compañero descarga las redes ya entrenadas sin configurar nada.
    supabase_motor_publica: str = "sb_publishable_nSofCvJJh2earTV-5z1QZg_gRJuXsU5"

    # --- Web ---
    cors_origins: str = "http://localhost:5173,http://localhost:4173,https://ratadecloaca.github.io"


@lru_cache
def get_settings() -> Settings:
    return Settings()
