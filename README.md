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

Modo **Potencial** del mapa: añades tus parcelas del Catastro, pulsas *Calcular* y sale el NDVI actual,
el potencial y la brecha píxel a píxel, con el satélite barriendo las parcelas en 3D. Funciona **bajo demanda**:
recintos SIGPAC, parcelas del Catastro y píxeles de Sentinel-2 se piden al momento y quedan en caché, y las
redes neuronales (una por provincia y cultivo) se bajan de Supabase. Provincias entrenadas: **Álava, Albacete,
Alicante y Madrid**; en el resto se usa la red más cercana del mismo cultivo. Detalles en [docs/motor.md](docs/motor.md).

## Empezar en 3 pasos (Windows)

1. Instala [Python 3.11+](https://www.python.org/downloads/) (marca *Add to PATH*), [Node.js 20+](https://nodejs.org) y [Git](https://git-scm.com).
2. `git clone https://github.com/ratadecloaca/greensat.git`
3. Doble clic en **`GreenSat.bat`**. La primera vez instala todo, te pide el ID de tu proyecto de
   Google Earth Engine e inicia sesión en Google (5–10 min). Las siguientes veces abre la web directamente
   en http://localhost:8000.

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

## Para el equipo: usar GreenSat sin entrenar nada

GreenSat funciona **bajo demanda**: no hace falta descargar provincias ni imágenes.

- **Redes neuronales**: están en **Supabase** (una por provincia y cultivo, unos KB). La app baja solo las que necesita.
- **Recintos SIGPAC y parcelas del Catastro**: se piden por internet la primera vez que miras una zona y quedan en caché.
- **Imagen de satélite**: al pulsar *Calcular* se piden a Earth Engine solo los píxeles de tus parcelas (2–10 s) y quedan en caché.

Pasos:

1. Clona el repositorio (`git clone https://github.com/ratadecloaca/greensat.git`).
2. Pon tu proyecto de Google Earth Engine en `backend/.env` (`GREENSAT_GEE_PROJECT=...`) y autentícate una vez (`earthengine authenticate`).
3. Abre **`GreenSat.bat`**: instala lo necesario, prepara la web y abre la portada.

Si un cultivo no tiene red en tu provincia (pocas parcelas), se entrena al momento con las muestras guardadas de ese cultivo en otras provincias, ampliando el radio (50, 100, 200, 400 km, toda España). Si tampoco hay, se usa la red de la provincia más cercana con ese cultivo. Si no hay datos en ninguna parte, la app lo dice.

| Archivo | Para qué |
|---|---|
| `GreenSat.bat` | Arranca la aplicación (si ya está en marcha, solo abre el navegador) |
| `Entrenar_Espana.bat` | Solo una vez al año (lo hace una persona): entrena todas las provincias con muestras de Earth Engine y las sube a Supabase. Se reanuda solo |

Para la presentación conviene abrir antes las zonas de demo y pulsar *Calcular*, así quedan en caché y responden al instante aunque falle la conexión.
