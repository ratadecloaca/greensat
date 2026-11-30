# Arquitectura

```
Navegador (React + MapLibre + deck.gl)
   │  clic / referencia SIGPAC
   ▼
API FastAPI (backend/greensat/api.py)
   ├── sigpac.py   → OGC API del FEGA: recinto, cultivo declarado, vecinas
   ├── gee.py      → Google Earth Engine: serie 2017-hoy, píxeles 10 m, NDVI de vecinas
   ├── weather.py  → Open-Meteo: lluvia 30 días + previsión 7 días
   └── analysis.py → metrics.py + recommendations.py → JSON para la web
```

## Decisiones

| Decisión | Motivo |
|---|---|
| Cálculo bajo demanda con Earth Engine | El usuario elige cualquier parcela de España; no hay que descargar ni almacenar imágenes. Gratis con cuenta académica |
| Recinto SIGPAC + cultivo declarado | Permite comparar "olivar con olivar" desde el primer día, con datos oficiales y abiertos |
| Cálculos puros separados de GEE (`metrics.py`) | Se pueden probar sin conexión y explicar en la memoria |
| Modo demostración en la web | La web se puede enseñar y desplegar sin backend (GitHub Pages) |
| MapLibre + deck.gl | Mapa 3D inclinado y columnas extruidas con animación, todo de código abierto |
| Ortofoto PNOA | Fondo oficial de España, libre y de gran calidad |

## Siguientes piezas

- **Agrofriends**: Supabase (Postgres + PostGIS + autenticación) en su plan gratuito, o PostgreSQL de un servidor de la UPM.
- **Despliegue**: frontend en GitHub Pages; backend en un servidor de la UPM o en un servicio gratuito con la clave de GEE como secreto.
- **Caché** de análisis por parcela y fecha de imagen, para no repetir cálculos en GEE.
