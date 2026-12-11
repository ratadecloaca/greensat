"""Exporta los recintos SIGPAC de alrededor de la parcela de Aranjuez para la portada.

Lee del motor de GreenSat en marcha (GreenSat.bat) el cultivo declarado y la brecha de cada recinto
y los guarda en frontend/public/portada/aranjuez_vecindario.json. La portada los usa en los pasos
«Distingue cada cultivo» y «Encuentra las zonas de mejora».

Uso, desde la carpeta raíz del proyecto y con el servidor en marcha:
    backend\\.venv\\Scripts\\python backend\\exportar_vecindario_portada.py
"""
import json
import sys
import urllib.request
from collections import Counter
from pathlib import Path

URL = "http://localhost:8000/api/rapido/recintos?oeste=-3.578&sur=40.034&este=-3.538&norte=40.059"
PROPIA = "28:13:0:0:11:14:2"  # la parcela del relato: se dibuja aparte, con sus columnas
SALIDA = Path(__file__).resolve().parents[1] / "frontend" / "public" / "portada" / "aranjuez_vecindario.json"


def main() -> None:
    try:
        fc = json.load(urllib.request.urlopen(URL, timeout=120))
    except OSError as e:
        sys.exit(f"No se puede leer {URL}: ¿está GreenSat en marcha? ({e})")
    recintos = []
    for f in fc["features"]:
        p, g = f["properties"], f["geometry"]
        if p.get("ref") == PROPIA:
            continue
        anillo = g["coordinates"][0] if g["type"] == "Polygon" else g["coordinates"][0][0]
        recintos.append({"ref": p["ref"], "producto": p.get("producto"), "cultivo": p.get("cultivo"),
                         "brecha": p.get("brecha"), "pct": p.get("pct"),
                         "anillo": [[round(x, 6), round(y, 6)] for x, y in anillo]})
    datos = {"fuente": "Recintos y cultivo declarado: SIGPAC (© FEGA, CC BY 4.0). "
                       "Brecha: motor GreenSat (red neuronal por cultivo).",
             "recintos": recintos}
    SALIDA.parent.mkdir(parents=True, exist_ok=True)
    SALIDA.write_text(json.dumps(datos, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(recintos)} recintos ({sum(r['brecha'] is not None for r in recintos)} con brecha) → {SALIDA}")
    print("Cultivos:", ", ".join(f"{c} ({n})" for c, n in Counter(r["cultivo"] for r in recintos).most_common(8)))


if __name__ == "__main__":
    main()
