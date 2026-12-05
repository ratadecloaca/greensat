# GreenSat 

https://ratadecloaca.github.io/greensat/#

**El vigor de tu parcela, visto desde el satélite.**

GreenSat es una web para agricultores que muestra cómo de verde (índice NDVI) está una parcela
agrícola comparada con las parcelas vecinas que tienen el mismo cultivo, y qué porcentaje le queda
para llegar a su máximo nivel de vegetación. Incluye una capa social, *Agrofriends*, para encontrar
agricultores cercanos y seguir sus novedades.

Trabajo académico · Ingeniería GIS · Universidad Politécnica de Madrid.

## Qué hace

- **Portada cinematográfica**: la cámara desciende desde el espacio hasta una parcela real siguiendo el scroll,
  explica el funcionamiento y recorre zonas de España (Valencia, Jaén, La Rioja) con agricultores ficticios.
- **Elige tu parcela** haciendo clic en el mapa o con su referencia SIGPAC
  (provincia · municipio · polígono · parcela · recinto).
- **Escaneo 3D**: cada píxel de 10 × 10 m de Sentinel-2 se convierte en una columna. El usuario
  elige qué representan el color y la altura: NDVI, diferencia con las vecinas, % del máximo o humedad (NDMI).
- **Dos porcentajes**: frente al máximo histórico de la propia parcela (desde 2017) y frente a las
  mejores vecinas actuales (percentil 95) con el **mismo cultivo declarado** en un radio de 3 km.
- **Evolución de la campaña**: tu parcela frente a la mediana de tus vecinas y a tus años anteriores.
- **Avisos y recomendaciones** con reglas agronómicas fijas y explicables.
- **Tiempo y humedad**: lluvia de los últimos 30 días, previsión a 7 días y NDMI.

## Motor rápido (potencial con la red neuronal, toda España)

Modo **Potencial** del mapa: cada recinto coloreado por su margen de mejora y, al elegir parcelas,
potencial, brecha píxel a píxel y zonas de mejora **al instante**. Todo se precalcula por provincia
en el ordenador que hace de servidor (`Precalcular.bat 28 23` o `--todas`) y la app se abre con
`GreenSat.bat`. Detalles en [docs/motor.md](docs/motor.md).

## Estructura

```
backend/    API en Python (FastAPI) + Google Earth Engine + SIGPAC
  greensat/
    sigpac.py           cliente de la OGC API del FEGA (recintos y cultivo declarado)
    gee.py              índices Sentinel-2 en Earth Engine (único módulo que usa GEE)
    metrics.py          cálculos puros: percentiles, % del máximo, fase, tendencia
    recommendations.py  reglas de avisos y recomendaciones
    weather.py          lluvia y temperatura (Open-Meteo)
    analysis.py         orquesta el análisis completo
    demo.py             datos de demostración (simulados) sobre un recinto real
    api.py              endpoints REST
  tests/                pytest (sin conexión: SIGPAC simulado con respx)
frontend/   web (React + MapLibre + deck.gl)
docs/       requisitos, arquitectura, metodología y fuentes
```

## Puesta en marcha

### Web en modo demostración (sin backend)

```bash
cd frontend
npm install
npm run demo         # genera public/demo/*.json (necesita Python con shapely, httpx y pydantic-settings)
npm run dev          # http://localhost:5173
```

Sin `VITE_API_URL`, la web usa `public/demo/analisis.json`: geometría **real** de un recinto de
Aranjuez y valores **simulados** (siempre señalados en pantalla).

### Backend con datos reales

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env              # y rellena GREENSAT_GEE_PROJECT
earthengine authenticate          # una vez, con la cuenta UPM que tiene el proyecto GEE
uvicorn greensat.api:app --reload # http://localhost:8000/docs
pytest                            # tests
```

Después, en `frontend/.env.local`:

```
VITE_API_URL=http://localhost:8000
```

> **Nunca subas claves al repositorio.** La clave JSON de la cuenta de servicio de Earth Engine
> va fuera del repo y se indica con `GREENSAT_GEE_SERVICE_ACCOUNT_KEY`. `.gitignore` ya excluye
> `*.json` de claves y `.env`.

## Fuentes de datos y licencias

| Dato | Fuente | Licencia |
|---|---|---|
| Recintos y cultivo declarado | FEGA – SIGPAC (OGC API) | CC BY 4.0 · "© FEGA O.A." |
| Imágenes | Copernicus Sentinel-2 L2A vía Google Earth Engine | Datos Copernicus libres |
| Máscara de nubes | Google Cloud Score+ | Catálogo de Earth Engine |
| Ortofoto de fondo | PNOA – IGN | CC BY 4.0 · "PNOA cedido por © IGN" |
| Mosaico de vistas lejanas | Sentinel-2 cloudless 2020 – EOX | CC BY-NC-SA 4.0 |
| Meteorología | Open-Meteo | Uso no comercial |

Más detalle en [docs/fuentes-y-licencias.md](docs/fuentes-y-licencias.md).

## Para el equipo: usar GreenSat sin volver a entrenar

Las redes neuronales ya entrenadas están en **Supabase** y los datos pesados (recintos SIGPAC e imágenes de satélite) se comparten en **zips por provincias** publicados en *Releases* de este repositorio.

1. Clona el repositorio y cambia a la rama `motor-rapido`.
2. Descarga el último `greensat-datos-*.zip` de *Releases* y déjalo en la carpeta del proyecto.
3. Abre **`GreenSat.bat`** una vez (instala el servidor y prepara la web) y ciérralo.
4. Haz doble clic en **`Importar_datos.bat`** (o arrastra el zip encima): añade esas provincias.
5. Abre **`GreenSat.bat`** otra vez: se abre la portada en el navegador.

| Archivo | Para qué |
|---|---|
| `GreenSat.bat` | Arranca la aplicación (si ya está en marcha, solo abre el navegador) |
| `Entrenar_Espana.bat` | Prepara toda España: descarga, entrena, precalcula y sube las redes a Supabase. Se reanuda solo |
| `Compartir_datos.bat` | Empaqueta en un zip las provincias terminadas para pasarlas al equipo |
| `Importar_datos.bat` | Añade un zip de provincias a tu copia |

Si preparas tú una provincia que no venga en los zips, `Entrenar_Espana.bat` descarga primero de Supabase las redes que ya existan y solo descarga las imágenes; no repite el entrenamiento. Para eso necesitas tu propio proyecto de Google Earth Engine en `backend/.env` (`GREENSAT_GEE_PROJECT=...`).
