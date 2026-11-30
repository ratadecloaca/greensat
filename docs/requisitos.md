# Requisitos de GreenSat

Recogidos en la entrevista inicial con el equipo (30/11/2026).

## Contexto

| | |
|---|---|
| Tipo de proyecto | Trabajo universitario, sin salida comercial |
| Equipo | 3 estudiantes de último curso de Ingeniería GIS (UPM) |
| Plazo | Menos de 2 meses |
| Desarrollo | Lo realiza una IA; el equipo revisa, valida y defiende |
| Usuario objetivo | Agricultores individuales |
| Idioma | Solo español |
| Plataforma | Web responsive (móvil y ordenador) |
| Infraestructura | Servicios de la UPM y opciones gratuitas (Google Earth Engine académico) |

## Funcionalidad

### Análisis (núcleo)
- Cálculo **bajo demanda** en cualquier zona que elija el usuario.
- Selección de parcela con **clic en el mapa** o **referencia SIGPAC** (la que el agricultor usa en la PAC).
- **Vecinas** = parcelas con el **mismo cultivo declarado** dentro de un radio (3 km por defecto).
- **Dos porcentajes**: frente al máximo histórico propio (desde 2017) y frente a las mejores vecinas actuales (p95).
- Ficha de parcela: NDVI actual, los dos porcentajes, gráfica de la campaña, **alertas dentro de la web**
  y **recomendaciones con reglas agronómicas fijas**.
- Datos extra: **tiempo y lluvia** y **humedad (NDMI)**.

### Social (Agrofriends)
- Cuenta personal obligatoria para la parte social; el análisis se puede usar sin cuenta.
- Mapa de agricultores cercanos (ubicación aproximada) con sus cultivos.
- Seguir a otros agricultores y muro de novedades.
- En la demo, **usuarios ficticios** sobre parcelas reales.

## Diseño

Referencia visual: AgroScan 3D (vídeo aportado por el equipo).

- Se toma: mapa satélite inclinado, NDVI en **columnas 3D**, **animación de escaneo**,
  aspecto de herramienta consolidada, seria e intuitiva.
- Se cambia: **tema claro**, menos densidad de información, menús desplegables.
- La **altura de las columnas** la elige el usuario.
- Paneles: lista de *Mis parcelas* (izquierda), ficha (derecha), selector de capas con leyenda.
- Entrada: **portada muy cuidada** y después el mapa.
- Marca: **GreenSat**, con las "e" de *Green* como hojas o semillas. Elegante y llamativa.

## Entregables
1. Web funcionando
2. Memoria técnica
3. Repositorio documentado
4. Vídeo demo
5. Presentación para la defensa
6. Vídeo promocional en vertical (reel) y horizontal (16:9), con clips del equipo

## Identidad visual (segunda entrevista, 01/12/2026)

- **Logo**: oliva con rabito y brillo rodeada por la órbita de un satélite (variante A1). Nombre "GreenSat" en Manrope.
- **Paleta**: esmeralda azulado `#0F6B5C`, arena `#EFE7D6`, pizarra `#1B2A2F`, oro suave `#E3B23C`. Sin el verde hoja típico de agricultura.
- **Tono**: formal y riguroso, pero cercano y amable.
- **Portada**: mapa a pantalla completa, lo más videográfica posible, con la cámara pegada al scroll:
  del espacio a la parcela → vuelo rasante explicando el funcionamiento → saltos entre zonas para Agrofriends.
- **Visor**: paneles arena sólidos que se vuelven translúcidos con mucho zoom y recuperan el color al pasar el ratón o tocarlos.
