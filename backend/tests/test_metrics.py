from datetime import date, timedelta

import pytest

from greensat import metrics as m


def test_percentil_y_rango():
    v = [0.1, 0.2, 0.3, 0.4, 0.5]
    assert m.percentil(v, 50) == pytest.approx(0.3)
    assert m.percentil(v, 100) == pytest.approx(0.5)
    assert m.rango_percentil(0.35, v) == pytest.approx(60)
    assert m.rango_percentil(0.3, v) == pytest.approx(50)  # empate cuenta la mitad


def test_pct_hacia_maximo_acotado():
    assert m.pct_hacia_maximo(0.12, 0.82, 0.12) == 0
    assert m.pct_hacia_maximo(0.47, 0.82, 0.12) == pytest.approx(50)
    assert m.pct_hacia_maximo(0.95, 0.82, 0.12) == 100
    assert m.pct_hacia_maximo(0.05, 0.82, 0.12) == 0


def test_maximo_historico_ignora_picos_aislados():
    obs = [m.Obs(date(2020, 1, 1) + timedelta(days=5 * i), 0.6) for i in range(40)]
    obs.append(m.Obs(date(2020, 9, 1), 0.99))  # imagen con ruido
    assert m.maximo_historico(obs, hasta=date(2025, 1, 1)) == pytest.approx(0.6)
    assert m.maximo_historico(obs[:5], hasta=date(2025, 1, 1)) is None  # poco histórico


def test_compuestos_y_tendencia():
    inicio = date(2026, 1, 1)
    obs = [m.Obs(inicio + timedelta(days=d), 0.3 + d * 0.005) for d in range(0, 60, 5)]
    serie = m.compuestos(obs, inicio, inicio + timedelta(days=59))
    assert len(serie) == 6 and all(s["ndvi"] is not None for s in serie)
    assert m.tendencia(serie) > 0
    assert m.fase(serie) == "crecimiento"


def test_fase_senescencia():
    serie = [{"ndvi": v} for v in (0.5, 0.7, 0.8, 0.82, 0.7, 0.6, 0.45)]
    assert m.fase(serie) == "senescencia"
