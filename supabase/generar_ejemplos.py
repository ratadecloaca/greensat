"""Genera supabase/ejemplos.sql: agricultores de EJEMPLO para la demo de Agrofriends.

Uso:  cd backend && python ../supabase/generar_ejemplos.py > ../supabase/ejemplos.sql
Los perfiles son ficticios (es_ejemplo = true). Las parcelas son recintos reales del SIGPAC
con valores de NDVI simulados.
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))
from greensat.demo import generar_portada  # noqa: E402

U = lambda n: f"00000000-0000-4000-8000-{n:012d}"  # noqa: E731
q = lambda t: "'" + str(t).replace("'", "''") + "'"  # noqa: E731

AGRICULTORES = [
    # n, nombre, apellidos, municipio, lon, lat, cultivos, zona de la portada
    (1, "Lucía", "Pérez Gil", "Aranjuez", -3.6024, 40.0323, ["Maíz", "Alfalfa"], "aranjuez"),
    (2, "Amparo", "Vidal Ferrer", "Alzira", -0.4350, 39.1510, ["Cítricos", "Caqui"], "valencia"),
    (3, "Manuel", "Ortega Ruiz", "Úbeda", -3.3700, 38.0133, ["Olivar"], "jaen"),
    (4, "Iñaki", "Sáenz Arnedo", "Haro", -2.8476, 42.5768, ["Viñedo"], "rioja"),
    (5, "Rosa", "Martín Sanz", "Chinchón", -3.4223, 40.1407, ["Viñedo", "Olivar"], None),
    (6, "Javier", "López Mora", "Colmenar de Oreja", -3.3853, 40.1063, ["Cereal", "Olivar"], None),
    (7, "Carmen", "Ruiz Navarro", "Ocaña", -3.4993, 39.9575, ["Cereal", "Girasol"], None),
    (8, "Pedro", "Gómez Sáez", "Carcaixent", -0.4483, 39.1220, ["Cítricos"], None),
    (9, "Antonio", "Jiménez Cano", "Baeza", -3.4705, 37.9935, ["Olivar"], None),
    (10, "Elena", "Fernández Ochoa", "Briones", -2.7838, 42.5434, ["Viñedo", "Cereal"], None),
]
PUBLICACIONES = [
    (1, "texto", "Primer riego por aspersión de la campaña. Esta semana toca revisar la esquina norte, que va más lenta.", "publica", 2),
    (1, "auto", "La parcela «Vega de Aranjuez» está en el 79 % de su máximo histórico.", "seguidores", 1),
    (2, "texto", "Terminado el aclareo. ¿Alguien de la zona ha probado el goteo enterrado en naranjos?", "publica", 3),
    (3, "texto", "Floración muy buena este año en La Loma. Compartiendo la evolución con la cooperativa.", "publica", 4),
    (4, "texto", "Brotación algo retrasada en las cepas viejas; comparando con los vecinos de Briones.", "publica", 2),
    (5, "texto", "Vendimia temprana prevista si sigue este calor. ¿Cómo lo veis por Colmenar?", "publica", 5),
    (6, "texto", "Cebada ya en el granero. Año corto de lluvias pero sin sustos.", "publica", 6),
    (7, "texto", "Girasol nacido de forma muy irregular; voy a mirar el NDVI parcela por parcela.", "publica", 8),
    (8, "texto", "Hoy empezamos a recoger clementinas en Carcaixent.", "publica", 9),
    (9, "texto", "Poda terminada. El olivar de regadío va muy por delante del de secano este año.", "publica", 10),
    (10, "texto", "Visita de la DOCa a las parcelas de Briones. Todo en orden.", "publica", 12),
]
COSECHAS = [  # n, campaña, kg, kg/ha, visibilidad, días atrás
    (1, 2025, 98000, 12740, "publica", 30),
    (3, 2025, 52000, 5940, "seguidores", 40),
    (6, 2026, 31500, 3500, "publica", 7),
]
SIGUEN = [(1, 5), (5, 1), (1, 6), (6, 1), (1, 7), (7, 1), (2, 8), (8, 2), (3, 9), (9, 3), (4, 10), (10, 4), (5, 6), (6, 5)]

zonas = {z["id"]: z for z in generar_portada()["zonas"]}
out = ["-- Agricultores de EJEMPLO (ficticios) para la demo de Agrofriends. Generado por generar_ejemplos.py",
       "-- Se puede ejecutar más de una vez: borra y vuelve a crear los ejemplos.",
       "delete from public.perfiles where es_ejemplo;", ""]
for n, nom, ape, mun, lon, lat, cult, _ in AGRICULTORES:
    out.append(f"insert into public.perfiles (id, nombre, apellidos, municipio, lon, lat, es_ejemplo) values "
               f"({q(U(n))}, {q(nom)}, {q(ape)}, {q(mun)}, {lon}, {lat}, true);")
    arr = "array[" + ", ".join(q(c) for c in cult) + "]"
    out.append(f"insert into public.perfiles_privado (id, cultivos) values ({q(U(n))}, {arr});")
out.append("")
for n, *_rest, zona in AGRICULTORES:
    if not zona:
        continue
    z = zonas[zona]
    ref = dict(zip(["provincia", "municipio", "poligono", "parcela", "recinto"], map(int, z["referencia"].split(" · "))))
    ref |= {"agregado": 0, "zona": 0}
    sup = {"aranjuez": 76900, "valencia": 19100, "jaen": 87600, "rioja": 16900}[zona]
    out.append(
        "insert into public.parcelas (id, usuario, nombre, referencia, ref_texto, geometry, cultivo, sistema, superficie_m2, "
        "ultimo_ndvi, ultimo_pct_max, ultimo_percentil, fecha_imagen) values "
        f"({q(U(100 + n))}, {q(U(n))}, {q(z['zona'].split(' (')[0])}, {q(json.dumps(ref))}::jsonb, "
        f"{q(':'.join(str(ref[k]) for k in ['provincia', 'municipio', 'agregado', 'zona', 'poligono', 'parcela', 'recinto']))}, "
        f"{q(json.dumps(z['geometry']))}::jsonb, {z['producto']}, {q(z['sistema'])}, {sup}, {z['ndvi']}, "
        f"{75 + n * 3}, {40 + n * 9}, current_date - 3);")
out.append("")
for n, tipo, texto, vis, dias in PUBLICACIONES:
    out.append(f"insert into public.publicaciones (autor, tipo, texto, visibilidad, creado) values "
               f"({q(U(n))}, {q(tipo)}, {q(texto)}, {q(vis)}, now() - interval '{dias} days');")
for n, camp, kg, kgha, vis, dias in COSECHAS:
    parcela = q(U(100 + n)) if n in (1, 2, 3, 4) else "null"
    out.append(f"insert into public.publicaciones (autor, tipo, texto, parcela, campana, kg, kg_ha, visibilidad, creado) values "
               f"({q(U(n))}, 'cosecha', 'Cosecha registrada', {parcela}, {camp}, {kg}, {kgha}, {q(vis)}, now() - interval '{dias} days');")
out.append("")
for a, b in SIGUEN:
    out.append(f"insert into public.seguimientos (seguidor, seguido, estado) values ({q(U(a))}, {q(U(b))}, 'aceptado') "
               "on conflict (seguidor, seguido) do update set estado = 'aceptado';")
print("\n".join(out))
