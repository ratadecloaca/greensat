# GreenSat — Memoria del Proyecto Final

**Universidad Politécnica de Madrid · Diseño y Gestión de SIG · 4.º curso · Proyecto final en equipo**

**GreenSat: el potencial de cada parcela agrícola, visto desde el satélite**

Autores: Carlos del Valle Fontán · Celeste Maldonado · Yiran Zhang — Diciembre de 2026

## Resumen

GreenSat es una aplicación web que le dice a un agricultor, con solo señalar sus parcelas en el mapa, cuánto vigor tiene hoy su cultivo, cuánto podría llegar a tener y dónde se pierde la diferencia. A esa diferencia la llamamos **brecha de rendimiento**.

Para calcularla, la aplicación reúne datos públicos que normalmente están dispersos: las parcelas del Catastro, los cultivos declarados en el SIGPAC, las imágenes del satélite Sentinel-2, el relieve y el clima. Una red neuronal aprende de miles de parcelas del mismo cultivo qué vigor alcanzan las mejores en un terreno parecido, y ese es el potencial con el que se compara cada parcela. El resultado se muestra sobre el relieve en 3D, con las zonas que más pueden mejorar.

El proyecto se construyó a base de muchas iteraciones del equipo: cada versión se programaba, la probábamos los tres con parcelas reales y se cambiaba lo que no funcionaba. La demostración funciona con la provincia de Madrid, y un ejecutable permite entrenar el resto de España sin tocar código. El trabajo se repartió a partes iguales entre los tres miembros.

**Palabras clave:** SIG, teledetección, Sentinel-2, NDVI, SIGPAC, Catastro, red neuronal, agricultura de precisión, aplicación web.

## 1. Introducción y objetivos

### 1.1. El problema

Una parcela agrícola no es homogénea, pero casi siempre se maneja como si lo fuera. Hay zonas con más pendiente, zonas donde se acumula el agua y laderas con distinta orientación, y el cultivo responde distinto en cada una. El agricultor no tiene una forma sencilla y barata de saber qué partes de su finca rinden por debajo de lo que podrían.

Los datos para averiguarlo existen y son gratuitos, pero están repartidos en varios organismos, cada uno con su formato, y hace falta saber de SIG para juntarlos. GreenSat hace ese trabajo por el agricultor y le da la respuesta en una pantalla.

### 1.2. Por qué un SIG

El problema es espacial de principio a fin: hay que localizar parcelas, cruzarlas con los cultivos declarados, analizar imágenes de satélite y relieve en la misma ubicación y devolver el resultado sobre un mapa. Además, el potencial de cada punto depende de dónde está y de cómo es su entorno, lo que convierte el análisis en un problema geográfico y no solo estadístico.

### 1.3. Objetivos

El objetivo general es construir una aplicación web que, a partir solo de las parcelas que señala un agricultor, calcule su vigor actual, su potencial y la brecha entre ambos, de forma automática y en segundos.

Los objetivos específicos fueron:

- Encontrar las parcelas y su cultivo sin que el usuario tenga que dibujar nada.

- Medir el vigor de la vegetación con imágenes de satélite de varios años.

- Estimar con inteligencia artificial el vigor que podría alcanzar cada zona.

- Mostrar el resultado de forma clara, sobre el relieve y con las zonas de mejora.

- Que cualquiera pueda instalar la aplicación con un doble clic.

- Definir un modelo de negocio viable y comunicar el producto.

### 1.4. Usuarios

El usuario principal es el **agricultor**, que quiere saber dónde pierde rendimiento sin pagar un estudio a medida. También están pensados para él los **asesores agronómicos** y las **cooperativas**, que gestionan muchas explotaciones y necesitan saber a qué parcela ir primero. Para todos ellos se añadió *Agrofriends*, un espacio para conectar con agricultores cercanos.

## 2. Requerimientos y datos

### 2.1. Qué debe hacer la aplicación

El usuario debe poder acercar el mapa a su zona, ver las parcelas del Catastro, elegir las suyas con un clic y pulsar *Calcular*. Hasta ese momento no se muestran datos, para no abrumarle. Tras el cálculo, la aplicación enseña el vigor actual, el potencial y la brecha sobre el relieve en 3D, las zonas de mejora y un resumen por cultivo. Si un cultivo no tiene datos suficientes o no hay conexión, la aplicación lo explica.

Además, debe ser rápida, funcionar sin que el usuario aporte planos ni sensores, ser fácil de instalar y no guardar claves privadas en el código.

### 2.2. Datos

Todos los datos son públicos:

- **Catastro:** las parcelas y su referencia catastral.

- **SIGPAC:** los recintos y el cultivo que declara cada agricultor.

- **Sentinel-2 (Copernicus):** imágenes de satélite de los últimos veranos, procesadas en Google Earth Engine.

- **Modelos de relieve y clima:** altitud, pendiente, orientación, humedad del terreno, temperatura y lluvia.

- **Ortofoto del PNOA:** el fondo del mapa.

## 3. Diseño del sistema

GreenSat tiene tres piezas: la **web**, que es lo que ve el usuario; el **servidor**, que hace el análisis; y una **base de datos en la nube** (Supabase), donde se guardan las redes neuronales ya entrenadas y los datos de *Agrofriends*.

La decisión de diseño más importante es que **los datos se piden solo cuando hacen falta**. Cuando el usuario mira una zona, el servidor descarga las parcelas y los recintos de esa zona; cuando pulsa *Calcular*, pide al satélite solo los píxeles de sus parcelas. Todo lo descargado se guarda para no pedirlo dos veces. Así la aplicación ocupa muy poco en cada ordenador y funciona en cualquier punto de España.

![Figura 1. Arquitectura de GreenSat](memoria/fig1_arquitectura.png)

*Figura 1. Arquitectura de GreenSat*

Figura 1. Arquitectura de GreenSat

Las tecnologías elegidas son de uso libre o gratuito: Python para el servidor, React y MapLibre para la web y el mapa 3D, Google Earth Engine para las imágenes de satélite y Supabase para la base de datos compartida.

## 4. Metodología

El análisis sigue cuatro pasos:

1.  **Vigor actual.** Con las imágenes de Sentinel-2 se calcula el índice de vegetación NDVI de cada verano y se promedia varios años, para que un año malo no decida el resultado.

2.  **Características del terreno.** Para cada punto se obtienen su relieve (altitud, pendiente, orientación y dónde se acumula el agua) y su clima (temperatura y lluvia).

3.  **Potencial.** Una red neuronal por cultivo aprende, a partir de miles de parcelas, qué vigor alcanzan las **mejores** en cada tipo de terreno. No busca la media, sino lo que consiguen las parcelas que mejor funcionan en las mismas condiciones.

4.  **Brecha y zonas de mejora.** La brecha es la diferencia entre el potencial y el vigor actual, en porcentaje. Las zonas con una brecha parecida se agrupan para que el agricultor vea de un vistazo dónde actuar.

Si un cultivo tiene pocas parcelas en su provincia, el sistema busca parcelas del mismo cultivo cada vez más lejos hasta reunir suficientes. Si no las encuentra en toda España, lo avisa.

## 5. Desarrollo por iteraciones

GreenSat no se diseñó de una vez. Se construyó en muchas vueltas, y en cada una se repetía el mismo ciclo: construir una versión que funcionara, probarla los tres miembros del equipo con parcelas reales, apuntar lo que fallaba o confundía y cambiarlo en la siguiente versión.

Así evolucionó la aplicación:

1.  **Primera versión.** Comparaba una parcela con sus vecinas del mismo cultivo. Al probarla vimos que eso no decía cuánto podría dar la parcela, y añadimos la red neuronal.

2.  **Cálculo por provincias.** Calculábamos todo por adelantado. Funcionaba, pero para toda España habría ocupado muchísimo espacio y tiempo.

3.  **Selección en el Catastro.** El agricultor elige sus parcelas en el mapa. En las pruebas sobraba información en pantalla, así que decidimos no enseñar nada hasta pulsar *Calcular*.

4.  **Relieve 3D y satélite.** El resultado se pinta sobre el terreno con un satélite que recorre las parcelas. Lo fuimos afinando hasta que se viera nítido y fluido.

5.  **Portada y Agrofriends.** Una portada que explica el producto y la red social de agricultores, con un aspecto más profesional tras varias rondas de cambios de diseño.

6.  **Datos bajo demanda.** Rehicimos el motor para pedir los datos solo al usarse, lo que hizo la aplicación ligera y válida para toda España.

7.  **Lista para el equipo.** Instaladores de un doble clic para Windows y Mac, probados en ordenadores distintos del de quien los programó.

La lección principal fue que probar con casos reales cambia el diseño: muchas de las decisiones que más mejoraron la aplicación no estaban en el plan inicial, sino que salieron de estas pruebas.

## 6. Implementación y resultado

La aplicación final tiene cuatro partes:

- **Portada:** la cámara baja desde el espacio hasta una parcela real mientras se explica el producto.

- **Potencial:** el agricultor elige sus parcelas, pulsa *Calcular* y ve el vigor actual, el potencial y la brecha sobre el relieve 3D, con las zonas de mejora y el resumen por cultivo.

- **Vigor:** la evolución de una parcela durante la campaña comparada con sus vecinas.

- **Agrofriends:** perfiles, publicaciones y chat entre agricultores.

**Demostración y entrenamiento.** Para la demostración, las redes neuronales están entrenadas para la **provincia de Madrid**. Para extenderla al resto del país hay un ejecutable, Entrenar_Espana.bat, que entrena todas las provincias una detrás de otra sin tocar código, sigue donde se quedó si se interrumpe y sube las redes a la nube. Basta con que una persona lo ejecute una vez al año: el resto de usuarios recibe las redes nuevas automáticamente.

## 7. Pruebas y validación

- **Validación de las redes:** cada red se comprueba con parcelas que no vio al entrenar, para asegurar que el potencial estimado es el que alcanzan las mejores parcelas.

- **Pruebas automáticas:** se ejecutan solas cada vez que se cambia el código.

- **Pruebas en otros ordenadores:** la aplicación se instaló desde cero en equipos distintos, en Windows y en Mac, hasta que funcionó sin ayuda.

- **Pruebas de uso:** los tres miembros probamos cada versión con parcelas reales, y esas pruebas guiaron los cambios del apartado 5.

Queda pendiente contrastar las zonas de mejora en el campo con un técnico agrónomo.

## 8. Documentación, despliegue y mantenimiento

El código está en GitHub con un manual (README) que explica cómo instalar y usar la aplicación. Se instala descargándolo y haciendo doble clic en GreenSat.bat (Windows) o GreenSat.command (Mac); la primera vez prepara todo y abre la aplicación en el navegador. También hay una demostración pública en la web y vídeos que enseñan el recorrido completo.

El mantenimiento es sencillo: las parcelas y los cultivos se consultan siempre actualizados, y las redes se reentrenan una vez al año, cuando hay imágenes del nuevo verano.

## 9. Gestión del proyecto

La gestión la llevó Celeste Maldonado. Se trabajó de forma **iterativa**: cada pocos días había una versión nueva que el equipo revisaba junto, decidiendo qué se cambiaba y qué entraba en la siguiente. Las tareas se organizaron en un tablero con un responsable cada una, el código se compartía en GitHub y la regla común era que algo solo estaba terminado cuando funcionaba en el ordenador de otro miembro.

Los principales riesgos fueron la dependencia de servicios públicos que pueden fallar, el tiempo que cuesta entrenar España entera y que la aplicación solo funcionara en un ordenador. Se mitigaron con avisos claros en la aplicación, con la demostración centrada en Madrid más el ejecutable de entrenamiento, y con los instaladores de un doble clic.

El coste como trabajo profesional se estima en unos 10.000 €, casi todo horas de trabajo, ya que el software y los datos son gratuitos.

El cronograma muestra cómo se solaparon las iteraciones de la aplicación con el modelo de negocio y los vídeos:

![Figura 2. Cronograma de GreenSat](memoria/fig2_cronograma.png)

*Figura 2. Cronograma de GreenSat*

Figura 2. Cronograma de GreenSat

## 10. Modelo de negocio y comunicación

El modelo de negocio y los vídeos los hizo Yiran Zhang.

**Mercado.** En España más de 563.000 agricultores y ganaderos pidieron las ayudas de la PAC en 2026, sobre 22 millones de hectáreas ([MAPA](https://www.lamoncloa.gob.es/serviciosdeprensa/notasprensa/agricultura/Paginas/2026/280726-solicitud-unica-pac.aspx)). Todos declaran sus parcelas en el SIGPAC, que es la puerta de entrada de GreenSat. Las explotaciones son cada vez menos pero más grandes y profesionales, lo que favorece herramientas como esta.

**Propuesta de valor.** Los visores de satélite existentes enseñan cómo está una parcela; GreenSat dice además cuánto podría dar, comparándola con las mejores parcelas del mismo cultivo y terreno, sin que el agricultor tenga que dibujar sus campos.

**Modelo de ingresos.** Se propone un modelo *freemium*:

| Plan        | Para quién                           | Precio orientativo |
|-------------|--------------------------------------|--------------------|
| Gratis      | Probar la aplicación y *Agrofriends* | 0 €                |
| Agricultor  | Una explotación                      | 99 € al año        |
| Profesional | Asesores y cooperativas              | Según hectáreas    |

**Viabilidad.** El principal coste fijo es el uso comercial de Google Earth Engine, junto con el servidor y la difusión. Con un centenar de suscriptores, una parte mínima de los agricultores españoles, se cubrirían los costes del primer año.

**Comunicación.** Se prepararon dos vídeos: uno de demostración, que recorre la aplicación de principio a fin, y otro promocional, corto, pensado para redes sociales. \[Añadir los enlaces a los vídeos.\]

## 11. Reparto del trabajo

El trabajo se repartió a partes iguales, con unas 110 horas por persona. Las revisiones de cada iteración las hicimos entre los tres.

| Miembro                 | Responsabilidad                                                       |
|-------------------------|-----------------------------------------------------------------------|
| Carlos del Valle Fontán | Lógica de la aplicación, redes neuronales, servidor y memoria         |
| Celeste Maldonado       | Interfaz web (portada, mapa 3D, *Agrofriends*) y gestión del proyecto |
| Yiran Zhang             | Modelo de negocio, vídeos y presentación                              |

## 12. Conclusiones y líneas futuras

GreenSat cumple su objetivo: con solo señalar sus parcelas, un agricultor ve en segundos dónde su cultivo rinde por debajo de lo que permite su terreno, sin aportar planos ni sensores. Lo que aporta valor es el potencial: un vigor bajo puede ser normal en una loma seca, y la red separa lo que se debe al terreno de lo que no.

El proyecto demuestra que un SIG no tiene por qué quedarse en el escritorio de un técnico: con datos públicos y una buena interfaz, el análisis espacial puede llegar directamente al agricultor. También demuestra el valor de iterar: las mejores decisiones salieron de probar cada versión en equipo.

Como líneas futuras, queda entrenar todas las provincias con el ejecutable, traducir la brecha a euros, exportar mapas para la maquinaria agrícola, enviar alertas durante la campaña, hacer una versión móvil y validar los resultados en el campo con técnicos.

## Referencias

- Copernicus. Sentinel-2. https://dataspace.copernicus.eu

- Fondo Español de Garantía Agraria. SIGPAC. https://sigpac-hubcloud.es

- Dirección General del Catastro. Servicios INSPIRE. https://www.sedecatastro.gob.es

- Gorelick, N. et al. (2017). Google Earth Engine: planetary-scale geospatial analysis for everyone. *Remote Sensing of Environment*, 202, 18–27.

- Koenker, R. y Bassett, G. (1978). Regression quantiles. *Econometrica*, 46(1), 33–50.

- Ministerio de Agricultura, Pesca y Alimentación (2026). [Solicitud única de la PAC 2026](https://www.lamoncloa.gob.es/serviciosdeprensa/notasprensa/agricultura/Paginas/2026/280726-solicitud-unica-pac.aspx).

- Repositorio de GreenSat: https://github.com/ratadecloaca/greensat
