# GreenSat — Memoria del Proyecto Final

**GreenSat: estimación del potencial productivo de parcelas agrícolas mediante SIG, teledetección y redes neuronales**

Carlos del Valle Fontán · Celeste Maldonado · Yiran Zhang

Universidad Politécnica de Madrid — Diseño y Gestión de Sistemas de Información Geográfica, 4.º curso

Diciembre de 2026

- [Resumen ejecutivo](#resumen-ejecutivo)
- [1. Introducción](#1-introducción)
  - [1.1. Contexto del problema](#11-contexto-del-problema)
  - [1.2. Importancia del SIG](#12-importancia-del-sig)
  - [1.3. Alcance](#13-alcance)
- [2. Objetivos](#2-objetivos)
  - [2.1. Objetivo general](#21-objetivo-general)
  - [2.2. Objetivos específicos](#22-objetivos-específicos)
- [3. Justificación](#3-justificación)
  - [3.1. Razones](#31-razones)
  - [3.2. Beneficios esperados](#32-beneficios-esperados)
  - [3.3. Valor añadido del SIG](#33-valor-añadido-del-sig)
- [4. Marco teórico](#4-marco-teórico)
  - [4.1. Teledetección y vigor de la vegetación](#41-teledetección-y-vigor-de-la-vegetación)
  - [4.2. Análisis del terreno](#42-análisis-del-terreno)
  - [4.3. Brecha de rendimiento](#43-brecha-de-rendimiento)
  - [4.4. Regresión por cuantiles y redes neuronales](#44-regresión-por-cuantiles-y-redes-neuronales)
  - [4.5. Proyectos similares](#45-proyectos-similares)
- [5. Metodología](#5-metodología)
  - [5.1. Fase 1: definición del problema y usuarios](#51-fase-1-definición-del-problema-y-usuarios)
  - [5.2. Fase 2: análisis de requerimientos](#52-fase-2-análisis-de-requerimientos)
  - [5.3. Fase 3: diseño conceptual](#53-fase-3-diseño-conceptual)
  - [5.4. Fase 4: diseño lógico y físico](#54-fase-4-diseño-lógico-y-físico)
  - [5.5. Fase 5: adquisición y procesamiento de datos](#55-fase-5-adquisición-y-procesamiento-de-datos)
  - [5.6. Fase 6: implementación de la lógica y de la red neuronal](#56-fase-6-implementación-de-la-lógica-y-de-la-red-neuronal)
  - [5.7. Fase 6: la aplicación](#57-fase-6-la-aplicación)
  - [5.8. Fase 7: pruebas y validación](#58-fase-7-pruebas-y-validación)
  - [5.9. Fases 8 y 9: documentación, despliegue y mantenimiento](#59-fases-8-y-9-documentación-despliegue-y-mantenimiento)
  - [5.10. Desarrollo iterativo y cronograma](#510-desarrollo-iterativo-y-cronograma)
- [6. Recursos necesarios](#6-recursos-necesarios)
- [7. Modelo de negocio](#7-modelo-de-negocio)
  - [7.1. Lienzo del modelo de negocio](#71-lienzo-del-modelo-de-negocio)
  - [7.2. Mercado](#72-mercado)
  - [7.3. Segmentos de clientes](#73-segmentos-de-clientes)
  - [7.4. Propuesta de valor](#74-propuesta-de-valor)
  - [7.5. Canales](#75-canales)
  - [7.6. Relación con clientes](#76-relación-con-clientes)
  - [7.7. Fuentes de ingresos](#77-fuentes-de-ingresos)
  - [7.8. Recursos, actividades y socios clave](#78-recursos-actividades-y-socios-clave)
  - [7.9. Estructura de costes](#79-estructura-de-costes)
  - [7.10. Comunicación: vídeos](#710-comunicación-vídeos)
- [8. Resultados esperados](#8-resultados-esperados)
  - [8.1. Productos finales](#81-productos-finales)
  - [8.2. Impacto](#82-impacto)
  - [8.3. Indicadores de éxito](#83-indicadores-de-éxito)
- [9. Riesgos y limitaciones](#9-riesgos-y-limitaciones)
  - [9.1. Riesgos y mitigación](#91-riesgos-y-mitigación)
  - [9.2. Limitaciones](#92-limitaciones)
- [10. Reparto del trabajo](#10-reparto-del-trabajo)
- [11. Conclusiones](#11-conclusiones)
- [12. Referencias](#12-referencias)
- [Anexo A. Glosario](#anexo-a-glosario)

## Resumen ejecutivo

**Descripción.** GreenSat es una aplicación web que, a partir únicamente de las parcelas que un agricultor señala en el mapa, calcula tres magnitudes por píxel: el vigor actual del cultivo, el vigor que podría alcanzar en ese terreno y clima (**potencial**) y la diferencia entre ambos (**brecha de rendimiento**). El resultado se representa sobre el relieve en 3D, junto con las zonas de la finca que más pueden mejorar.

**Objetivo.** Llevar un análisis espacial que hoy exige un técnico SIG y varias fuentes de datos dispersas a una herramienta que cualquier agricultor pueda usar en segundos y sin aportar datos propios.

**Justificación.** La agricultura de precisión se concentra en las explotaciones grandes; el resto sigue manejando cada parcela como si fuera homogénea. Los datos para hacerlo mejor son públicos y gratuitos, pero no están al alcance del agricultor.

**Enfoque.** La aplicación integra el Catastro, el SIGPAC, siete veranos de imágenes Sentinel-2, un modelo digital de elevaciones y datos climáticos. Una red neuronal por provincia y cultivo, entrenada mediante regresión por cuantiles, aprende qué vigor alcanzan las mejores parcelas en cada combinación de relieve y clima. Ese percentil superior es el potencial frente al que se mide cada píxel.

**Resultados.** Una aplicación operativa, instalable con un doble clic en Windows y Mac, que analiza una parcela nueva en 10–20 s. La demostración cubre la provincia de Madrid; un ejecutable entrena el resto de España sin intervención. El modelo de negocio mantiene la aplicación gratuita para el agricultor y se financia con la venta del activo completo a una organización que quiera ofrecérsela.

**Palabras clave:** SIG, teledetección, Sentinel-2, NDVI, SIGPAC, Catastro, análisis del terreno, red neuronal, regresión por cuantiles, brecha de rendimiento, agricultura de precisión.

## 1. Introducción

### 1.1. Contexto del problema

Una parcela agrícola no es homogénea. Dentro de una misma finca coexisten zonas con más pendiente, vaguadas donde se acumula el agua y laderas con distinta exposición solar, y el cultivo responde de forma distinta en cada una. Aun así, la práctica habitual es aplicar el mismo manejo a toda la parcela, porque el agricultor carece de una forma sencilla de saber qué partes rinden por debajo de lo que el terreno permitiría.

La pregunta que aborda el proyecto es: **de lo que esta parcela podría dar, ¿cuánto está dando y dónde se pierde el resto?**

El obstáculo no es la falta de datos. El Catastro, el Fondo Español de Garantía Agraria (SIGPAC), el programa Copernicus y los modelos globales de relieve y clima publican de forma abierta todo lo necesario. El obstáculo es que cada fuente tiene su servicio, su formato y su sistema de referencia, y combinarlas requiere conocimientos de SIG que el agricultor no tiene.

### 1.2. Importancia del SIG

El problema es espacial en todas sus etapas: localizar parcelas, cruzarlas con los recintos de cultivo declarados, alinear imágenes de distintas fechas sobre una rejilla común, derivar variables del terreno a partir de un modelo de elevaciones y devolver el resultado como superficies medibles sobre el mapa. Además, el potencial de un punto depende de su posición y de su entorno (relieve, drenaje, clima), de modo que el modelo predictivo es en sí mismo un modelo espacial.

### 1.3. Alcance

- **Geográfico:** cualquier parcela de España con referencia catastral y recintos SIGPAC. La demostración se centra en la provincia de Madrid.
- **Temático:** cultivos declarados en el SIGPAC, tanto de secano como de regadío. El sistema localiza y cuantifica la brecha; no diagnostica su causa ni prescribe dosis, decisiones que corresponden al técnico agrónomo.
- **Temporal:** veranos desde 2019 hasta la última campaña disponible, con actualización anual.

## 2. Objetivos

### 2.1. Objetivo general

Diseñar, desarrollar y desplegar una aplicación SIG web que, a partir solo de las parcelas que señala un agricultor, calcule de forma automática su vigor actual, su vigor potencial y la brecha entre ambos, en cualquier punto de España y en segundos.

### 2.2. Objetivos específicos

1. Integrar de forma automática Catastro, SIGPAC, Sentinel-2, relieve y clima, sin que el usuario digitalice ni aporte datos.
2. Caracterizar el vigor de la vegetación mediante un índice espectral robusto frente a años atípicos.
3. Modelar el potencial productivo con una red neuronal que capture las interacciones no lineales entre relieve y clima.
4. Resolver los cultivos con pocas parcelas de referencia sin dejar al usuario sin respuesta.
5. Representar el resultado de forma comprensible para un usuario no experto, sobre el relieve en 3D.
6. Garantizar tiempos de respuesta de segundos y un almacenamiento mínimo en el equipo del usuario.
7. Facilitar la instalación y la actualización anual del sistema.
8. Definir un modelo de negocio viable y comunicar el producto.

## 3. Justificación

### 3.1. Razones

La agricultura de precisión está muy concentrada. En la Unión Europea está presente en torno al 18 % de las explotaciones, pero estas gestionan cerca del 44 % de la superficie agraria (Agronews, con datos de Eurostat 2023). La adopción crece con el tamaño de la explotación. La razón principal es el coste de entrada: sensores, muestreos o estudios a medida. Una herramienta que solo necesita las parcelas elimina esa barrera.

### 3.2. Beneficios esperados

- **Económicos:** concentrar el esfuerzo (visitas técnicas, análisis de suelo, inversión en riego o fertilización) en las zonas con mayor margen de mejora, en lugar de repartirlo por igual.
- **Ambientales:** evitar aplicar insumos donde el terreno no permite más rendimiento, con menos fertilizante y agua desperdiciados.
- **Sociales:** acercar a explotaciones pequeñas y medianas una tecnología hoy reservada a las grandes; *Agrofriends* refuerza además el intercambio de conocimiento entre agricultores cercanos.

### 3.3. Valor añadido del SIG

El SIG aporta lo que ninguna fuente aislada da: la comparación de cada píxel con parcelas del mismo cultivo **en condiciones de terreno y clima equivalentes**. Un vigor bajo en una loma seca puede ser lo máximo alcanzable; el mismo vigor en una vaguada fértil es una señal de alerta. Solo cruzando cultivo, relieve y clima en el espacio se distinguen ambos casos.

## 4. Marco teórico

### 4.1. Teledetección y vigor de la vegetación

La vegetación sana absorbe la radiación roja para la fotosíntesis y refleja con fuerza el infrarrojo cercano. El índice de vegetación de diferencia normalizada (NDVI) aprovecha ese contraste (Rouse et al., 1974):

<p align="center"><img src="memoria/eq1.png" width="560" alt="Ecuación 1: NDVI"></p>

Toma valores entre −1 y 1; en cultivos, valores altos indican más biomasa y actividad fotosintética. Con Sentinel-2 se usan las bandas B08 (infrarrojo cercano) y B04 (rojo), ambas a 10 m de resolución y con una revisita de unos cinco días.

### 4.2. Análisis del terreno

El relieve condiciona el agua y la energía que recibe cada punto. A partir de un modelo digital de elevaciones se derivan la **pendiente**, la **orientación** (exposición solar) y el **índice topográfico de humedad** (TWI), que indica dónde tiende a acumularse el agua (Beven y Kirkby, 1979):

<p align="center"><img src="memoria/eq2.png" width="560" alt="Ecuación 2: índice topográfico de humedad"></p>

donde *a* es el área que drena hacia la celda por unidad de ancho de contorno y β la pendiente local. Un TWI alto señala vaguadas y fondos de ladera, donde el suelo retiene más humedad.

### 4.3. Brecha de rendimiento

En agronomía, la brecha de rendimiento es la diferencia entre lo que una explotación produce y lo que podría producir con las prácticas, insumos y conocimientos adecuados (CIMMYT). El *Global Yield Gap Atlas* lo aplica a escala mundial. Una forma habitual de estimar el techo alcanzable es un percentil alto de los rendimientos observados en la región; por ejemplo, el percentil 95 (Nature Food, 2024). GreenSat adopta esta idea con dos diferencias: trabaja a escala de píxel en lugar de región, y usa el vigor (NDVI) como indicador de la productividad, ya que el rendimiento real no es un dato público.

### 4.4. Regresión por cuantiles y redes neuronales

La regresión clásica estima la media condicionada. La **regresión por cuantiles** (Koenker y Bassett, 1978) estima un percentil condicionado minimizando la pérdida *pinball*:

<p align="center"><img src="memoria/eq3.png" width="560" alt="Ecuación 3: pérdida pinball"></p>

Con τ = 0,90 quedarse por debajo del valor real penaliza nueve veces más que pasarse, de modo que el modelo converge al percentil 90: el vigor que solo superan el 10 % de las parcelas en las mismas condiciones. Una red neuronal con activaciones no lineales generaliza este planteamiento y captura interacciones (por ejemplo, que una ladera norte sea favorable en clima seco y desfavorable en clima frío) que un modelo lineal no recoge.

### 4.5. Proyectos similares

- **Plataformas de monitorización por satélite** (por ejemplo, OneSoil): ofrecen NDVI y zonas de productividad dentro de la parcela, normalmente con un plan gratuito y herramientas avanzadas de pago por hectárea (OneSoil). Comparan la parcela consigo misma, no con un potencial externo.
- **Global Yield Gap Atlas:** estima potencial y brecha a escala regional para los grandes cultivos, sin resolución de parcela.
- **Visores públicos** (SIGPAC, Catastro): ofrecen geometrías y usos, sin análisis.

GreenSat ocupa el espacio intermedio: potencial aprendido de miles de parcelas del mismo cultivo, pero aplicado píxel a píxel en la parcela concreta.

## 5. Metodología

El proyecto sigue las nueve fases del diseño de un proyecto SIG. Las fases no se ejecutaron en cascada sino en ciclos iterativos (apartado 5.10): cada versión de la aplicación recorría de nuevo diseño, implementación y pruebas.

### 5.1. Fase 1: definición del problema y usuarios

El problema y los objetivos se han expuesto en los apartados 1 y 2. Los usuarios finales son tres:

- **Agricultor:** quiere saber dónde pierde rendimiento sin pagar un estudio a medida. Necesita una respuesta visual, rápida y sin tecnicismos.
- **Asesor agronómico o cooperativa:** gestiona muchas explotaciones y necesita priorizar a qué parcela y a qué zona ir primero.
- **Administrador del sistema:** actualiza las redes cada campaña y mantiene el servicio.

### 5.2. Fase 2: análisis de requerimientos

**Requerimientos funcionales.**

1. Mostrar las parcelas catastrales al acercar el mapa y permitir elegirlas con un clic o por referencia catastral.
2. Distinguir parcelas con cultivo declarado, rústicas sin declarar y suelo urbano.
3. No mostrar datos hasta que el usuario pulse *Calcular*.
4. Calcular vigor actual, potencial y brecha por píxel en todas las parcelas elegidas a la vez.
5. Resolver cultivos con pocas parcelas de referencia y avisar si no hay datos en ninguna parte.
6. Representar el resultado sobre el relieve 3D, con zonas de mejora y resumen por cultivo.
7. Comparar un recinto con sus vecinos del mismo cultivo a lo largo de la campaña.
8. Conectar agricultores cercanos (*Agrofriends*).

**Requerimientos no funcionales.** Respuesta en segundos; ningún dato aportado por el usuario; almacenamiento mínimo en el equipo; tolerancia a fallos de los servicios externos; interfaz para ordenador comprensible sin conocimientos de SIG; instalación de un doble clic; ninguna clave secreta en el código.

**Datos necesarios.** Todos son públicos y se describen en la fase 5. **Recursos:** se detallan en el apartado 6.

### 5.3. Fase 3: diseño conceptual

**Entidades y relaciones.** El modelo de datos se articula en torno a cinco entidades:

- **Parcela catastral** (polígono): unidad de propiedad, identificada por su referencia catastral. Contiene uno o varios recintos.
- **Recinto SIGPAC** (polígono): unidad de cultivo declarada, con su producto y sistema de explotación (secano o regadío).
- **Píxel** (ráster de 10 m): con su vigor medio y sus variables de terreno y clima.
- **Red neuronal** (modelo): una por provincia y cultivo, entrenada con los píxeles de recintos de ese cultivo.
- **Zona de mejora** (polígono): agrupación de píxeles con brecha similar.

Una parcela catastral se clasifica como *declarada* si contiene recintos con cultivo, *sin declarar* si es rústica y no los tiene, y *suelo urbano* según su referencia.

**Capas temáticas.** Dos capas vectoriales de entrada (parcelas y recintos), un ráster multibanda de entrada con nueve variables por píxel (vigor medio, variabilidad del vigor, altitud, pendiente, orientación norte y este, TWI, temperatura y lluvia), y tres capas de salida: los rásteres de actual, potencial y brecha, y las zonas de mejora.

**Flujo de trabajo.** El proceso sigue un esquema de extracción, transformación y carga, con una particularidad: no se descarga nada por adelantado. Cada dato se solicita la primera vez que alguien consulta esa zona y queda en una caché local.

### 5.4. Fase 4: diseño lógico y físico

**Diseño lógico.** Se usan dos niveles de almacenamiento. Una **base local** SQLite, con índices espaciales R\*Tree, actúa como caché de parcelas, recintos, teselas de píxeles y redes: se puede borrar sin perder nada, porque se regenera sola. Una **base compartida** en Supabase (PostgreSQL) guarda las redes entrenadas, las muestras de entrenamiento y los datos de *Agrofriends*, con reglas de seguridad a nivel de fila que permiten la lectura pública de las redes y restringen la escritura. Cada red se identifica por provincia, cultivo y campaña.

La integridad espacial se garantiza trabajando cada cálculo en la proyección UTM de su provincia (ETRS89) y alineando todas las teselas a una rejilla común de 10 m, de modo que un píxel es el mismo en todas las capas. El mapa trabaja en WGS84.

**Diseño físico.** Las imágenes se procesan en **Google Earth Engine**, que calcula los compuestos de siete veranos en sus servidores y devuelve solo los píxeles necesarios. El servidor de la aplicación está escrito en **Python (FastAPI)**, con rasterio, Shapely y pyproj para el análisis espacial y PyTorch o NumPy para la red. La web usa **React** y **MapLibre GL** con relieve 3D. El hardware es un portátil convencional sin GPU: la red es lo bastante pequeña para entrenarse en segundos en CPU. La figura 1 resume la arquitectura.

![Figura 1. Arquitectura de GreenSat](memoria/fig1_arquitectura.png)

*Figura 1. Arquitectura de GreenSat*

### 5.5. Fase 5: adquisición y procesamiento de datos

**Fuentes.** Todas son públicas:

- **Catastro** (Dirección General del Catastro): parcelas y referencias, mediante el servicio WFS INSPIRE.
- **SIGPAC** (FEGA): recintos con su cultivo declarado, mediante el servicio OGC API – Features.
- **Sentinel-2 L2A** (Copernicus): reflectancia de superficie, procesada en Google Earth Engine con la máscara de nubes Cloud Score+.
- **Copernicus DEM GLO-30:** altitud, de la que se derivan pendiente y orientación.
- **MERIT Hydro:** área drenada acumulada, para el TWI.
- **WorldClim:** temperatura media anual y precipitación anual.
- **Open-Meteo:** lluvia y temperatura recientes para la vista de seguimiento; **PNOA** (IGN): ortofoto de fondo.

**Recolección bajo demanda.** Cuando el usuario acerca el mapa, el servidor pide al Catastro las parcelas de la zona en teselas de 500 m, varias en paralelo. Al mismo tiempo pide al SIGPAC los recintos en celdas de unos 1 km; el servicio devuelve como máximo 250 recintos por petición, así que pagina los resultados. Al pulsar *Calcular*, solicita a Earth Engine los píxeles de las parcelas elegidas en teselas de 1 × 1 km. Todo queda en la caché local, y la segunda consulta de una zona no genera ninguna descarga.

**Procesamiento en Earth Engine.** Para cada verano desde 2019 (15 de junio a 15 de septiembre) se enmascaran las nubes, se calcula el NDVI de cada imagen y se toma la **mediana** del verano, robusta frente a imágenes residuales mal enmascaradas. Después se **promedian los veranos**, para que un año de sequía no determine el resultado, y se calcula el coeficiente de variación entre años como medida de estabilidad:

<p align="center"><img src="memoria/eq4.png" width="560" alt="Ecuación 4: NDVI medio y coeficiente de variación"></p>

En la misma imagen se añaden las variables del terreno y del clima. La orientación se codifica con su coseno (componente norte) y su seno (componente este), para que 359° y 1° sean valores próximos. Las nueve bandas se escalan a enteros y se descargan como GeoTIFF en la proyección UTM de la provincia.

**Limpieza y validación.** Las geometrías se reproyectan de WGS84 a UTM para medir en metros. Para entrenar solo se usan los píxeles del **núcleo** de cada recinto, tras aplicar un retranqueo de 10 m hacia dentro, porque los píxeles del borde mezclan cultivo, caminos y lindes. Los píxeles sin dato (nubes persistentes, bordes de imagen) se descartan, y los recintos duplicados entre celdas se fusionan.

### 5.6. Fase 6: implementación de la lógica y de la red neuronal

#### 5.6.1. Planteamiento

La idea central es separar en el vigor de cada píxel lo que se debe al medio físico de lo que se debe al manejo. Para ello, una red aprende la relación entre el medio físico (relieve y clima) y el vigor que alcanzan **las mejores** parcelas de un cultivo. Aplicada a una parcela concreta, la red dice cuánto vigor sería razonable esperar en cada píxel; la diferencia con el vigor real es la brecha.

Por eso el NDVI **no es una entrada** de la red, sino lo que aprende a predecir: si la red viera el vigor real de la parcela, no podría decir cuánto le falta.

#### 5.6.2. Entradas, salida y arquitectura

La red recibe siete variables por píxel, todas independientes del manejo:

1. Altitud.
2. Pendiente.
3. Orientación, componente norte (coseno).
4. Orientación, componente este (seno).
5. Índice topográfico de humedad (TWI).
6. Temperatura media anual.
7. Precipitación anual.

Cada variable se tipifica con la media y la desviación típica del conjunto de entrenamiento, z = (x − μ)/σ, que se guardan junto a la red para aplicarlas igual en la inferencia. La salida es una sola: el **NDVI potencial**. La arquitectura es un perceptrón multicapa con una capa oculta de ocho neuronas con activación tangente hiperbólica:

<p align="center"><img src="memoria/eq5.png" width="560" alt="Ecuación 5: salida de la red neuronal"></p>

Tiene (7 · 8 + 8) + (8 + 1) = 73 parámetros. El tamaño es deliberado. Con siete entradas, una red mayor no aporta capacidad útil y aumenta el riesgo de sobreajuste. Una red así se entrena en segundos en un portátil sin GPU y se guarda en unos pocos kilobytes, lo que permite distribuirla por internet al instante.

![Figura 2. Arquitectura de la red neuronal](memoria/fig2_red.png)

*Figura 2. Arquitectura de la red neuronal*

#### 5.6.3. Entrenamiento

Se entrena una red por **provincia y cultivo**. La provincia es una unidad lo bastante grande para reunir muchas parcelas y lo bastante homogénea para que el cultivo se maneje de forma parecida.

- **Muestra:** píxeles del núcleo de hasta 250 recintos del cultivo, elegidos al azar en toda la provincia para cubrir su variedad de terrenos, hasta un máximo de 40.000 píxeles. Si un cultivo no alcanza 30 recintos y 1.500 píxeles, no se entrena una red provincial (ver 5.6.5).
- **Objetivo:** el NDVI medio de los veranos en cada píxel.
- **Pérdida:** *pinball* con τ = 0,90 (apartado 4.4), de modo que la red aprende el percentil 90 condicionado al terreno y al clima.
- **Optimización:** algoritmo Adam (Kingma y Ba, 2015), con un 80 % de los píxeles para entrenar y un 20 % apartado para validar, con semilla fija para que el resultado sea reproducible.
- **Implementación:** la misma red está programada en PyTorch y en NumPy, para no exigir PyTorch a quien solo use la aplicación.

#### 5.6.4. Validación: la cobertura

Una red de percentil 90 no se valida con el error medio, sino con su **cobertura**: la proporción de píxeles de validación cuyo vigor real queda por debajo del potencial predicho.

<p align="center"><img src="memoria/eq6.png" width="560" alt="Ecuación 6: cobertura"></p>

Si la red ha aprendido el percentil 90, C debe estar en torno a 0,90 sobre datos que no ha visto. Una cobertura muy superior indicaría un potencial inflado, y una muy inferior, un potencial poco exigente. Las redes de la provincia de Madrid usadas en la demostración tienen una cobertura media de 0,90.

#### 5.6.5. Cultivos con pocas parcelas

Un cultivo minoritario puede no tener parcelas suficientes en su provincia. Para no dejar al usuario sin respuesta, el sistema busca una red en este orden:

1. La red de su provincia, guardada en local o descargada de la base compartida.
2. Una red entrenada en el momento con muestras del mismo cultivo en círculos cada vez mayores: 50, 100, 200 y 400 km, y finalmente toda España, hasta reunir el mínimo de recintos y píxeles. Se guarda para no repetirla.
3. La red de la provincia más cercana que tenga ese cultivo.
4. Si no hay datos en ninguna parte, la aplicación lo indica expresamente en lugar de inventar un resultado.

#### 5.6.6. Inferencia: del clic al resultado

Cuando el usuario pulsa *Calcular*:

1. Los recintos elegidos se agrupan por provincia y cultivo, y se selecciona la red de cada grupo.
2. Se obtienen las teselas de 1 km que cubren cada recinto (de la caché o de Earth Engine) y se leen los píxeles que caen dentro de su geometría.
3. La red calcula el potencial de cada píxel y se obtiene la brecha, expresada como porcentaje del potencial no alcanzado y acotada entre 0 y 100:

<p align="center"><img src="memoria/eq7.png" width="560" alt="Ecuación 7: brecha"></p>

4. Para la representación, la rejilla de 10 m se remuestrea por interpolación bilineal a celdas de 5 m recortadas al límite del recinto, lo que reproduce la forma real de la parcela.
5. Se agregan los resultados por parcela y por cultivo (vigor medio, potencial, brecha y superficie).
6. Las **zonas de mejora** se obtienen reclasificando la brecha en tramos, suavizándola con un filtro mayoritario para eliminar píxeles aislados y vectorizando el resultado.

La figura 3 resume este recorrido y el orden en que se busca la red de cada cultivo.

![Figura 3. Recorrido del cálculo](memoria/fig3_flujo.png)

*Figura 3. Recorrido del cálculo*

#### 5.6.7. Entrenamiento anual de España

Las redes se reentrenan una vez al año, cuando hay imágenes del último verano (a partir del 15 de septiembre). Para la demostración se han entrenado las redes de Madrid. Para el resto de España, el ejecutable `Entrenar_Espana.bat` recorre todas las provincias sin intervención: descarga sus recintos a una base temporal, pide a Earth Engine solo una **muestra** de píxeles de cada cultivo, entrena las redes y las sube a la base compartida. Se puede interrumpir y reanudar, reintenta solo si un servicio falla y omite las provincias ya entrenadas por otro equipo. Basta con que una persona lo ejecute: el resto de usuarios recibe las redes nuevas automáticamente.

### 5.7. Fase 6: la aplicación

#### 5.7.1. Principios de diseño

La interfaz se diseñó para un usuario que no sabe de SIG y trabaja desde un ordenador. Tres principios guiaron cada decisión:

- **Nada de datos hasta que se piden:** el mapa enseña parcelas, no números, hasta que el usuario pulsa *Calcular*.
- **El resultado se ve antes de leerse:** el vigor se representa con color y altura sobre el relieve real, y las cifras quedan en un panel secundario.
- **Cada estado tiene un mensaje:** si falta un dato, un cultivo no tiene referencias o falla la conexión, la aplicación lo dice con una frase, sin errores técnicos.

#### 5.7.2. Flujo de uso

1. **Portada.** La cámara desciende desde el espacio hasta una parcela real mientras el usuario hace *scroll*, y se explica qué hace GreenSat y para quién.
2. **Localizar las parcelas.** Al acercar el mapa aparecen las parcelas del Catastro, coloreadas según sean declaradas, sin declarar o suelo urbano. También se pueden buscar por referencia catastral.
3. **Elegirlas.** Cada clic añade o quita una parcela de *Mis parcelas*; se pueden elegir varias, aunque sean de cultivos distintos.
4. **Calcular.** Un pequeño satélite sobrevuela las parcelas y, a su paso, el terreno se cubre de columnas de 5 m cuya altura y color representan el valor de cada celda. La animación cubre el tiempo de cálculo y hace visible que el resultado viene del satélite.
5. **Interpretar.** Tres tarjetas permiten alternar entre **actual**, **potencial** y **brecha**. El botón *Zonas de mejora* resalta las áreas con más margen y *Por cultivo* resume cada cultivo de la explotación. Al elegir una parcela de la lista, el mapa se centra en ella.

#### 5.7.3. Seguimiento de la campaña (*Vigor*)

Una segunda vista compara un recinto con los recintos vecinos del mismo cultivo durante la campaña en curso: su posición (percentil) entre ellos, la evolución del vigor, la humedad de la vegetación (índice NDMI), la lluvia reciente y avisos agronómicos sencillos cuando el recinto se separa de sus vecinos.

#### 5.7.4. *Agrofriends*

Red social para agricultores: perfiles con sus parcelas, publicaciones, seguimientos y chat. Usa la autenticación de Supabase, y las reglas de seguridad a nivel de fila garantizan que cada usuario solo modifica sus propios datos. Su función en el producto es doble: aporta valor por sí misma y es un canal de captación entre vecinos (apartado 7).

#### 5.7.5. Robustez

La aplicación tolera fallos de los servicios externos: reintenta las peticiones, usa la caché si un servicio no responde y avisa al usuario si no puede calcular. El mapa 3D se protegió frente a errores internos de la librería de mapas al mover la cámara antes de cargar el relieve, que en versiones tempranas congelaban la vista.

### 5.8. Fase 7: pruebas y validación

- **Verificación del funcionamiento.** Una batería de pruebas automáticas comprueba cada parte del motor (descargas, clasificación de parcelas, red, radio ampliado, malla, base compartida) con los servicios externos simulados, y se ejecuta sola en cada cambio del código.
- **Validación de los resultados.** Cada red se valida con su cobertura sobre píxeles no vistos (apartado 5.6.4).
- **Prueba en equipos limpios.** La aplicación se instaló desde cero en ordenadores distintos, en Windows y en Mac, con la caché vacía, hasta que funcionó sin ayuda. Se comprobó que las redes se descargan de la base compartida y que una parcela de una provincia sin red propia recibe la de la provincia más cercana.
- **Validación con usuarios.** Los tres miembros probaron cada versión con parcelas reales, y sus observaciones motivaron los ajustes descritos en el apartado 5.10. Queda pendiente contrastar las zonas de mejora en campo con un técnico agrónomo.

### 5.9. Fases 8 y 9: documentación, despliegue y mantenimiento

**Documentación y formación.** El repositorio incluye un manual de instalación y uso, documentación técnica de la arquitectura y del motor, y esta memoria. El usuario final no necesita formación: la portada y el vídeo de demostración explican el recorrido, y la aplicación le guía con mensajes en pantalla. El administrador solo necesita saber ejecutar el entrenamiento anual.

**Despliegue.** El código está publicado en GitHub. La instalación es un doble clic en `GreenSat.bat` (Windows) o `GreenSat.command` (Mac): la primera vez instala las dependencias, pide el proyecto de Earth Engine, inicia sesión con la cuenta de Google del usuario y abre la aplicación en el navegador. Existe además una demostración pública sin servidor, con datos simulados señalados en pantalla.

**Mantenimiento.** Catastro y SIGPAC se consultan en cada uso, por lo que siempre están actualizados. Las redes se reentrenan una vez al año con el ejecutable. Si un servicio público cambia su dirección o formato, solo hay que modificar su módulo de descarga. Las claves privadas se guardan fuera del repositorio, en la configuración local de cada equipo.

### 5.10. Desarrollo iterativo y cronograma

La aplicación no se diseñó de una vez. Se construyó en sucesivas iteraciones del equipo, cada una con el mismo ciclo: construir una versión funcional, probarla los tres miembros con parcelas reales, recoger lo que fallaba o confundía y decidir los cambios de la siguiente.

1. **Comparación con vecinos.** La primera versión comparaba un recinto con sus vecinos del mismo cultivo. Al probarla se vio que eso no decía cuánto podría dar la parcela, y se introdujo la red neuronal de potencial.
2. **Cálculo por provincias.** Se precalculaba todo por provincia. Funcionaba, pero escalar a España exigía decenas de gigabytes y días de proceso.
3. **Selección en el Catastro.** El usuario pasa a elegir sus parcelas en el mapa. Las pruebas mostraron que tanta información antes de calcular confundía, y se decidió no mostrar datos hasta pulsar *Calcular*.
4. **Relieve 3D y satélite.** El resultado se representa sobre el terreno. Los píxeles de 10 m resultaban toscos y se introdujo la malla de 5 m recortada a la parcela.
5. **Portada y *Agrofriends*.** Se añadieron la portada y la red social, y el diseño visual se depuró en varias rondas hasta un aspecto profesional.
6. **Datos bajo demanda.** Se rediseñó el motor para pedir los datos solo al usarse y entrenar con muestras, lo que redujo el almacenamiento de gigabytes a megabytes.
7. **Despliegue para el equipo.** Instaladores de un doble clic para Windows y Mac, probados en equipos distintos del de quien los programó.

La conclusión metodológica es que probar con casos reales cambia el diseño: varias de las decisiones que más mejoraron la aplicación no estaban en el plan inicial. La figura 4 muestra cómo se solaparon estas iteraciones con el modelo de negocio y los vídeos.

![Figura 4. Cronograma del proyecto](memoria/fig2_cronograma.png)

*Figura 4. Cronograma del proyecto*

## 6. Recursos necesarios

**Recursos humanos.** Un equipo de tres personas con perfiles complementarios: un perfil de análisis geoespacial y ciencia de datos, responsable de la lógica, las redes neuronales y el servidor; un perfil de producto e interfaz, responsable de la web y de la gestión del proyecto; y un perfil de negocio y comunicación, responsable del modelo de negocio y de los vídeos.

**Recursos técnicos.**

- *Hardware:* portátiles convencionales sin GPU dedicada, en Windows y Mac.
- *Software:* Python, FastAPI, rasterio, Shapely, PyTorch; React, TypeScript y MapLibre GL; Google Earth Engine (licencia académica gratuita); Supabase (plan gratuito); GitHub. Todo es software libre o gratuito para uso académico.
- *Datos:* Catastro, SIGPAC, Sentinel-2, Copernicus DEM, MERIT Hydro, WorldClim, Open-Meteo y PNOA, todos públicos y gratuitos.

**Presupuesto estimado.** Coste del desarrollo valorado como trabajo profesional:

*Tabla 1. Presupuesto estimado del desarrollo*

| Concepto | Cantidad | Coste |
| --- | --- | --- |
| Análisis geoespacial, redes neuronales y servidor | 110 h × 30 €/h | 3.300 € |
| Interfaz web y gestión del proyecto | 110 h × 30 €/h | 3.300 € |
| Modelo de negocio, vídeos y presentación | 110 h × 30 €/h | 3.300 € |
| Software y datos | Licencias académicas y fuentes abiertas | 0 € |
| Equipos (amortización) | 3 portátiles | 300 € |
| **Total** |  | **10.200 €** |

El coste de operación en un entorno comercial, que sí requiere licencias de pago, se analiza en el modelo de negocio.

## 7. Modelo de negocio

El modelo de negocio, elaborado por Yiran Zhang, sigue el lienzo de modelo de negocio (*Business Model Canvas*). Su idea central es que **GreenSat es gratuita para el agricultor** y se financia con la **venta de la aplicación completa** a una organización que quiera ofrecérsela a los agricultores. Funciona, por tanto, como una plataforma con dos tipos de cliente: quien la usa y quien la compra.

### 7.1. Lienzo del modelo de negocio

![Figura 5. Lienzo del modelo de negocio de GreenSat](memoria/fig5_lienzo.png)

*Figura 5. Lienzo del modelo de negocio de GreenSat*

Los apartados siguientes desarrollan cada bloque del lienzo.

### 7.2. Mercado

El punto de entrada de GreenSat es el SIGPAC, porque todo agricultor que pide ayudas de la PAC declara en él sus parcelas. En la campaña 2026 lo hicieron **más de 563.000 agricultores y ganaderos**, sobre **22,03 millones de hectáreas** (MAPA, 2026). En 2023 había 771.047 explotaciones, con una superficie media de 30,38 ha que crece cada año (INE). Alrededor de 180.000 explotaciones usan ya maquinaria de precisión (Maldita, con datos de 2023).

Del lado de los compradores, la administración está invirtiendo en digitalizar el campo. El Ministerio de Agricultura destinó 223,4 millones de euros a 6.655 inversiones en agricultura de precisión (MAPA, septiembre de 2026). Una herramienta gratuita, ligada al SIGPAC y lista para usar encaja con ese objetivo.

### 7.3. Segmentos de clientes

**Usuarios.** El cliente principal es el agricultor que cada primavera hace su declaración de la PAC. Conoce bien sus parcelas y su cultivo declarado, que es justo lo que GreenSat necesita para empezar. No todos necesitan lo mismo:

- Al agricultor de **secano** le preocupa sobre todo la sequía; al de **regadío**, saber si riega bien. Por eso GreenSat compara siempre secano con secano y regadío con regadío cuando hay parcelas suficientes.
- Quien tiene **olivar o viña** piensa en años; en **cereales y hortalizas** el ciclo empieza y acaba en pocos meses.

El segundo segmento de usuarios son las **cooperativas y los asesores agrícolas**, que siguen decenas o cientos de parcelas. Para ellos GreenSat es una forma rápida de revisar las parcelas de sus socios y decidir a quién visitar primero.

**Compradores.** Quien paga no es quien usa la aplicación. Los compradores más claros son tres: una **administración pública** (el Ministerio o una consejería autonómica) que quiera dar a los agricultores una herramienta ligada al SIGPAC; una **cooperativa u organización agraria grande** que la ofrezca como servicio a sus socios; o una **empresa del sector**, como una aseguradora o una empresa de tecnología agrícola, que quiera incorporarla a su oferta.

**Efecto de red.** Cuantos más agricultores de una comarca usan GreenSat, más interesante es para el siguiente, gracias a *Agrofriends*, y más vale para quien la compra.

### 7.4. Propuesta de valor

**Para el agricultor:** una respuesta rápida y fiable. Toca su parcela en el mapa o escribe su referencia y, en segundos, sabe qué vigor tiene, cuánto podría alcanzar y dónde está la diferencia. No paga, no descarga imágenes, no instala nada y no necesita cuenta para el análisis. Alrededor de ese resultado encuentra lo que miraría después: la evolución de la campaña frente a un año normal, la humedad de la vegetación y avisos ante una caída brusca, una parcela que se queda atrás respecto a sus vecinas o un posible estrés hídrico. Las recomendaciones siguen reglas agronómicas fijas y dicen **qué conviene ir a comprobar**. Es una decisión consciente: el satélite ve que la planta tiene menos vigor, pero no sabe por qué.

**Para el comprador:** no compra una idea, sino un producto que ya funciona en cualquier parcela de España, con una metodología documentada, un código probado y una marca propia, y con la posibilidad de ofrecerlo a sus agricultores desde el primer día.

**Frente a la competencia.** Los visores públicos enseñan las parcelas, y las plataformas de monitorización por satélite muestran cómo está la parcela, normalmente con herramientas avanzadas de pago por hectárea (OneSoil). GreenSat añade el potencial aprendido de miles de parcelas españolas y la integración nativa con Catastro y SIGPAC, y es gratuita para el agricultor.

### 7.5. Canales

GreenSat se usa a través de la web. Para darla a conocer se combinan canales digitales con los lugares donde el agricultor ya se informa:

*Tabla 2. Canales de difusión*

| Canal | Cómo se usa |
| --- | --- |
| Redes sociales (Instagram, TikTok, Facebook, YouTube) | Clips cortos con casos de parcelas reales |
| Anuncios en redes | Campañas pequeñas en el lanzamiento, segmentadas por zona e interés agrícola |
| WhatsApp | Un mensaje con el vídeo y el enlace |
| Cooperativas y asesores | Presentación de la herramienta para que la recomienden a sus socios |
| Organizaciones agrarias y oficinas comarcales | Charlas y folletos donde el agricultor hace la PAC |
| Prensa agraria y medios locales | Notas de prensa y entrevistas en revistas del sector y radios comarcales |
| Ferias y jornadas | Demostraciones en directo con la parcela del propio visitante |
| *Agrofriends* | Cada agricultor que invita a sus vecinos hace la herramienta más útil para todos |

Todos los canales llevan a la web, cuya portada funciona como un breve documental: la cámara viaja desde el espacio hasta una parcela mientras explica cómo trabaja GreenSat.

### 7.6. Relación con clientes

El agricultor debe sentirse acompañado sin que eso exija atención telefónica: el análisis es de autoservicio y las reglas de avisos y recomendaciones hacen el papel del técnico que interpretaría la imagen. La fidelidad la construye *Agrofriends*, que convierte una herramienta de consulta ocasional en una comunidad a la que apetece volver.

Nada de esto funciona sin confianza. Por eso se explica de dónde sale cada dato, se publica cómo se calcula todo y se dice claramente lo que el satélite no puede saber. También se cuida la privacidad: no se usan el número de expediente de la PAC ni los importes de las ayudas, y la ubicación de cada usuario solo se muestra de forma aproximada y si él lo acepta.

### 7.7. Fuentes de ingresos

La fuente de ingresos es la **venta del activo**: la aplicación completa, con su código, su metodología, sus redes entrenadas y su marca, en un pago único a una organización que quiera ofrecérsela a los agricultores. El agricultor sigue sin pagar nada.

La gratuidad es una decisión estratégica. Al agricultor le cuesta probar herramientas digitales, y cualquier precio, por pequeño que sea, es una razón más para no hacerlo. Siendo gratis, la única pregunta que tiene que hacerse es si la herramienta le sirve. Y una base amplia de usuarios es precisamente lo que aumenta el valor del activo para el comprador.

**Valoración.** El precio se negocia con cada comprador. Como referencia, el límite inferior es el coste de reposición: lo que le costaría desarrollarla desde cero, estimado en unos 10.200 € solo en trabajo (apartado 6), sin contar el tiempo hasta tener un producto probado. El límite superior lo marca el valor para el comprador: el alcance entre sus agricultores y el ahorro frente a contratar o desarrollar una solución propia.

**Licencias que debe conocer el comprador.** Earth Engine, Open-Meteo y la imagen de EOX de la portada son gratuitos solo para uso no comercial. Una empresa que explote GreenSat comercialmente debe contratar sus planes de pago (el plan básico comercial de Earth Engine cuesta 500 $ al mes, según Google Cloud) y sustituir la imagen de la portada. Si es una administración que la ofrece gratis, el cambio es menor, aunque habrá que revisar las condiciones de cada servicio.

### 7.8. Recursos, actividades y socios clave

**Recursos clave.** Las imágenes y los datos del SIGPAC están al alcance de cualquiera; lo que no se puede descargar es la forma de combinarlos, que es el recurso más valioso:

- La **metodología**: el potencial por red neuronal y la comparación con vecinas del mismo cultivo, con reglas de avisos y recomendaciones.
- El **software**: servidor en FastAPI, web en React con MapLibre y deck.gl, y el motor de cálculo en un módulo propio que se prueba sin conexión.
- La **marca**: una oliva rodeada por la órbita de un satélite, la tipografía Manrope y una paleta esmeralda, arena, pizarra y oro que se aleja del verde habitual en agricultura.
- Los **datos** abiertos (FEGA, Sentinel-2, PNOA, meteorología) y el **cálculo en la nube** con Earth Engine, que evita almacenar imágenes.
- El **equipo**: tres estudiantes de Tecnologías de la Información Geográfica, con apoyo de inteligencia artificial en el desarrollo.

**Actividades clave.** Mantener fina la cadena de análisis de cualquier parcela de España y afinar las reglas de avisos; reentrenar las redes cada campaña; guardar en caché los análisis para no repetir cálculos; llevar *Agrofriends* de la demostración a usuarios reales; dar a conocer el producto; cumplir las licencias y la privacidad; y revisar y validar el código antes de cada entrega.

**Socios clave.** El FEGA aporta los recintos y cultivos declarados; Google, Earth Engine y la máscara de nubes Cloud Score+; Copernicus, las imágenes Sentinel-2; el IGN, la ortofoto PNOA; Open-Meteo, los datos meteorológicos; EOX, la imagen sin nubes de la portada; la UPM, el entorno donde nació el proyecto; y GitHub y Supabase, el alojamiento de la web y de la base de datos. Con todos se cumplen sus licencias y se cita siempre la fuente.

### 7.9. Estructura de costes

Hasta la venta no entran ingresos, así que el modelo solo funciona si los costes son mínimos, y lo son: el gasto en dinero es prácticamente cero. No se almacenan imágenes ni se mantienen servidores de cálculo propios.

- **Equipo** (fijo): el tiempo de los tres fundadores.
- **Cálculo en Earth Engine** (variable, crece con cada análisis): cuenta gratuita para uso académico y no comercial.
- **Servidor y base de datos** (fijos): servidores de la UPM o planes gratuitos (Supabase).
- **Web de demostración** (fijo): GitHub Pages, gratuito.
- **Meteorología** (variable): Open-Meteo, gratuito para uso no comercial.
- **Datos SIGPAC, Catastro, Sentinel-2 y PNOA:** sin coste.

Lo que sí se vigila es no superar las cuotas gratuitas, sobre todo en Earth Engine. La respuesta es la caché: un análisis ya hecho no se repite y las parcelas de una misma zona reutilizan los cálculos de sus vecinas, de modo que cada usuario nuevo de una comarca cuesta menos que el anterior.

### 7.10. Comunicación: vídeos

Se produjeron dos vídeos. El de **demostración** recorre la aplicación de principio a fin: portada, selección de parcelas, cálculo con el satélite, zonas de mejora y *Agrofriends*. El **promocional** es una pieza corta para redes sociales que presenta el problema, la solución en una frase y el resultado en 3D. \[Añadir los enlaces.\]

## 8. Resultados esperados

### 8.1. Productos finales

- **Aplicación web GreenSat**, con portada, cálculo de potencial, seguimiento de campaña y *Agrofriends*, instalable en Windows y Mac.
- **Redes neuronales** por cultivo para la provincia de Madrid y un **ejecutable** que entrena el resto de España.
- **Base de datos compartida** con las redes y muestras de entrenamiento, accesible para cualquier instalación.
- **Repositorio de código** documentado, con pruebas automáticas.
- **Modelo de negocio**, vídeos de demostración y promoción, y esta memoria.

### 8.2. Impacto

GreenSat convierte un análisis que hoy requiere un técnico SIG en una consulta de segundos. Para el agricultor, eso significa saber dónde concentrar visitas, análisis e inversiones. Para el asesor y la cooperativa, significa priorizar entre muchas explotaciones. Para el entorno, significa aplicar menos insumos donde el terreno no da más de sí.

### 8.3. Indicadores de éxito

- **Calidad del modelo:** cobertura de las redes en torno a 0,90 sobre datos de validación.
- **Rendimiento:** menos de 30 s para analizar una zona nueva y respuesta inmediata en zonas ya consultadas.
- **Usabilidad:** que un usuario sin formación complete el recorrido (elegir parcelas, calcular, interpretar) sin ayuda.
- **Despliegue:** instalación correcta en equipos limpios de ambos sistemas operativos.
- **Negocio:** número de agricultores activos y de parcelas analizadas por comarca, que es lo que da valor al activo, y cierre de la venta con una organización.

## 9. Riesgos y limitaciones

### 9.1. Riesgos y mitigación

*Tabla 3. Riesgos y estrategias de mitigación*

| Riesgo | Tipo | Mitigación |
| --- | --- | --- |
| Un servicio público deja de responder o cambia su formato | Técnico | Reintentos, caché local, avisos claros y módulos de descarga independientes |
| Fuerte dependencia de Google Earth Engine | Técnico | Los cálculos están en un módulo propio trasladable a otra plataforma, y la caché reduce el uso |
| Superar las cuotas gratuitas si el uso crece | Financiero | Caché de análisis y vigilancia del consumo en Earth Engine |
| Pocas parcelas de referencia para un cultivo | Técnico | Búsqueda en radios crecientes hasta toda España y aviso explícito si no hay datos |
| Entrenar toda España requiere muchas horas de proceso | Logístico | Demostración en Madrid y ejecutable que entrena de forma desatendida y reanudable |
| El cultivo declarado es el de la última campaña publicada y puede no ser el sembrado | Técnico | Se indica como límite del análisis y el dato se actualiza cada campaña |
| Pocas imágenes útiles en zonas muy nubosas (cornisa cantábrica) | Técnico | Composición de varios veranos y aviso cuando los datos son escasos |
| Al agricultor le cuesta adoptar herramientas digitales | Comercial | Uso gratuito y sin cuenta, y llegada a través de las cooperativas |
| No encontrar comprador para el activo | Comercial | Tres perfiles de comprador distintos y un producto ya operativo que se puede demostrar |
| Filtración de claves o datos personales | Legal | Claves fuera del repositorio, seguridad a nivel de fila y cumplimiento del RGPD |

### 9.2. Limitaciones

- **Localiza, no diagnostica.** GreenSat dice dónde y cuánto, no por qué. La causa (agua, suelo, plagas, manejo) la determina el técnico en campo.
- **El NDVI mide vigor, no cosecha.** Traducir la brecha a kilogramos o euros exige datos de rendimiento que no son públicos.
- **Resolución del relieve.** El modelo de elevaciones de 30 m no capta microrrelieves en parcelas muy pequeñas.
- **El suelo no es una entrada.** No existe cartografía de suelos abierta con resolución suficiente; parte de lo que la red atribuye a manejo podría deberse al suelo.
- **Validación en campo pendiente.** Las zonas de mejora aún no se han contrastado con visitas técnicas.

## 10. Reparto del trabajo

El trabajo se repartió a partes iguales, unas 110 horas por persona y 330 en total. Las revisiones de cada iteración se hicieron entre los tres.

*Tabla 4. Reparto del trabajo*

| Miembro | Responsabilidad | Horas |
| --- | --- | --- |
| Carlos del Valle Fontán | Lógica de la aplicación y redes neuronales: integración de datos, motor de cálculo, entrenamiento y validación, servidor y bases de datos. Redacción de la memoria | 110 |
| Celeste Maldonado | Interfaz web: experiencia de usuario, portada, mapa 3D, panel de resultados y *Agrofriends*. Gestión del proyecto: planificación, seguimiento de las iteraciones, riesgos y coordinación de las pruebas | 110 |
| Yiran Zhang | Modelo de negocio: mercado, competencia, lienzo, precios, costes y viabilidad. Vídeos de demostración y promoción, y presentación final | 110 |

## 11. Conclusiones

**Relevancia.** GreenSat demuestra que el análisis espacial puede salir del escritorio del técnico y llegar al agricultor. Basta con señalar las parcelas para saber, en segundos, dónde rinde el cultivo por debajo de lo que permiten su terreno y su clima. El valor no está en ver el vigor, que ya ofrecen otras herramientas, sino en compararlo con un **potencial** aprendido de miles de parcelas en condiciones equivalentes.

**Rigor.** La regresión por cuantiles da al potencial un significado preciso: el vigor de las mejores parcelas en el mismo medio físico. La validación por cobertura comprueba que las redes cumplen esa definición.

**Viabilidad.** Todos los datos son públicos, las redes ocupan kilobytes y se entrenan en segundos, y el coste de operación es prácticamente nulo, lo que permite ofrecerla gratis al agricultor y financiarla con la venta del activo.

**Sostenibilidad.** El sistema se actualiza solo: Catastro y SIGPAC se consultan siempre al día, y un único ejecutable reentrena las redes cada año para toda España.

**Aprendizaje.** El desarrollo iterativo fue determinante. Las decisiones que más mejoraron la aplicación surgieron de probar cada versión con casos reales, no del plan inicial.

**Líneas futuras:** completar el entrenamiento nacional, traducir la brecha a euros por cultivo, exportar mapas de prescripción para maquinaria agrícola, enviar alertas durante la campaña, desarrollar una versión móvil y validar los resultados en campo con cooperativas.

## 12. Referencias

**Bibliografía científica**

1. Beven, K. J. y Kirkby, M. J. (1979). A physically based, variable contributing area model of basin hydrology. *Hydrological Sciences Bulletin*, 24(1), 43–69.
2. Gorelick, N. et al. (2017). Google Earth Engine: planetary-scale geospatial analysis for everyone. *Remote Sensing of Environment*, 202, 18–27.
3. Kingma, D. P. y Ba, J. (2015). Adam: a method for stochastic optimization. *International Conference on Learning Representations*.
4. Koenker, R. y Bassett, G. (1978). Regression quantiles. *Econometrica*, 46(1), 33–50.
5. Rouse, J. W. et al. (1974). Monitoring vegetation systems in the Great Plains with ERTS. *NASA Special Publication*, 351, 309–317.
6. Nature Food (2024). Estudio global sobre rendimientos alcanzables y brechas de rendimiento.
7. CIMMYT. Definición de brecha de rendimiento.

**Fuentes de datos**

8. Programa Copernicus (Unión Europea y ESA). Sentinel-2 MSI nivel 2A y Copernicus DEM GLO-30.
9. Dirección General del Catastro. Servicios INSPIRE de cartografía catastral.
10. Fondo Español de Garantía Agraria (FEGA). Sistema de Información Geográfica de Parcelas Agrícolas (SIGPAC), servicio OGC API – Features.
11. Instituto Geográfico Nacional. Plan Nacional de Ortofotografía Aérea (PNOA).
12. Yamazaki, D. et al. (2019). MERIT Hydro: a high-resolution global hydrography map. *Water Resources Research*, 55, 5053–5073.
13. Hijmans, R. J. et al. (2005). Very high resolution interpolated climate surfaces for global land areas (WorldClim). *International Journal of Climatology*, 25, 1965–1978.

**Mercado y sector**

14. Ministerio de Agricultura, Pesca y Alimentación (MAPA) (2026). Nota de prensa sobre la solicitud única de la PAC de la campaña 2026, 28 de julio de 2026.
15. Ministerio de Agricultura, Pesca y Alimentación (MAPA) (2026). Nota de prensa sobre las inversiones en agricultura de precisión, 14 de septiembre de 2026.
16. Instituto Nacional de Estadística (INE). España en cifras: agricultura, ganadería y pesca, con datos de la Encuesta sobre la Estructura de las Explotaciones Agrícolas 2023.
17. Eurostat (2023), recogido por Agronews Castilla y León. Uso de la agricultura de precisión en la Unión Europea.
18. Maldita.es (2025). Uso de tecnología en las explotaciones agrícolas españolas, con datos del INE de 2023.
19. Google Cloud. Planes y precios de Google Earth Engine.
20. OneSoil. Documentación de la plataforma.

**Documentos del proyecto**

21. Zhang, Y. (2026). *GreenSat: memoria del Business Model Canvas*. Documento interno del equipo.
22. Repositorio de código de GreenSat en GitHub (ratadecloaca/greensat).

## Anexo A. Glosario

- **NDVI:** índice de vegetación de diferencia normalizada; mide el vigor a partir del rojo y el infrarrojo cercano.
- **TWI:** índice topográfico de humedad; indica dónde tiende a acumularse el agua.
- **Potencial:** vigor que alcanzan las mejores parcelas del mismo cultivo en el mismo medio físico (percentil 90).
- **Brecha:** porcentaje del potencial que una zona no alcanza.
- **Cobertura:** proporción de píxeles de validación que quedan por debajo del potencial predicho; debe estar cerca de 0,90.
- **Recinto SIGPAC:** superficie continua con un único uso agrícola declarado.
- **Earth Engine:** plataforma de Google para procesar imágenes de satélite en la nube.
