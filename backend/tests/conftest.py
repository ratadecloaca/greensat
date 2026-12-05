import pytest


@pytest.fixture(autouse=True)
def sin_nube(monkeypatch):
    """Los tests nunca escriben en el Supabase real aunque .env tenga la clave."""
    from greensat.config import get_settings

    monkeypatch.setattr(get_settings(), "supabase_motor_clave", "")
    monkeypatch.setattr(get_settings(), "supabase_motor_publica", "")


@pytest.fixture(autouse=True)
def sin_internet(monkeypatch):
    """Sin SIGPAC ni Earth Engine reales: los tests usan las teselas y recintos sintéticos de la base."""
    import greensat.motor.recintos as rec
    import greensat.motor.teselas as tes

    monkeypatch.setattr(rec, "asegurar_zona", lambda *a, **k: 0)
    monkeypatch.setattr(tes, "asegurar", lambda *a, **k: 0)
