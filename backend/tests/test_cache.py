from greensat import cache


def test_cache_reutiliza_el_resultado(tmp_path, monkeypatch):
    monkeypatch.setattr(cache, "CARPETA", tmp_path)
    llamadas = []
    calcular = lambda: llamadas.append(1) or {"ndvi": 0.5}  # noqa: E731
    assert cache.cacheado("x", ("a",), 1, calcular) == {"ndvi": 0.5}
    assert cache.cacheado("x", ("a",), 1, calcular) == {"ndvi": 0.5}
    assert len(llamadas) == 1
    cache.cacheado("x", ("b",), 1, calcular)
    assert len(llamadas) == 2
