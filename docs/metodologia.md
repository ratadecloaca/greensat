# Metodología del análisis

## 1. Unidad de análisis

El **recinto SIGPAC** (superficie continua con un único uso agrícola), con su **cultivo declarado**
en la PAC. Ambos se obtienen de la OGC API del FEGA:

- `https://sigpac-hubcloud.es/ogcapi/collections/recintos/items`
- `https://sigpac-hubcloud.es/ogcapi/collections/cultivo_declarado/items`

Campos usados de `cultivo_declarado`: `parc_producto` (código de cultivo), `parc_sistexp`
(`S` secano / `R` regadío) y `parc_supcult` (m²). **No se usan ni se muestran** `exp_num`
(expediente) ni los datos de ayudas.

## 2. Imágenes e índices

- Sentinel-2 L2A armonizado (`COPERNICUS/S2_SR_HARMONIZED`), 10 m.
- Máscara: Cloud Score+ (`cs_cdf ≥ 0,60`) **y** clase SCL ∈ {4 vegetación, 5 suelo, 7 sin clasificar}.
- NDVI = (B8 − B4) / (B8 + B4)  ·  NDMI = (B8A − B11) / (B8A + B11).
- Para la media de la parcela se aplica un **buffer interior de −10 m** que evita los píxeles de linde.
- Una pasada solo cuenta si tiene despejado **≥ 60 %** de los píxeles de la parcela.

## 3. Indicadores

| Indicador | Cálculo |
|---|---|
| NDVI actual | Media de la parcela en el compuesto mediano de los últimos 20 días (se amplía a 40 o 60 si hay nubes) |
| Máximo propio | Percentil 95 de todas las pasadas válidas **anteriores** a la campaña (desde 2017). El p95 evita que una imagen ruidosa fije un techo irreal |
| % de su máximo | (NDVI − suelo) / (máximo − suelo), acotado a 0–100 %. Suelo desnudo = 0,12 |
| Vecinas | Recintos con el mismo `parc_producto` a ≤ 3 km (máx. 60, las más cercanas). Si hay ≥ 8 del mismo sistema (secano/regadío), solo esas |
| % de las mejores vecinas | (NDVI − suelo) / (p95 vecinas − suelo) |
| Percentil entre vecinas | % de vecinas con menor NDVI (los empates cuentan la mitad) |
| Serie de campaña | Mediana en periodos de 10 días de los últimos 12 meses |
| Curva histórica | Mediana de años anteriores en el mismo periodo del año |
| Fase | Forma de la curva: crecimiento, máximo, estable, final de ciclo, suelo o barbecho |
| Heterogeneidad | Coeficiente de variación del NDVI de los píxeles |

La parcela y sus vecinas se miden con **el mismo compuesto temporal**, para que la comparación sea justa.

## 4. Reglas de avisos (A) y recomendaciones (R)

| Id | Condición | Mensaje |
|---|---|---|
| A1 | Caída ≥ 0,10 frente a los 3 compuestos previos, fuera de final de ciclo | Caída brusca |
| A2 | Percentil < 20 con ≥ 5 vecinas | Por debajo de tus vecinas |
| A3 | NDMI < 0 con vegetación activa | Posible estrés hídrico |
| A4 | CV > 0,25 | Parcela heterogénea |
| A5 | Última imagen despejada hace > 20 días | Imagen antigua |
| R0 | Final de ciclo o suelo | Descenso esperado (sin más recomendaciones) |
| R1 | Regadío con NDMI < 0,05 | Revisa el riego |
| R2 | Secano, < 15 mm en 30 días y NDMI bajo | Sequía en secano |
| R3 | Percentil < 35 sin estrés hídrico | Por qué va por detrás (texto distinto para leñosos) |
| R4 | CV > 0,25 | Visita las zonas débiles |
| R5 | ≥ 90 % del máximo y no por debajo de vecinas | Muy buen estado |
| R6 | Ninguna de las anteriores | Sin incidencias |

Las recomendaciones dicen **qué comprobar**, nunca un tratamiento: el NDVI mide vigor, no diagnostica la causa.

## 5. Limitaciones conocidas

- Parcelas < 0,1 ha tienen pocos píxeles: los resultados son menos fiables.
- El cultivo declarado es el de la última campaña publicada; puede no coincidir con lo sembrado ahora.
- Los nombres de los códigos `parc_producto` están **pendientes** de cargar desde la tabla oficial del FEGA.
- Zonas con mucha nubosidad (cornisa cantábrica) pueden tener pocas imágenes válidas.
