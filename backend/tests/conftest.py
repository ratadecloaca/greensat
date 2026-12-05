import pytest


@pytest.fixture(autouse=True)
def sin_nube(monkeypatch):
    """Los tests nunca escriben en el Supabase real aunque .env tenga la clave."""
    from greensat.config import get_settings

    monkeypatch.setattr(get_settings(), "supabase_motor_clave", "")
    monkeypatch.setattr(get_settings(), "supabase_motor_publica", "")
