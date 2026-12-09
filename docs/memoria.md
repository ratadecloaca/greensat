# GreenSat — Memoria del Proyecto Final

**Universidad Politécnica de Madrid · Diseño y Gestión de SIG · 4.º curso · Proyecto final en equipo**

**GreenSat: el potencial de cada parcela agrícola, visto desde el satélite**

Autores: Carlos del Valle Fontán · Celeste Maldonado · Yiran Zhang — Diciembre de 2026

## Resumen

GreenSat es una aplicación web que le dice a un agricultor, con solo señalar sus parcelas en el mapa, cuánto vigor tiene hoy su cultivo, cuánto podría llegar a tener y dónde se pierde la diferencia. Esa diferencia es la **brecha de rendimiento**.

La app combina tres capas de SIG. Las parcelas oficiales salen del Catastro y del SIGPAC. El vigor sale de siete veranos de Sentinel-2. El potencial lo estima una red neuronal entrenada con miles de parcelas del mismo cultivo y su relieve y clima. El resultado se pinta píxel a píxel, en celdas de 5 m, sobre el relieve en 3D, con zonas de mejora y un resumen por cultivo.

Resultados principales:

- **210 redes neuronales** entrenadas en cuatro provincias (Álava, Albacete, Alicante y Madrid), con **332.206 recintos** y **2,9 millones de píxeles** de referencia.
- **Cobertura media de 0,893 a 0,897** frente al objetivo de 0,90: el potencial estimado es el que alcanzan las mejores parcelas con el mismo terreno.
- Una parcela nueva se analiza en **10–20 s** la primera vez y al instante después, en cualquier punto de España.
- El usuario no aporta nada más que sus parcelas: ni planos, ni muestreos, ni sensores.
- El sistema ocupa **unos MB** en cada ordenador, frente a los 40–50 GB de la primera versión, que precalculaba España entera.

GreenSat no salió de un diseño cerrado, sino de **muchas iteraciones del equipo**: cada versión se construía, la probaban los tres miembros y se cambiaba lo que no funcionaba. El trabajo se repartió a partes iguales, unas 110 h por persona. Carlos del Valle hizo la lógica, las redes neuronales y la memoria; Celeste Maldonado, la interfaz web y la gestión del proyecto; Yiran Zhang, el modelo de negocio y los vídeos.

**Palabras clave:** SIG, teledetección, Sentinel-2, NDVI, SIGPAC, Catastro, red neuronal, regresión por cuantiles, brecha de rendimiento, agricultura de precisión, aplicación web.

## 1. Definición del problema y objetivos

### 1.1. Problema

Una parcela agrícola no es homogénea, pero casi siempre se maneja como si lo fuera. Hay laderas con más pendiente, vaguadas donde se acumula el agua y orientaciones distintas, y el cultivo responde distinto en cada una. El agricultor no tiene una forma barata de saber qué zonas rinden menos de lo que podrían.

Los datos para averiguarlo existen y son gratuitos: Catastro, SIGPAC, el programa Copernicus y los modelos de relieve. El obstáculo es que cada fuente tiene su formato y su servicio, y hace falta saber de SIG para descargarlas, alinearlas y cruzarlas. GreenSat hace ese trabajo por el agricultor y le da la respuesta en una pantalla.

La pregunta que responde es: **de lo que esta parcela podría dar, ¿cuánto está dando y dónde se pierde el resto?**

### 1.2. Por qué hace falta un SIG

El problema es espacial de principio a fin. Hay que encontrar las parcelas catastrales, cruzarlas con los recintos de cultivo del SIGPAC, derivar el relieve de un modelo de elevaciones, alinear imágenes de siete veranos en una rejilla común y devolver el resultado como superficies medibles sobre el mapa. Comparar una parcela con otras del mismo cultivo y del mismo tipo de terreno es, además, un análisis de vecindad: lo que define el potencial es dónde está cada píxel.

### 1.3. Objetivos

**Objetivo general.** Construir una aplicación web que, a partir solo de las parcelas que señala un agricultor, calcule de forma automática su vigor actual, su vigor potencial y la brecha entre ambos, en cualquier punto de España y en segundos.

| # | Objetivo específico | Estado |
| --- | --- | --- |
| 1 | Encontrar las parcelas del Catastro y su cultivo declarado en el SIGPAC sin que el usuario digitalice nada | Cumplido |
| 2 | Calcular el vigor (NDVI) medio de siete veranos y su variabilidad | Cumplido |
| 3 | Derivar relieve y clima de cada píxel: altitud, pendiente, orientación, humedad topográfica (TWI), temperatura y lluvia | Cumplido |
| 4 | Estimar con una red neuronal por cultivo y provincia el vigor que alcanzan las mejores parcelas con el mismo terreno | Cumplido |
| 5 | Resolver los cultivos con pocas parcelas ampliando la búsqueda hasta toda España | Cumplido |
| 6 | Mostrar actual, potencial y brecha sobre el relieve 3D, con zonas de mejora y resumen por cultivo | Cumplido |
| 7 | Responder en segundos sin almacenar España entera en cada ordenador | Cumplido |
| 8 | Que cualquier persona del equipo pueda instalarla con un doble clic en Windows y en Mac | Cumplido |
| 9 | Conectar agricultores cercanos (*Agrofriends*) | Cumplido |
| 10 | Definir un modelo de negocio viable y comunicar el producto con vídeos | Cumplido |

### 1.4. Usuarios

| Usuario | Qué necesita | Cómo lo resuelve GreenSat |
| --- | --- | --- |
| Agricultor | Saber dónde pierde vigor sin pagar un estudio a medida | Toca sus parcelas, pulsa *Calcular* y ve las zonas en 3D |
| Técnico o asesor agronómico | Saber a qué zona ir primero, en muchas explotaciones | Zonas de mejora con brecha, cultivo y superficie; varias parcelas a la vez |
| Cooperativas y aseguradoras | Ver el estado de muchos socios o pólizas | Resumen por cultivo (plan Profesional, apartado 11) |
| Comunidad agrícola | Compartir experiencias con vecinos del mismo cultivo | *Agrofriends* |

**Alcance.** Geográfico: cualquier parcela de España con Catastro y SIGPAC; redes entrenadas en cuatro provincias y, en el resto, la red de la provincia más cercana con ese cultivo. Temático: GreenSat localiza y cuantifica la brecha; no diagnostica la causa ni receta dosis, que siguen siendo decisión del agrónomo. Temporal: veranos de 2019 a 2026.

## 2. Análisis de requerimientos

### 2.1. Requerimientos funcionales

| ID | Requerimiento | Dónde se cumple |
| --- | --- | --- |
| RF1 | Mostrar las parcelas del Catastro al acercar el mapa y elegirlas con un clic o por referencia catastral | Mapa y panel *Mis parcelas* |
| RF2 | Distinguir parcelas con cultivo declarado en SIGPAC, rústicas sin declarar y suelo urbano | Capa del Catastro |
| RF3 | No mostrar datos de las parcelas hasta que el usuario pulse *Calcular* | Flujo *Potencial* |
| RF4 | Calcular NDVI actual, potencial y brecha por píxel en todas las parcelas elegidas a la vez | Motor (`consulta.py`) |
| RF5 | Ampliar la búsqueda de parcelas del mismo cultivo (50, 100, 200, 400 km y toda España) y avisar si no hay datos | Motor (`radio.py`) |
| RF6 | Pintar el resultado sobre el relieve 3D, con barrido del satélite y celdas de 5 m | Mapa (MapLibre) |
| RF7 | Mostrar zonas de mejora y resumen por cultivo | Panel de resultados |
| RF8 | Comparar un recinto con sus vecinas del mismo cultivo y ver la evolución de la campaña | Vista *Vigor* |
| RF9 | Perfiles, seguimientos, publicaciones y chat entre agricultores | *Agrofriends* |
| RF10 | Funcionar sin servidor como demostración, con los datos simulados señalados | Modo demo en GitHub Pages |

### 2.2. Requerimientos no funcionales

- **Sin datos del cliente:** solo las parcelas; nada de planos, muestreos ni sensores.
- **Rápido:** 10–20 s para una zona nueva; respuesta inmediata desde la caché.
- **Ligero:** unos MB por ordenador; las redes, unos KB cada una.
- **Fiable:** cada red se valida con un 20 % de píxeles apartados; semilla fija para poder repetir el resultado.
- **Robusto:** reintentos en cada servicio y avisos claros si falla internet o Earth Engine; el mapa no se congela.
- **Usable:** diseñado para ordenador, sin conocimientos de SIG; nada de números hasta calcular.
- **Instalable:** un doble clic en Windows (`GreenSat.bat`) o Mac (`GreenSat.command`).
- **Seguro:** ninguna clave secreta en el repositorio; la base de datos compartida solo permite lectura pública.

### 2.3. Datos necesarios

| Fuente | Qué aporta | Servicio | Tipo |
| --- | --- | --- | --- |
| Catastro (DGC) | Polígono y referencia de cada parcela | WFS INSPIRE | Vector |
| SIGPAC (FEGA) | Recintos y cultivo declarado (producto, secano o regadío) | OGC API – Features | Vector |
| Sentinel-2 L2A (Copernicus) | Bandas roja (B04) e infrarroja (B08), veranos 2019–2026 | Google Earth Engine | Ráster 10 m |
| Cloud Score+ (Google) | Máscara de nubes | Google Earth Engine | Ráster |
| Copernicus DEM GLO-30 | Altitud, pendiente y orientación | Google Earth Engine | Ráster 30 m |
| MERIT Hydro | Área drenada para el TWI | Google Earth Engine | Ráster 90 m |
| WorldClim | Temperatura media y lluvia anual | Google Earth Engine | Ráster 1 km |
| Open-Meteo | Lluvia y temperatura recientes | API REST | Serie |
| PNOA (IGN) y Terrain Tiles | Ortofoto de fondo y relieve 3D del mapa | WMTS y teselas abiertas | Ráster |

Todas las fuentes son públicas. Earth Engine exige un proyecto de Google registrado, gratuito para uso académico.

### 2.4. Recursos

- **Humanos:** tres personas, unas 110 h cada una (apartado 12).
- **Técnicos:** portátiles sin GPU dedicada (Windows y Mac), Google Earth Engine, Supabase (plan gratuito), GitHub y GitHub Pages.
- **Financieros:** software libre o gratuito y datos públicos; el coste como trabajo profesional se estima en el apartado 10.

## 3. Diseño conceptual

### 3.1. Modelo de datos

- Una **parcela catastral** contiene uno o varios **recintos SIGPAC**. Se clasifica como *declarada* si tiene recintos con cultivo, *sin declarar* si es rústica y no los tiene, y *suelo urbano* según su referencia catastral.
- Cada recinto tiene un **cultivo** (producto SIGPAC y sistema, secano o regadío).
- Cada **píxel** de 10 m tiene su NDVI medio, su variabilidad, su relieve y su clima.
- Cada combinación de **provincia y cultivo** tiene una **red neuronal** entrenada con los píxeles del núcleo de sus recintos (sin la franja de 10 m del linde, donde se mezclan caminos y lindes).
- La red asigna a cada píxel un **NDVI potencial**; la **brecha** es lo que le falta al actual para llegar a él.
- Las **zonas de mejora** agrupan píxeles con una brecha parecida.

### 3.2. Capas

| Grupo | Capa | Tipo |
| --- | --- | --- |
| Entradas | Parcelas del Catastro, recintos SIGPAC | Polígono |
| Entradas | Tesela de 9 bandas: NDVI medio, CV del NDVI, altitud, pendiente, orientación norte y este, TWI, temperatura, lluvia | Ráster 10 m, teselas de 1 km |
| Modelos | Red por provincia y cultivo, con su validación; muestra de píxeles comprimida | JSON y binario |
| Salidas | NDVI actual, potencial y brecha por celda de 5 m | Malla |
| Salidas | Zonas de mejora, resumen por cultivo | Polígono y tabla |

### 3.3. Flujo

El proceso sigue el esquema extraer, transformar y cargar. Se extraen las parcelas, los recintos y los píxeles de la zona; se transforman en covariables y se pasan por la red; y se carga el resultado en el mapa. La diferencia con un SIG de escritorio es que nada se descarga por adelantado: cada dato se pide la primera vez que alguien mira esa zona y se guarda en caché.

## 4. Diseño lógico y físico

### 4.1. Almacenamiento

| Almacén | Tecnología | Contenido | Papel |
| --- | --- | --- | --- |
| Caché del motor | SQLite con índice espacial R\*Tree | Recintos, teselas, redes, muestras, zonas ya consultadas | Lo ya descargado; se puede borrar y se regenera sola |
| Caché del Catastro | SQLite con R\*Tree | Parcelas por teselas de 500 m | Pinta el mapa al instante en zonas ya vistas |
| Nube compartida | Supabase (PostgreSQL) | `motor_modelos`, `motor_muestras` | Redes y muestras que entrena una persona y usan todos; lectura pública con RLS |
| Red social | Supabase (PostgreSQL y Auth) | Perfiles, parcelas, publicaciones, mensajes, seguimientos | *Agrofriends* |

Cada red se guarda como JSON (pesos, medias y desviaciones de las entradas) con su validación; la clave es provincia, cultivo y campaña. Las muestras van en float16 comprimido, unos 20 KB por cultivo y provincia.

Sistemas de referencia: el mapa trabaja en WGS84; cada cálculo se hace en la proyección UTM de su provincia (ETRS89, husos 29 a 31) para medir en metros; las teselas de 1 km se alinean a múltiplos de 10 m para que un píxel sea el mismo en todas las capas.

### 4.2. Tecnologías

| Capa | Elección | Por qué |
| --- | --- | --- |
| Imágenes | Google Earth Engine | Siete veranos de Sentinel-2 de toda España procesados en los servidores de Google; solo bajan los píxeles necesarios |
| Servidor | Python, FastAPI | Mismo lenguaje que el análisis; sirve la API y la web |
| Análisis espacial | rasterio, Shapely, pyproj, SciPy | Lectura de teselas, recortes, proyecciones y remuestreo |
| Red neuronal | PyTorch o NumPy | La misma red en los dos; NumPy evita instalar PyTorch |
| Web | React, TypeScript, Vite | Interfaz rápida y tipada |
| Mapa | MapLibre GL con relieve 3D y deck.gl | Mapas vectoriales abiertos, terreno 3D y columnas extruidas |
| Datos compartidos | Supabase | PostgreSQL gestionado, autenticación y reglas de acceso |
| Código y calidad | GitHub, GitHub Actions, pytest | Versiones, tests automáticos y demo publicada |

![Figura 1. Arquitectura de GreenSat](memoria/fig1_arquitectura.png)

*Figura 1. Arquitectura de GreenSat*

El navegador solo habla con el servidor. El motor pide a cada servicio público lo que falta y lo guarda en la caché; las redes llegan de Supabase, donde las deja el entrenamiento anual.

## 5. Adquisición y procesamiento de datos

### 5.1. Recolección

| Dato | Cuándo se pide | Cómo |
| --- | --- | --- |
| Parcelas del Catastro | Al acercar el mapa | WFS INSPIRE por teselas de 500 m, 8 en paralelo; búsqueda por referencia con la consulta *GetParcel* |
| Recintos SIGPAC | Al acercar el mapa | Celdas de unos 1 km, 12 en paralelo (el servicio devuelve como mucho 250 recintos por petición) |
| Píxeles del satélite | Al pulsar *Calcular* | Teselas de 1 km × 1 km con las 9 bandas, calculadas en Earth Engine; unos 6,5 s cada una |
| Redes neuronales | Al calcular un cultivo | Supabase, la primera vez que hace falta una provincia |

Todo lo descargado queda en la caché local: la segunda vez que se mira una zona no se pide nada.

### 5.2. Vigor

Con las bandas del infrarrojo cercano (B08) y del rojo (B04) se calcula el NDVI. De cada verano (15 de junio a 15 de septiembre) se toma la mediana de las imágenes sin nubes, y después se promedian los veranos de 2019 a 2026, para que un año de sequía no decida el resultado. El coeficiente de variación mide lo estable que es cada píxel.

```math
\mathrm{NDVI} = \frac{B08 - B04}{B08 + B04}, \qquad \overline{\mathrm{NDVI}} = \frac{1}{A}\sum_{a=2019}^{2026} \mathrm{NDVI}_a, \qquad CV = \frac{\sigma_{\mathrm{NDVI}}}{\overline{\mathrm{NDVI}}}
```

### 5.3. Relieve y clima

Del modelo de elevaciones se obtienen la altitud, la pendiente y la orientación. La orientación entra como coseno (norte) y seno (este), para que 359° y 1° sean vecinos. El índice topográfico de humedad indica dónde se acumula el agua, con *a* el área que drena hacia la celda por unidad de ancho y β la pendiente:

```math
TWI = \ln\left(\frac{a}{\tan \beta}\right)
```

La temperatura media y la lluvia anual de WorldClim hacen falta porque cada red cubre una provincia entera, donde el clima sí cambia.

### 5.4. Red neuronal

Para cada provincia y cultivo se entrena una red pequeña con los píxeles del núcleo de sus recintos. Recibe las siete covariables tipificadas (z = (x − μ)/σ) y devuelve el NDVI potencial del píxel:

```math
\hat{y} = \sum_{j=1}^{8} v_j \tanh\left(\sum_{i=1}^{7} w_{ji} z_i + b_j\right) + c \qquad (7 \cdot 8 + 8) + (8 + 1) = 73 \text{ parámetros}
```

No se le pide la media de las parcelas parecidas sino el **percentil 90**: lo que consiguen las mejores con un terreno y un clima parecidos. Para ello se entrena con la pérdida *pinball* con τ = 0,90, en la que quedarse corto pesa nueve veces más que pasarse (regresión por cuantiles, Koenker y Bassett, 1978):

```math
L_\tau(e) = \max\big(\tau e,\; (\tau - 1)\, e\big), \qquad e = y - \hat{y}
```

| Parámetro | Valor |
| --- | --- |
| Arquitectura | 7 entradas → 8 neuronas tanh → 1 salida |
| Datos por red | Hasta 40.000 píxeles de hasta 250 recintos, repartidos por la provincia |
| Reparto | 80 % entrenamiento, 20 % validación, semilla fija |
| Motor | PyTorch o NumPy, la misma red |
| Tiempo | 7–11 s por red en un portátil sin GPU |
| Cultivos con pocas parcelas | Red entrenada al momento con parcelas del mismo cultivo a 50, 100, 200 o 400 km, o de toda España; si no, la de la provincia más cercana |

### 5.5. Brecha, malla fina y zonas de mejora

La brecha se expresa como porcentaje del potencial que no se alcanza, para que valga igual en cualquier cultivo, y se acota entre 0 y 100. Una brecha de 0 significa que esa zona ya rinde como las mejores parcelas con su mismo terreno.

```math
B = 100 \cdot \frac{\mathrm{NDVI}_{pot} - \overline{\mathrm{NDVI}}}{\mathrm{NDVI}_{pot}}
```

El resultado de 10 m se remuestrea por interpolación bilineal a celdas de 5 m recortadas al linde de cada parcela, para que el relieve 3D muestre la forma real de la parcela. Las zonas de mejora se obtienen reclasificando la brecha en tramos, suavizándola con un filtro mayoritario y convirtiéndola en polígonos.

## 6. Desarrollo por iteraciones

GreenSat no se diseñó de una vez. Se construyó en **siete iteraciones**, y en cada una se repetía el mismo ciclo: una versión que funcionara, una prueba de los tres miembros en sus propios ordenadores y con parcelas reales, una lista de lo que no convencía y una nueva versión. Muchas decisiones que hoy parecen evidentes (no enseñar números hasta calcular, el relieve 3D, las celdas de 5 m, el motor bajo demanda) salieron de esas pruebas y no del plan inicial.

| # | Iteración | Qué se construyó | Qué detectó el equipo al probarla | Qué cambió |
| --- | --- | --- | --- | --- |
| 1 | Vista *Vigor* | Un recinto SIGPAC comparado con sus vecinas del mismo cultivo, evolución de la campaña, lluvia y avisos; modo demo en GitHub Pages | Comparar con la media de las vecinas no dice cuánto podría dar la parcela | Se añade una red neuronal que estime el potencial |
| 2 | Motor por provincias | Recintos, imágenes de 8 km y redes de toda una provincia calculados por adelantado; redes compartidas en Supabase | Funciona, pero España entera ocuparía 40–50 GB y tardaría días | Se replantea el almacenamiento (iteración 6) |
| 3 | *Mi explotación* con el Catastro | Parcelas catastrales clasificadas en declaradas, sin declarar y urbanas; varias parcelas a la vez; colores por cultivo | Demasiados datos en pantalla antes de calcular; el panel lateral confundía | Nada se muestra hasta pulsar *Calcular*; panel de resultados nuevo |
| 4 | Relieve 3D y satélite | Terreno 3D, barrido de un pequeño satélite que va pintando columnas por NDVI | Los píxeles de 10 m se veían como cuadros enormes; el mapa se congelaba al mover la cámara | Malla bilineal de 5 m recortada al linde; bucle de dibujo protegido |
| 5 | Portada y *Agrofriends* | Portada que baja desde el espacio con el *scroll*; red social de agricultores; botones con iconos de línea | Los emoticonos daban aspecto poco profesional; textos de ayuda que sobraban | Iconos de línea y textos más cortos |
| 6 | Motor bajo demanda | Entrenamiento con muestras de Earth Engine; recintos y píxeles pedidos solo al usarse; red de radio ampliado para cultivos raros | Las peticiones grandes a Earth Engine se quedaban colgadas | Peticiones en lotes pequeños, en paralelo y con plazo máximo |
| 7 | Listo para el equipo | Instaladores de un doble clic para Windows y Mac, proyecto de Earth Engine compartido, README completo | La app solo funcionaba de verdad en el ordenador de quien la había programado | Se probó en un equipo limpio hasta que funcionó sin ayuda |

Tres aprendizajes del proceso:

1. **Probar con parcelas reales cambia el diseño.** El relieve 3D, la malla de 5 m y el aviso de *sin datos* aparecieron al mirar parcelas concretas de Madrid, Albacete y Alicante, no al planificar.
2. **Lo que funciona en un ordenador no está terminado.** La regla del equipo pasó a ser que una funcionalidad está hecha cuando funciona en el ordenador de otro miembro.
3. **Escalar obliga a rehacer.** El motor por provincias era correcto para una provincia y absurdo para España; repensarlo redujo el almacenamiento de decenas de GB a unos MB.

## 7. Implementación final

### 7.1. Motor

El motor es la parte del servidor que hace el análisis. Trabaja en dos momentos:

1. **Entrenamiento, una vez al año y por una sola persona.** Por cada provincia se bajan sus recintos SIGPAC a una base temporal. Earth Engine devuelve solo una muestra de píxeles del núcleo de hasta 250 recintos por cultivo, y con ella se entrena una red por cultivo. Las redes y una muestra comprimida se suben a Supabase.
2. **Uso, cada vez que alguien pulsa *Calcular*.** Se piden a Earth Engine los píxeles de las parcelas elegidas, en teselas de 1 km, y se busca la red adecuada en este orden:
   1. la de su provincia, local o bajada de Supabase;
   2. una entrenada al momento con muestras del mismo cultivo cada vez más lejos (50, 100, 200 y 400 km, y toda España);
   3. la de la provincia más cercana que tenga ese cultivo;
   4. si no hay nada en ninguna parte, la app lo dice.

| Módulo | Función |
| --- | --- |
| `catastro.py` | Parcelas del Catastro por teselas, clasificación y búsqueda por referencia |
| `recintos.py` | Recintos SIGPAC por celdas de la zona que se mira |
| `teselas.py` | Imagen de 9 bandas en Earth Engine y teselas de 1 km en caché |
| `muestras.py` | Entrenamiento con muestras de Earth Engine |
| `red.py` | La red neuronal (PyTorch o NumPy) |
| `radio.py` | Red de radio ampliado para cultivos con pocas parcelas |
| `consulta.py` | Actual, potencial, brecha, malla de 5 m y resumen por cultivo |
| `zonas.py` | Zonas de mejora |
| `nube.py` | Subida y bajada de redes y muestras en Supabase |

### 7.2. Interfaz

- **Portada:** la cámara baja desde el espacio hasta una parcela real siguiendo el *scroll* y explica el producto en pocas pantallas.
- **Potencial:** al acercar el mapa aparecen las parcelas del Catastro con su clase. El usuario las toca para añadirlas a *Mis parcelas* (o escribe su referencia catastral) y pulsa *Calcular*. Un pequeño satélite barre las parcelas sobre el relieve 3D y deja columnas de 5 m coloreadas. Las tarjetas *Actual*, *Potencial* y *Brecha* cambian lo que se pinta, y los botones *Zonas de mejora* y *Por cultivo* abren el detalle.
- **Vigor:** un recinto frente a sus vecinas del mismo cultivo, con la evolución de la campaña, lluvia y humedad (NDMI) y avisos agronómicos.
- **Agrofriends:** perfiles, seguimientos, publicaciones y chat entre agricultores cercanos.

## 8. Pruebas y validación

### 8.1. Validación de las redes

Si una red ha aprendido bien el percentil 90, en los píxeles que no vio al entrenar el 90 % de las parcelas debería quedar por debajo de lo que predice. A esa proporción se le llama **cobertura**, y el objetivo es 0,90.

| Provincia | Redes (cultivos) | Recintos | Píxeles | Cobertura media | Peor y mejor red | Entrenamiento medio |
| --- | --- | --- | --- | --- | --- | --- |
| Álava | 36 | 39.862 | 441.351 | 0,894 | 0,860 – 0,911 | 6,7 s |
| Albacete | 80 | 168.168 | 1.237.311 | 0,897 | 0,862 – 0,920 | 11,1 s |
| Alicante | 56 | 47.910 | 542.170 | 0,893 | 0,865 – 0,924 | 10,2 s |
| Madrid | 38 | 76.266 | 662.334 | 0,896 | 0,868 – 0,909 | 7,1 s |
| **Total** | **210** | **332.206** | **2.883.166** |  |  |  |

Las cuatro provincias quedan entre 0,3 y 0,7 puntos por debajo del 0,90: el potencial estimado es algo más exigente de lo pedido. Ninguna red baja de 0,860, lo que es aceptable para cultivos con pocas parcelas en su provincia.

### 8.2. Verificación del funcionamiento

- **Tests automáticos:** 34 pruebas con pytest que no necesitan internet (Catastro, SIGPAC, Earth Engine y Supabase simulados) y se ejecutan solas en GitHub Actions en cada cambio.
- **Ordenador limpio:** se simuló el equipo de un miembro nuevo con la caché vacía, en Aranjuez (Madrid) y en La Roda (Albacete). Las redes se bajaron de Supabase, los recintos llegaron en menos de 1 s y el cálculo de tres parcelas tardó 11 y 21 s. Una parcela de Toledo, provincia sin red propia, usó la de la provincia más cercana con su cultivo.
- **Cultivos raros:** calabaza encontró 52 recintos a menos de 50 km y entrenó su red al momento; acelga, pepino y espinaca se marcaron como *sin datos en España*.
- **Instalación:** `GreenSat.bat` y `GreenSat.command` se probaron desde cero: instalan lo necesario, piden el proyecto de Earth Engine, inician sesión en Google y abren la app.

### 8.3. Validación con usuarios

Los tres miembros probaron cada iteración con parcelas reales y sus comentarios cambiaron el diseño (apartado 6). Queda pendiente contrastar las zonas de mejora en campo con un técnico agrónomo. \[Completar si se hicieron pruebas con agricultores: número de personas, tareas y resultados.\]

## 9. Documentación, despliegue y mantenimiento

### 9.1. Documentación y formación

| Material | Para quién | Contenido |
| --- | --- | --- |
| README del repositorio | Usuario y equipo | Instalación en Windows y Mac, uso, funcionamiento, configuración y problemas frecuentes |
| Carpeta `docs/` | Desarrollador | Arquitectura, metodología, motor, requisitos, fuentes y licencias |
| Vídeos | Agricultores, profesorado e inversores | Demostración de la app y vídeo promocional (apartado 11.6) |
| Esta memoria | Profesorado | Diseño completo del proyecto |

Al agricultor no hace falta formarle: la portada y el vídeo de demostración le enseñan el recorrido, y la app le guía con mensajes en pantalla (*Acerca el mapa a tus parcelas*, *Toca tus parcelas para añadirlas*).

### 9.2. Despliegue

- **Código:** repositorio público en GitHub (`ratadecloaca/greensat`).
- **Instalación:** `git clone` y un doble clic en `GreenSat.bat` (Windows) o `GreenSat.command` (Mac). La primera vez instala las dependencias y prepara la web, pide el proyecto de Earth Engine y abre la app en el navegador.
- **Acceso a Earth Engine:** un proyecto compartido del equipo; cada miembro entra con su propia cuenta de Google, dada de alta en el proyecto.
- **Demo:** versión sin servidor en GitHub Pages, con los datos simulados señalados en pantalla.

### 9.3. Mantenimiento

- **Datos:** Catastro y SIGPAC se consultan al usarse, así que siempre están al día. Cada año, después del 15 de septiembre, una persona reentrena las redes con `Precalcular.bat` o `Entrenar_Espana.bat` y las sube a Supabase; los demás las reciben sin hacer nada.
- **Servicios:** si uno cambia su dirección o su formato, solo se toca su módulo. El cambio del modelo de elevaciones de Copernicus a su versión de 2024 se resolvió con una línea.
- **Calidad:** los tests se ejecutan solos en cada cambio.
- **Seguridad:** las claves secretas solo están en el `.env` de cada ordenador, fuera de GitHub, y la clave secreta de Supabase se rota periódicamente.

## 10. Gestión del proyecto

La gestión la llevó Celeste Maldonado. El reto era entregar un producto que funcione, no solo un análisis, en unas cuatro semanas y con tres perfiles distintos trabajando a la vez sobre el mismo código.

### 10.1. Metodología

- **Iterativa e incremental.** Siete iteraciones cortas (apartado 6). Cada una terminaba en una versión que se pudiera enseñar y probar.
- **Revisión en equipo al final de cada iteración.** Los tres miembros probaban la versión en su ordenador con parcelas reales, se apuntaba lo que fallaba o confundía y se decidía qué entraba en la siguiente.
- **Tablero de tareas** con columnas *Por hacer*, *En curso*, *En revisión* y *Hecho*, una tarjeta por funcionalidad y un responsable por tarjeta.
- **Definición de hecho:** una funcionalidad está terminada cuando funciona en el ordenador de otro miembro.
- **Control de versiones en GitHub:** una rama para el motor y otra estable, unidas cuando el motor estuvo probado; tests automáticos en cada cambio.
- **Comunicación:** reunión semanal de seguimiento y contacto diario por mensajería para desbloquear.

### 10.2. Cronograma

![Figura 2. Cronograma de GreenSat](memoria/fig2_cronograma.png)

*Figura 2. Cronograma de GreenSat*

Las iteraciones técnicas se solaparon: mientras el motor cambiaba, la interfaz avanzaba sobre la versión anterior, y el modelo de negocio y los vídeos corrieron en paralelo todo el proyecto.

### 10.3. Presupuesto

Estimación de lo que costaría el desarrollo como trabajo profesional (tarifas supuestas):

| Concepto | Cantidad | Precio | Total |
| --- | --- | --- | --- |
| Lógica, redes neuronales, servidor y memoria | 110 h | 30 €/h | 3.300 € |
| Interfaz web y gestión del proyecto | 110 h | 30 €/h | 3.300 € |
| Modelo de negocio y vídeos | 110 h | 30 €/h | 3.300 € |
| Software (Earth Engine académico, Supabase, GitHub) | – | 0 € | 0 € |
| Datos (fuentes públicas) | 9 fuentes | 0 € | 0 € |
| Equipos informáticos (amortización) | 3 | 100 € | 300 € |
| **Total** |  |  | **10.200 €** |

En explotación comercial habría que añadir los costes recurrentes del apartado 11.4.

### 10.4. Riesgos

| Riesgo | Probabilidad | Impacto | Mitigación |
| --- | --- | --- | --- |
| Un servicio público no responde | Media | Alto | Reintentos, caché local y aviso claro en pantalla |
| Pocas parcelas de un cultivo | Alta | Medio | Radio ampliado hasta toda España; si no hay datos, se dice |
| Entrenar España no cabe en plazo ni en disco | Alta | Alto | Motor bajo demanda; cuatro provincias entrenadas para la demostración |
| La app solo funciona en un ordenador | Media | Alto | Instaladores de un doble clic y prueba en un equipo limpio |
| Filtración de claves | Baja | Alto | Claves fuera del repositorio, lectura pública con RLS y rotación |
| Desequilibrio de carga en el equipo | Media | Medio | Responsable por tarea y revisión semanal de horas |

## 11. Modelo de negocio y comunicación

El modelo de negocio y los vídeos los hizo Yiran Zhang. La conclusión es que GreenSat se puede sostener con un modelo *freemium*: gratis para empezar y de pago para quien gestiona más superficie. Basta con un 0,02 % de los agricultores que piden la PAC para cubrir los costes fijos.

### 11.1. Mercado

| Indicador | Valor | Fuente |
| --- | --- | --- |
| Agricultores y ganaderos que piden la PAC (campaña 2026) | Más de 563.000 | [MAPA, julio de 2026](https://www.lamoncloa.gob.es/serviciosdeprensa/notasprensa/agricultura/Paginas/2026/280726-solicitud-unica-pac.aspx) |
| Superficie declarada en la PAC 2026 | 22,03 millones de ha | [MAPA, julio de 2026](https://www.mapa.gob.es/dam/mapa/contenido/prensa/notas-de-prensa/documentos/documentos-2026/26-07-28-pac-campa-a-2026.pdf) |
| Explotaciones agrícolas (2023) | 771.047 | [INE](https://www.ine.es/prodyser/espa_cifras/12_AGRICULTURA_GANADERIA_Y_PESCA.pdf) |
| Superficie agrícola utilizada (2023) | 23,4 millones de ha; 30,38 ha de media por explotación | [INE](https://www.ine.es/prodyser/espa_cifras/12_AGRICULTURA_GANADERIA_Y_PESCA.pdf) |

El número de solicitantes baja un 3,3 % al año, pero las explotaciones son cada vez más grandes y profesionales. Todas declaran sus parcelas en el SIGPAC, que es justo la puerta de entrada de GreenSat.

### 11.2. Propuesta de valor y competencia

GreenSat responde una pregunta que los visores de NDVI no responden: no solo *cómo está* la parcela, sino *cuánto podría dar* comparada con las mejores parcelas del mismo cultivo y del mismo terreno.

| Alternativa | Qué ofrece | Diferencia de GreenSat |
| --- | --- | --- |
| Visor del SIGPAC y del Catastro | Parcelas y cultivo declarado | No mide el vigor ni el potencial |
| Plataformas de monitorización por satélite (por ejemplo, OneSoil) | NDVI gratis y herramientas avanzadas de pago por hectárea ([OneSoil](https://intercom.help/onesoil/en/articles/5237693-what-is-onesoil)) | GreenSat compara con un potencial aprendido de miles de parcelas españolas, sin que el usuario dibuje sus campos |
| Estudio agronómico a medida | Diagnóstico completo con visita | GreenSat es inmediato y barato; señala dónde ir primero |

### 11.3. Lienzo del modelo de negocio

| Bloque | Contenido |
| --- | --- |
| Segmentos | Agricultores profesionales; asesores agronómicos; cooperativas; aseguradoras agrarias |
| Propuesta de valor | Potencial y brecha de cada parcela en segundos, sin planos ni sensores |
| Canales | Web y demo pública; cooperativas y asesores como prescriptores; ferias agrarias; vídeos en redes |
| Relación con clientes | Autoservicio; comunidad *Agrofriends*; soporte por correo |
| Fuentes de ingresos | Suscripciones *Agricultor* y *Profesional* |
| Recursos clave | Motor y redes entrenadas; datos públicos; equipo |
| Actividades clave | Reentrenamiento anual; mejora de la app; captación de prescriptores |
| Socios clave | Google Earth Engine, Copernicus, FEGA y Catastro (datos); cooperativas |
| Costes | Earth Engine comercial, servidor, base de datos, marketing |

### 11.4. Precios y costes

| Plan | Para quién | Incluye | Precio |
| --- | --- | --- | --- |
| Gratis | Probar | Vista *Vigor*, *Agrofriends* y un cálculo de potencial al mes | 0 € |
| Agricultor | Una explotación | Cálculos ilimitados hasta 100 ha, zonas de mejora | 99 €/año |
| Profesional | Asesores y cooperativas | Varias explotaciones, resumen por cultivo, informes | 1 €/ha/año (mínimo 490 €) |

El coste fijo principal es Earth Engine: el uso no comercial es gratuito, pero en explotación comercial el plan *Basic* cuesta 500 $ al mes ([Google Cloud](https://cloud.google.com/earth-engine/pricing)). Añadiendo servidor, base de datos y marketing (estimación propia), los costes fijos rondan los **10.000 € al año**. Se cubren con unos **100 suscriptores del plan Agricultor**, o unos 20 del plan Profesional: el 0,02 % de los solicitantes de la PAC.

### 11.5. Escenario a tres años

| Año | Agricultor | Profesional | Ingresos | Costes fijos | Resultado |
| --- | --- | --- | --- | --- | --- |
| 1 | 150 | 10 | 19.750 € | 10.000 € | 9.750 € |
| 2 | 600 | 40 | 79.000 € | 18.000 € | 61.000 € |
| 3 | 1.500 | 100 | 197.500 € | 30.000 € | 167.500 € |

Escenario supuesto, con el plan Profesional al mínimo de 490 € y sin contar sueldos del equipo; sirve para comprobar que el modelo se sostiene con cuotas de mercado muy pequeñas.

### 11.6. Vídeos

| Vídeo | Para quién | Contenido | Duración |
| --- | --- | --- | --- |
| Demostración | Agricultores y profesorado | Recorrido completo: portada, elegir parcelas, *Calcular*, barrido del satélite, zonas de mejora y *Agrofriends* | \[completar\] |
| Promocional | Redes sociales e inversores | El problema, la solución en una frase y el resultado en 3D | \[completar\] |

&#91;Completar con los enlaces a los vídeos.\]

## 12. Reparto del trabajo

El trabajo se repartió por perfiles, con la misma carga para cada miembro: unas 110 h por persona y 330 h en total. Las revisiones de cada iteración las hicieron los tres.

| Miembro | Bloque | Tareas | Horas |
| --- | --- | --- | --- |
| Carlos del Valle Fontán | Lógica y redes neuronales | Descarga de Catastro, SIGPAC y Earth Engine; motor bajo demanda | 35 |
|  |  | Red neuronal, entrenamiento por provincias, radio ampliado y validación | 30 |
|  |  | Servidor, bases de datos (SQLite y Supabase) y tests | 20 |
|  | Memoria | Redacción de esta memoria | 25 |
|  | **Total** |  | **110** |
| Celeste Maldonado | Interfaz web | Diseño de la experiencia, portada, mapa 3D con el satélite, *Mis parcelas*, panel de resultados y *Agrofriends* | 70 |
|  | Gestión del proyecto | Planificación, tablero, revisiones de cada iteración, riesgos y coordinación de las pruebas | 40 |
|  | **Total** |  | **110** |
| Yiran Zhang | Modelo de negocio | Estudio de mercado y competencia, lienzo, precios, costes y viabilidad | 60 |
|  | Vídeos | Guion, grabación y montaje de la demostración y del vídeo promocional | 40 |
|  | Presentación | Material de la presentación final | 10 |
|  | **Total** |  | **110** |

## 13. Limitaciones, líneas futuras y conclusiones

### 13.1. Limitaciones

- **Cuatro provincias entrenadas.** En el resto de España se usa la red de la provincia más cercana con ese cultivo, que es menos precisa. El entrenamiento con muestras de Earth Engine funciona en lotes pequeños, pero todavía no se ha completado ninguna provincia entera con él.
- **Localiza, no diagnostica.** GreenSat dice dónde y cuánto, no por qué: la causa (agua, suelo, plagas o manejo) la decide quien pisa la parcela.
- **El NDVI mide vigor, no cosecha.** Traducir la brecha a kg/ha o a euros exige datos de rendimiento que la app no tiene.
- **Relieve de 30 m.** El modelo de elevaciones de Copernicus es más basto que el de 5 m del IGN; en parcelas pequeñas con mucho relieve pierde detalle.
- **Depende de internet y de Earth Engine.** Sin conexión solo funcionan las zonas ya consultadas.
- **Sin validación en campo** con un técnico agrónomo todavía.

### 13.2. Líneas futuras

- Entrenar todas las provincias y reentrenar cada año de forma automática.
- Traducir la brecha a euros por cultivo.
- Exportar mapas de prescripción para maquinaria (Shapefile o ISO-XML).
- Informe PDF por explotación y alertas cuando una parcela se aleje de su potencial durante la campaña.
- Versión móvil para consultar en el campo.
- Validación en campo con técnicos de cooperativas.

### 13.3. Conclusiones

1. **Se ha cumplido el objetivo.** Con solo tocar sus parcelas, un agricultor obtiene en segundos su vigor actual, su potencial y la brecha píxel a píxel sobre el relieve 3D, sin aportar planos, muestreos ni sensores.
2. **El potencial es lo que aporta valor.** Un NDVI bajo en una loma seca puede ser lo normal. La red separa lo que se debe al terreno y al clima de lo que no, y la brecha se queda solo con lo segundo. La validación de 210 redes lo confirma: la cobertura media está entre 0,893 y 0,897, frente a un objetivo de 0,90.
3. **El SIG es imprescindible.** Cruzar parcelas de dos registros oficiales, alinear siete veranos de imágenes, derivar el relieve y devolver superficies medibles son operaciones espaciales de principio a fin.
4. **Iterar fue la clave.** Las decisiones que más mejoraron la app (el motor bajo demanda, la malla de 5 m, no enseñar datos hasta calcular) salieron de probar cada versión en equipo, no del plan inicial.
5. **Es viable.** Los datos son públicos, las redes caben en unos KB y el modelo *freemium* cubre sus costes con un 0,02 % de los agricultores que piden la PAC.

## Referencias

1. Rouse, J. W. et al. (1974). Monitoring vegetation systems in the Great Plains with ERTS. *NASA Special Publication*, 351.
2. Koenker, R. y Bassett, G. (1978). Regression quantiles. *Econometrica*, 46(1), 33–50.
3. Beven, K. J. y Kirkby, M. J. (1979). A physically based, variable contributing area model of basin hydrology. *Hydrological Sciences Bulletin*, 24(1), 43–69.
4. Kingma, D. P. y Ba, J. (2015). Adam: a method for stochastic optimization. *ICLR*.
5. Paszke, A. et al. (2019). PyTorch: an imperative style, high-performance deep learning library. *NeurIPS*, 32.
6. Gorelick, N. et al. (2017). Google Earth Engine: planetary-scale geospatial analysis for everyone. *Remote Sensing of Environment*, 202, 18–27.
7. Yamazaki, D. et al. (2019). MERIT Hydro: a high-resolution global hydrography map. *Water Resources Research*, 55, 5053–5073.
8. Hijmans, R. J. et al. (2005). Very high resolution interpolated climate surfaces for global land areas. *International Journal of Climatology*, 25, 1965–1978.
9. Fondo Español de Garantía Agraria. SIGPAC, servicio OGC API – Features. https://sigpac-hubcloud.es
10. Dirección General del Catastro. Servicios INSPIRE de cartografía catastral. https://www.sedecatastro.gob.es
11. Copernicus. Sentinel-2 MSI Level-2A y Copernicus DEM GLO-30. https://dataspace.copernicus.eu
12. Ministerio de Agricultura, Pesca y Alimentación (2026). [Más de 563.000 agricultores y ganaderos presentan la solicitud única de la PAC para la campaña 2026](https://www.lamoncloa.gob.es/serviciosdeprensa/notasprensa/agricultura/Paginas/2026/280726-solicitud-unica-pac.aspx).
13. Instituto Nacional de Estadística. [España en cifras: agricultura, ganadería y pesca](https://www.ine.es/prodyser/espa_cifras/12_AGRICULTURA_GANADERIA_Y_PESCA.pdf).
14. Google Cloud. [Google Earth Engine pricing](https://cloud.google.com/earth-engine/pricing).
15. OneSoil. [What is OneSoil](https://intercom.help/onesoil/en/articles/5237693-what-is-onesoil).
16. Repositorio de GreenSat: https://github.com/ratadecloaca/greensat

## Anexo. Uso de inteligencia artificial

El diseño del sistema, la elección de los datos y los métodos, la definición de la brecha, las decisiones de cada iteración y la interpretación de los resultados son del equipo. Se han usado asistentes de inteligencia artificial como apoyo en la programación y la depuración, y en la redacción; todo el resultado se ha revisado y probado por el equipo.
