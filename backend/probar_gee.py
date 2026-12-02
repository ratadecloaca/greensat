"""Prueba paso a paso del análisis con datos REALES sobre la parcela de Aranjuez.

Uso (desde la carpeta backend, con el entorno activado):
    python probar_gee.py

Cada paso se ejecuta por separado y muestra cuánto tarda, para saber exactamente
dónde falla si algo no funciona. Copia la salida completa y pásasela a Claude.
"""

import json
import time
import traceback
from datetime import date, timedelta


def paso(nombre, funcion):
    print(f"\n▶ {nombre}…", flush=True)
    t0 = time.time()
    try:
        r = funcion()
        print(f"  ✔ OK ({time.time() - t0:.1f} s)")
        return r
    except Exception as e:  # noqa: BLE001
        print(f"  ✘ ERROR ({time.time() - t0:.1f} s): {type(e).__name__}: {e}")
        traceback.print_exc(limit=2)
        return None


def main():
    from greensat import gee
    from greensat.config import get_settings
    from greensat.demo import PARCELA
    from greensat.sigpac import SigpacClient
    from greensat.weather import tiempo

    s = get_settings()
    print(f"Proyecto de Earth Engine: {s.gee_project!r}")

    paso("1. Conectar con Google Earth Engine", gee.iniciar)

    p = paso("2. Recinto SIGPAC por referencia (28-13-11-14-2)",
             lambda: SigpacClient().por_referencia(28, 13, 11, 14, 2))
    parcela = p or PARCELA
    if p:
        print(f"  Cultivo declarado: {p.producto} · sistema: {p.sistema} · campos: {sorted(p.propiedades)}")

    vecinas = paso("3. Vecinas con el mismo cultivo (radio 3 km)",
                   lambda: SigpacClient().vecinas(parcela, 3.0, s.max_neighbors)) or []
    print(f"  Vecinas encontradas: {len(vecinas)}")

    obs = paso("4. Serie Sentinel-2 de la parcela desde 2017", lambda: gee.serie_parcela(parcela.geometry)) or []
    if obs:
        print(f"  Pasadas sin nubes: {len(obs)} · primera {obs[0]['fecha']} · última {obs[-1]['fecha']} "
              f"(NDVI {obs[-1]['ndvi']:.3f})")

    px = paso("5. Píxeles de 10 m (imagen más reciente)", lambda: gee.pixeles(parcela.geometry)) or {}
    if px:
        print(f"  Píxeles: {len(px.get('pixeles', []))} · fecha imagen: {px.get('fecha')} · ventana {px.get('ventana_dias')} días")

    if vecinas:
        sub = vecinas[:10]
        v = paso("6. NDVI actual de 10 vecinas",
                 lambda: gee.ndvi_vecinas([parcela.to_dict()] + [x.to_dict() for x in sub], px.get("ventana_dias", 20)))
        if v:
            print(f"  Parcela: {v[0]} · vecinas: {[round(x, 3) if x else None for x in v[1:]]}")
        hoy = date.today()
        paso("7. Serie de las vecinas (últimos 12 meses)",
             lambda: gee.serie_vecinas([x.to_dict() for x in sub], hoy - timedelta(days=365), hoy))

    c = parcela.geometry["coordinates"][0][0]
    t = paso("8. Meteorología (Open-Meteo)", lambda: tiempo(c[0], c[1]))
    if t:
        print(f"  Lluvia 30 días: {t['lluvia_30d_mm']} mm · prevista 7 días: {t['lluvia_7d_prevista_mm']} mm")

    def completo():
        from greensat.analysis import analizar
        r = analizar(parcela)
        resumen = {k: r[k] for k in ("fecha_imagen", "actual", "maximo_propio", "pct_max_propio", "vecinas", "fase")}
        print(json.dumps(resumen, ensure_ascii=False, indent=2))
        print("  Avisos:", [a["titulo"] for a in r["alertas"]])
        print("  Recomendaciones:", [a["titulo"] for a in r["recomendaciones"]])

    def serie_v():
        from greensat.analysis import serie_de_vecinas
        v = serie_de_vecinas(parcela)
        print(f"  Periodos con dato: {sum(x is not None for x in v)} de {len(v)}")

    paso("9. Análisis completo, 1.ª vez (lo que verá la web)", completo)
    paso("10. Línea de las vecinas para la gráfica (va aparte)", serie_v)
    paso("11. Análisis completo, 2.ª vez (desde la caché)", completo)

if __name__ == "__main__":
    main()
