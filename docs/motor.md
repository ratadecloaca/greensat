# Motor rápido: bajo demanda, para toda España

Objetivo: calcular el potencial de **cualquier parcela de España** sin descargar provincias enteras.
Solo se entrena una vez al año (una persona) y en disco quedan unos MB; el resto se pide al momento.

## Uso

```
GreenSat.bat              # abre la app (web + motor) en http://localhost:8000
Entrenar_Espana.bat       # (una vez al año, una persona) entrena todas las provincias y las sube a Supabase
Precalcular.bat 28 23     # entrenar solo Madrid y Jaén
Precalcular.bat --estado  # qué provincias están entrenadas
```

Para entrenar con PyTorch (el script del proyecto) además:
`backend\.venv\Scripts\pip install -r backend\requirements-entrenamiento.txt --index-url https://download.pytorch.org/whl/cpu`.
Sin PyTorch se entrena la misma red con NumPy.

## Entrenamiento por provincia (`backend/greensat/motor/muestras.py`)

| Paso | Qué hace | Equivale en ArcGIS a |
|---|---|---|
| Recintos | Recintos con cultivo declarado de la provincia (OGC API del FEGA) en una base **temporal** | `descarga_sigpac.py` |
| Muestra | Hasta 250 recintos por cultivo repartidos por la provincia, sin la franja de 10 m del linde; Earth Engine devuelve unos píxeles de cada uno con NDVI de verano (media 2019-último verano), su variación, altitud, pendiente, orientación (cos y sen), TWI y clima medio | `descarga_sentinel.py`, `descarga_mde.py`, *Covariables*, buffer -10 m |
| Red | Una por cultivo con la arquitectura de `RedNeuronal.pyt` (8 neuronas tanh, pinball τ = 0,90). Validación 80/20 con cobertura | `RedNeuronal.pyt` · *Por cultivo* |
| Subida | Redes y muestras compactas (float16) a Supabase | — |

Las peticiones a Earth Engine van en lotes de 8 recintos cercanos (16 en paralelo, con un plazo máximo
por petición): los lotes de cientos de recintos se quedaban colgados en el servidor.

**Actualización anual** (después del 15 de septiembre): `Precalcular.bat --todas --anual`.

## En cada consulta (`backend/greensat/motor/consulta.py`)

1. Parcelas del Catastro (WFS INSPIRE) y recintos SIGPAC de la zona: se piden la primera vez y quedan en caché.
2. Píxeles: teselas de 1 km pedidas a Earth Engine al pulsar *Calcular* (unos segundos) y guardadas en caché.
3. Red del cultivo, en este orden: la de su provincia (local o bajada de Supabase) → una entrenada al momento
   con las muestras del mismo cultivo a 50, 100, 200, 400 km o toda España → la de la provincia más cercana
   con ese cultivo → si no hay datos en ninguna parte, se avisa.
4. Brecha píxel a píxel y zonas de mejora (reclasificar, filtro mayoritario, eliminar manchas, polígonos;
   como la herramienta *Zonas*).

## Supabase (proyecto `greensat-motor`)

Tablas `motor_modelos` (redes), `motor_muestras` (muestras para el radio ampliado) y `motor_provincias`.
Lectura pública con la clave *publishable* (ya incluida en la app); escribir solo con la clave **secret**
en `backend/.env` (`GREENSAT_SUPABASE_MOTOR_CLAVE=`), nunca en el repositorio.

## Espacio

- Supabase: unos KB por red y decenas de KB por muestra; toda España, decenas de MB.
- Cada ordenador: solo la caché de las zonas consultadas (unos MB).

## Diferencias con ArcGIS (y por qué)

- **MDE**: Copernicus 30 m en vez del MDE 5 m del IGN, y TWI con el área drenada de MERIT Hydro:
  sirve para toda España sin procesar hidrología local. Línea futura: TWI con el MDE 5 m.
- **Orientación** como coseno y seno (en grados, 359° y 1° parecían opuestos).
- **Clima medio** (WorldClim) como entrada extra: el modelo es de toda la provincia y debe distinguir
  sierra y vega.
- **Lote y épocas**: con decenas de miles de píxeles por cultivo (no cientos de miles) el lote es de
  512 y las épocas se ajustan para dar ~3000 pasos de Adam.
