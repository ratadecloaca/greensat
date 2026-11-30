# Fuentes de datos y licencias

| Fuente | Uso en GreenSat | Licencia y atribución |
|---|---|---|
| **SIGPAC – recintos** (FEGA, OGC API) | Geometría y referencia de la parcela | CC BY 4.0. Citar "© FEGA O.A." y la fecha de extracción. No se puede presentar el resultado como "cartografía del SIGPAC" |
| **Cultivo declarado** (FEGA, OGC API) | Cultivo y sistema (secano/regadío) para elegir vecinas | CC BY 4.0 (Conjunto de Datos de Alto Valor, Reglamento UE 2023/138) |
| **Copernicus Sentinel-2 L2A** | NDVI y NDMI | Datos Copernicus libres y gratuitos |
| **Google Earth Engine** | Procesado en la nube | Cuenta de uso no comercial / académico |
| **Cloud Score+** (Google) | Máscara de nubes | Catálogo público de Earth Engine |
| **PNOA** (IGN) | Ortofoto de fondo del mapa | CC BY 4.0 · "PNOA cedido por © Instituto Geográfico Nacional" |
| **Sentinel-2 cloudless 2020** (EOX) | Fondo del mapa en las vistas lejanas de la portada | CC BY-NC-SA 4.0 (uso no comercial). "Sentinel-2 cloudless – s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2020)" |
| **Open-Meteo** | Lluvia, temperatura, evapotranspiración | Gratuito para uso no comercial; citar la fuente |

## Privacidad

- Del cultivo declarado **no se usan** el número de expediente (`exp_num`) ni los importes de ayudas
  (`sigpac.PUBLIC_FIELDS` lo garantiza y hay un test que lo comprueba).
- En Agrofriends la ubicación de cada usuario se mostrará **aproximada** y solo con su consentimiento.
  En la demo todos los usuarios son ficticios.

## Datos de demostración

La portada y el modo demo usan **geometrías reales** de cuatro recintos del SIGPAC (Aranjuez, La Ribera
de Valencia, La Loma de Jaén y Rioja Alta), comprobadas comparando su superficie con la declarada.
Los **valores de NDVI y los agricultores son ficticios**, y la web lo indica siempre.
