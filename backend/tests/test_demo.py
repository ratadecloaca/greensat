from greensat.demo import generar


def test_demo_tiene_todo_lo_que_usa_la_web():
    r = generar()
    assert r["demo"] is True
    assert 600 < len(r["pixeles"]) < 900          # ~7,7 ha a 10 m
    assert 0 < r["pct_max_propio"] <= 100
    assert r["vecinas"]["n"] == 26 and 0 <= r["vecinas"]["percentil"] <= 100
    assert len(r["serie"]) >= 36
    assert {"fecha", "ndvi", "historico", "vecinas"} <= r["serie"][-1].keys()
    assert r["alertas"] or r["recomendaciones"]
    assert "exp_num" not in r["parcela"]["propiedades"]
