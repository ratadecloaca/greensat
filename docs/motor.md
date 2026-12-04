# Motor rápido: todo precalculado por provincia

Objetivo: que la app calcule el potencial de **cualquier parcela de España al instante**.
Lo pesado (descargar datos, calcular covariables, entrenar la red) se hace **una vez por provincia**
en el ordenador que hace de servidor; cuando el usuario elige parcelas, solo se lee del disco.

## Uso

```
Precalcular.bat 28 23        # Madrid y Jaén
Precalcular.bat --todas      # toda España (varias horas; se puede cortar y relanzar)
Precalcular.bat --estado     # qué provincias están listas
GreenSat.bat                 # abre la app (web + motor) en http://localhost:8000
```

Para entrenar con PyTorch (el script del proyecto) además:
`backend\.venv\Scripts\pip install -r backend\requirements-entrenamiento.txt --index-url https://download.pytorch.org/whl/cpu`.
Sin PyTorch se entrena la misma red con NumPy.

## Pasos por provincia (`backend/greensat/motor/precalcular.py`)

| Paso | Qué hace | Equivale en ArcGIS a |
|---|---|---|
| 1 · recintos | Todos los recintos con cultivo declarado, en recuadros de ~3 km y 12 hilos, a una base SQLite con índice espacial R*Tree. Nombres de cultivo del FEGA | `descarga_sigpac.py` |
| 2 · teselas | Rásteres de 8 × 8 km a 10 m con NDVI de verano (15 jun - 15 sep, mediana de cada verano y media desde 2019), su variación entre años, altitud, pendiente, orientación (cos y sen), TWI y clima medio. Calculados en Earth Engine y guardados en disco | `descarga_sentinel.py`, `descarga_mde.py`, herramienta *Covariables* |
| 3 · modelos | Una red por cultivo con la arquitectura de `RedNeuronal.pyt` (8 neuronas tanh, pinball τ = 0,90), entrenada con píxeles del núcleo de los recintos repartidos por toda la provincia. Validación 80/20 con cobertura global y por tramos | `RedNeuronal.pyt` · *Por cultivo* |
| 4 · resultados | NDVI medio, potencial y brecha de **todos** los recintos de la provincia, para pintar el mapa | *Predecir* |

**Actualización anual** (una vez al año, después del 15 de septiembre): `Precalcular.bat --todas --anual`.
Rehace cada provincia con la nueva campaña PAC y el nuevo verano (nuevos recintos, teselas, redes y
resultados); las que ya están al día se saltan. Las teselas de cada campaña van en su carpeta
(`datos_motor/teselas/<año>/`) y las de años anteriores se pueden borrar después.

Cada paso se guarda al terminar: si se corta, al relanzar sigue por donde iba. Mientras trabaja,
Windows no entra en reposo.

## En cada consulta (`backend/greensat/motor/consulta.py`)

1. Parcela por clic: búsqueda en el índice espacial local.
2. Píxeles de la parcela: lectura de las teselas que toca (misma cuadrícula, se unen sin remuestrear).
3. Red de su provincia y cultivo aplicada con NumPy (milisegundos), brecha y zonas de mejora
   (reclasificar, filtro mayoritario, eliminar manchas pequeñas, polígonos; como la herramienta *Zonas*).

Ni SIGPAC ni Earth Engine intervienen en la consulta.

## Copia en Supabase (proyecto `greensat-motor`)

Al terminar cada provincia se suben a Supabase sus **redes entrenadas** (tabla `motor_modelos`: pesos,
normalización y validación; unos KB) y el estado de la provincia (`motor_provincias`). Con
`--subir-resumen`, también la brecha de cada recinto (`motor_resumen`; solo para provincias piloto,
porque toda España no cabe en el plan gratuito). Las teselas no se suben: se vuelven a descargar.

- Esquema: `supabase/motor.sql`. Lectura pública; escribir solo con la clave secreta.
- Para activarlo: en `backend/.env`, `GREENSAT_SUPABASE_MOTOR_CLAVE=` con la clave **secret** del
  proyecto (Supabase → Project Settings → API Keys). Nunca en el repositorio.
- `Precalcular.bat --subir` sube lo ya entrenado; `nube.bajar_modelos()` recupera las redes en otro ordenador.

## Espacio y tiempo

- Teselas: enteros de 16 bits comprimidos, ~5-10 MB cada una. Una provincia, unos pocos GB; toda
  España, del orden de decenas de GB (solo se descargan teselas con cultivos).
- Tiempo: lo marca Earth Engine en el paso 2 (8 teselas a la vez). Se mide en la primera provincia.

## Diferencias con ArcGIS (y por qué)

- **MDE**: Copernicus 30 m en vez del MDE 5 m del IGN, y TWI con el área drenada de MERIT Hydro:
  sirve para toda España sin procesar hidrología local. Línea futura: TWI con el MDE 5 m.
- **Orientación** como coseno y seno (en grados, 359° y 1° parecían opuestos).
- **Clima medio** (WorldClim) como entrada extra: el modelo es de toda la provincia y debe distinguir
  sierra y vega.
- **Lote y épocas**: con decenas de miles de píxeles por cultivo (no cientos de miles) el lote es de
  512 y las épocas se ajustan para dar ~3000 pasos de Adam.
