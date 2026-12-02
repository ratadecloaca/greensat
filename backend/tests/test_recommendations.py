from greensat.recommendations import Indicadores, alertas, recomendaciones


def ids(avisos):
    return {a.id for a in avisos}


def test_caida_brusca_no_alerta_en_senescencia():
    assert "A1" in ids(alertas(Indicadores(ndvi=0.6, tendencia=-0.15, fase="estable")))
    assert "A1" not in ids(alertas(Indicadores(ndvi=0.4, tendencia=-0.15, fase="senescencia")))


def test_por_debajo_de_vecinas_necesita_muestra_minima():
    assert "A2" in ids(alertas(Indicadores(ndvi=0.5, percentil_vecinas=8, n_vecinas=20)))
    assert "A2" not in ids(alertas(Indicadores(ndvi=0.5, percentil_vecinas=8, n_vecinas=3)))


def test_regadio_con_estres_recomienda_revisar_riego():
    r = recomendaciones(Indicadores(ndvi=0.6, ndmi=-0.02, sistema="R", fase="crecimiento"))
    assert "R1" in ids(r)


def test_lenoso_bajo_vecinas_menciona_poda():
    r = recomendaciones(Indicadores(ndvi=0.4, ndmi=0.2, percentil_vecinas=15, n_vecinas=12,
                                    uso_sigpac="OV", fase="estable"))
    r3 = next(a for a in r if a.id == "R3")
    assert "poda" in r3.texto


def test_final_de_ciclo_solo_informa():
    r = recomendaciones(Indicadores(ndvi=0.2, ndmi=-0.1, sistema="R", fase="senescencia"))
    assert ids(r) == {"R0"}


def test_sin_incidencias():
    assert ids(recomendaciones(Indicadores(ndvi=0.7, ndmi=0.3, fase="maximo"))) == {"R6"}


def test_heterogeneidad_no_alerta_tras_la_cosecha():
    assert "A4" in ids(alertas(Indicadores(ndvi=0.5, cv_intraparcela=0.3, fase="estable")))
    assert "A4" not in ids(alertas(Indicadores(ndvi=0.36, cv_intraparcela=0.28, fase="senescencia")))
