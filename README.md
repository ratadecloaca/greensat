# GreenSat

**El vigor de tu parcela, visto desde el satélite.**

GreenSat es una aplicación web para agricultores. Con imágenes Sentinel-2 muestra cómo de verde está una parcela (índice NDVI). Una red neuronal entrenada con parcelas del mismo cultivo calcula cuánto podría llegar a dar (**potencial**) y cuánto le falta (**brecha**), píxel a píxel y sobre el relieve en 3D. Incluye además *Agrofriends*, una red social para encontrar agricultores cercanos.

Proyecto final · Gestión de Proyectos y Activos Tecnológicos · 4.º curso · Universidad Politécnica de Madrid · Diciembre de 2026.
Equipo: Celeste Maldonado, Yiran Zhang y Carlos del Valle Fontán.

- 🎬 **Vídeo del proyecto (anuncio, 1:49):** https://drive.google.com/file/d/1nJ8u7L6u_zT2k1RqeazedIn9mZOCoAQU/view?usp=drive_link
- 🌐 **Demo pública** (modo demostración, datos simulados): https://ratadecloaca.github.io/greensat/
- 📄 **Memoria:** [Word](docs/Memoria_GreenSat.docx) · [PDF](docs/Memoria_GreenSat.pdf) · versión técnica ampliada en [docs/memoria.md](docs/memoria.md)
- Repositorio: https://github.com/ratadecloaca/greensat (rama `main`)

---

## Índice

1. [El proyecto en breve](#el-proyecto-en-breve) · [Qué hace](#qué-hace)
2. [Instalación rápida (Windows)](#instalación-rápida-windows) · [Mac](#instalación-rápida-mac)
   - [Para el equipo: usar el proyecto de Earth Engine compartido](#para-el-equipo-usar-el-proyecto-de-earth-engine-compartido)
3. [Cómo se usa](#cómo-se-usa)
4. [Cómo funciona por dentro](#cómo-funciona-por-dentro)
5. [Provincias entrenadas y entrenamiento anual](#provincias-entrenadas-y-entrenamiento-anual)
6. [Instalación manual (Windows, macOS, Linux)](#instalación-manual-windows-macos-linux)
   - [Despliegue completo paso a paso](#despliegue-completo-paso-a-paso)
7. [Configuración (`backend/.env`)](#configuración-backendenv)
8. [Estructura del repositorio](#estructura-del-repositorio)
9. [Tests](#tests)
10. [Problemas frecuentes](#problemas-frecuentes)
11. [Fuentes de datos y licencias](#fuentes-de-datos-y-licencias)
12. [Equipo](#equipo)

---

## El proyecto en breve

**Problema.** Una parcela no es homogénea: la pendiente, la orientación o el agua acumulada hacen que unas zonas rindan menos que otras. Los datos para verlo son públicos (Catastro, SIGPAC, Copernicus, relieve y clima), pero combinarlos exige un técnico SIG, y la agricultura de precisión se queda en las grandes explotaciones (en torno al 18 % en la UE).

**Solución.** El agricultor señala sus parcelas, pulsa **Calcular** y ve en segundos, cada 10 m:

| | Qué es |
|---|---|
| **Vigor actual** | NDVI medio de los veranos desde 2019 (Sentinel-2) |
| **Potencial** | NDVI que alcanzan las mejores parcelas (percentil 90) del mismo cultivo en un terreno y clima parecidos, según una red neuronal por provincia y cultivo |
| **Brecha** | `100 · (potencial − actual) / potencial`: lo que le falta para llegar, en % |

**ODS.** 2 (hambre cero), 6 (agua), 12 (producción responsable) y 13 (clima). **Zona piloto:** Comunidad de Madrid, con demostración en la vega de Aranjuez; también entrenadas Álava, Albacete y Alicante.

**Modelo de negocio.** Gratis para el agricultor; se financia con la **venta del activo completo** (código, metodología, redes entrenadas y marca) en un pago único a una administración, cooperativa o empresa del sector. Precio de partida: coste de reposición, unos 10.200 €.

**Metodología.** Cuatro fases (ideación, planificación en MS Project, Business Model Canvas y desarrollo *spec-driven*: especificar → diseñar → dirigir a la IA → revisar). El código lo escribió Claude Code bajo la dirección y revisión del equipo.

**Resultados.**

| Indicador | Resultado |
|---|---|
| Cobertura de las redes (objetivo 0,90) | 0,90 de media en Madrid |
| Redes entrenadas | 210 (Madrid 38, Álava 36, Albacete 80, Alicante 56) |
| Tiempo de análisis | 10–20 s una parcela nueva; inmediato si ya se consultó |
| Pruebas | 34/34 del backend y 18/18 de privacidad de Agrofriends |
| Instalación | Un doble clic en Windows y Mac |

---

## Qué hace

La aplicación tiene tres partes:

| Parte | Qué ves |
|---|---|
| **Portada** | La cámara baja desde el espacio hasta una parcela real siguiendo el scroll. Explica el producto y recorre zonas de España de ejemplo. |
| **Potencial** (vista principal) | Añades tus parcelas del Catastro y pulsas **Calcular**. Un satélite barre las parcelas sobre el relieve 3D y salen el **NDVI actual**, el **potencial** y la **brecha** por píxel. También ves las **zonas de mejora** y el resultado **por cultivo**. |
| **Vigor** | Un recinto SIGPAC comparado con las parcelas vecinas del mismo cultivo declarado. Incluye la evolución de la campaña, avisos agronómicos, lluvia y humedad (NDMI). |
| **Agrofriends** | Perfiles, seguimientos, publicaciones y chat entre agricultores (Supabase). |

Al elegir parcelas en el mapa, cada parcela del Catastro aparece marcada según sea:
- **declarada**: tiene recintos SIGPAC con cultivo declarado;
- **sin declarar**: es rústica pero no tiene cultivo en SIGPAC;
- **suelo urbano**.

---

## Instalación rápida (Windows)

Necesitas:

1. **[Python 3.11 o 3.12](https://www.python.org/downloads/)**: al instalar, marca *Add python.exe to PATH*.
2. **[Node.js 20 o superior](https://nodejs.org)** (versión LTS).
3. **[Git](https://git-scm.com)**.
4. Una **cuenta de Google con un proyecto de Earth Engine**. Es gratis para uso académico: regístrate en https://code.earthengine.google.com/register y apunta el **ID del proyecto** (por ejemplo `mi-proyecto-123`).

Después:

```bat
git clone https://github.com/ratadecloaca/greensat.git
cd greensat
GreenSat.bat
```

(o doble clic en **`GreenSat.bat`** desde el Explorador)

**La primera vez** (5–10 minutos) el script hace esto solo:
1. Crea el entorno de Python (`backend\.venv`) e instala las dependencias.
2. Te pide el **ID de tu proyecto de Earth Engine** y lo guarda en `backend\.env`.
3. Abre el navegador para que inicies sesión en Google (`earthengine authenticate`).
4. Genera los datos de la portada y compila la web (`npm install` y `npm run build`).
5. Arranca el servidor y abre **http://localhost:8000** en el navegador.

**Las siguientes veces**, `GreenSat.bat` arranca en segundos y abre la portada. Si ya estaba en marcha, solo abre el navegador.

> No cierres la ventana negra de `GreenSat.bat` mientras uses la aplicación: al cerrarla se para el servidor.

No hace falta entrenar nada ni descargar datos: las redes neuronales ya entrenadas se bajan solas de Supabase (ver [cómo funciona](#cómo-funciona-por-dentro)).

---

## Instalación rápida (Mac)

En Mac se usa **`GreenSat.command`**, que hace lo mismo que `GreenSat.bat`.

Necesitas:
1. **[Python 3.12 para macOS](https://www.python.org/downloads/macos/)** (instalador *macOS 64-bit universal2*). Al acabar, abre la carpeta *Aplicaciones → Python 3.12* y haz doble clic en **`Install Certificates.command`**: sin este paso falla la conexión con Google.
2. **[Node.js LTS](https://nodejs.org)** (instalador `.pkg`).
3. **Git**: abre la app *Terminal*, escribe `xcode-select --install` y acepta. Si ya lo tienes, te lo dirá.
4. Acceso al proyecto de Earth Engine del equipo ([ver abajo](#para-el-equipo-usar-el-proyecto-de-earth-engine-compartido)) o uno propio.

Después, en *Terminal*:

```bash
cd ~/Desktop
git clone https://github.com/ratadecloaca/greensat.git
```

1. Si te han pasado el `.env` del equipo, guárdalo en `greensat/backend/` con el nombre `.env`. Los archivos que empiezan por punto no se ven en el Finder; pulsa `Cmd + Mayús + .` para verlos.
2. Haz doble clic en **`greensat/GreenSat.command`**. La primera vez instala todo (5–10 min), abre el navegador para iniciar sesión en Google y luego abre la aplicación en http://localhost:8000.

**Si el Mac no deja abrirlo:**
- *«No se puede abrir porque es de un desarrollador no identificado»*: haz clic derecho en `GreenSat.command`, elige **Abrir** y luego **Abrir** otra vez. Solo hay que hacerlo la primera vez.
- *«No tienes permisos»* (pasa si lo descargaste como ZIP en vez de con `git clone`): en Terminal, ejecuta `chmod +x ~/Desktop/greensat/GreenSat.command`.

Los scripts de entrenamiento (`Precalcular.bat`, `Entrenar_Espana.bat`) son solo para Windows. En Mac no hacen falta para usar la aplicación.

### Para el equipo: usar el proyecto de Earth Engine compartido

Earth Engine no funciona con una contraseña: cada persona inicia sesión con **su propia cuenta de Google**, y esa cuenta necesita permiso en un proyecto registrado para Earth Engine. Para no crear uno cada uno, el equipo usa el **mismo proyecto**.

**Una vez, el dueño del proyecto** da acceso a cada compañero:
1. Entra en https://console.cloud.google.com/iam-admin/iam y elige el proyecto de Earth Engine de GreenSat (selector de arriba).
2. Pulsa **Conceder acceso**.
3. En *Principales nuevos* escribe el correo de Google del compañero.
4. Añade estos dos roles:
   - **Earth Engine Resource Viewer**;
   - **Service Usage Consumer** (o *Consumidor de Service Usage*).
5. Pulsa **Guardar**.
6. Pásale el archivo **`.env` del equipo** por un canal privado (WhatsApp, correo…), **nunca por GitHub**. Solo lleva el ID del proyecto, sin claves secretas.

**Cada compañero:**
1. Instala Python, Node.js y Git ([arriba](#instalación-rápida-windows)).
2. Clona el repositorio: `git clone https://github.com/ratadecloaca/greensat.git`.
3. Guarda el `.env` que te han pasado en la carpeta **`greensat\backend\`** (en Mac, `greensat/backend/`). Debe llamarse exactamente `.env`, sin `.txt` al final; activa *Ver → Extensiones de nombre de archivo* en el Explorador para comprobarlo.
4. Doble clic en **`GreenSat.bat`** (en Mac, **`GreenSat.command`**). La primera vez:
   - instala todo;
   - abre el navegador para que **inicies sesión con el correo que te dieron de alta**: acepta los permisos y vuelve a la ventana negra;
   - abre la aplicación en http://localhost:8000.

Si aparece un error de permisos de Earth Engine (*Caller does not have required permission* o *not registered*), lo normal es una de estas dos cosas:
- **Correo equivocado:** iniciaste sesión con otro correo. Borra la carpeta `%USERPROFILE%\.config\earthengine` (en Mac, `~/.config/earthengine`) y vuelve a abrir `GreenSat.bat` o `GreenSat.command`.
- **Permiso recién dado:** espera unos minutos a que se aplique.

---

## Cómo se usa

1. Desde la portada, entra en la aplicación.
2. **Acerca el mapa** a tus parcelas (a partir de cierto zoom aparecen las del Catastro). También puedes buscar por **referencia catastral** en el panel *Mis parcelas*.
3. **Haz clic en las parcelas** para añadirlas; puedes elegir varias. Vuelve a hacer clic para quitarlas.
4. Pulsa **Calcular**. La primera vez en una zona tarda unos segundos (se piden los píxeles del satélite); después responde al instante.
5. En el panel de resultados:
   - las tarjetas **Actual / Potencial / Brecha** cambian lo que pintan las columnas 3D;
   - **Zonas de mejora** agrupa las áreas con más brecha;
   - **Por cultivo** da el resumen de cada cultivo;
   - al elegir una parcela de la lista se filtra solo esa; **Ver todas juntas** vuelve al total.

Si un cultivo no tiene datos suficientes en ningún sitio de España, la aplicación lo indica en el panel. Lo mismo si no hay conexión con Earth Engine.

---

## Cómo funciona por dentro

```
Navegador (React + MapLibre)                       http://localhost:8000
        │
        ▼
FastAPI  backend/greensat/api.py  ── sirve también la web compilada (frontend/dist)
   ├── /api/...            Vigor: sigpac.py · gee.py · weather.py · analysis.py
   └── /api/rapido/...     Potencial: backend/greensat/motor/
           ├── catastro.py   parcelas del Catastro (WFS INSPIRE)
           ├── recintos.py   recintos SIGPAC con cultivo declarado (OGC API del FEGA)
           ├── teselas.py    píxeles Sentinel-2 + relieve + clima (Earth Engine)
           ├── consulta.py   potencial y brecha por píxel, zonas de mejora
           ├── radio.py      red al momento para cultivos raros (radio ampliado)
           ├── nube.py       redes y muestras en Supabase
           └── base.py       caché local SQLite (backend/datos_motor/)
```

### Todo bajo demanda

No se descargan provincias enteras. Cada dato se pide **la primera vez que hace falta** y se guarda en la caché local `backend/datos_motor/`. Esa caché ocupa unos MB y se puede borrar cuando quieras; se vuelve a llenar sola.

| Dato | Cuándo se pide | De dónde |
|---|---|---|
| Parcelas del Catastro | Al acercar el mapa | WFS INSPIRE del Catastro |
| Recintos SIGPAC | Al acercar el mapa (celdas de ~1 km) | OGC API del FEGA |
| Píxeles del satélite | Al pulsar *Calcular* (teselas de 1 km) | Google Earth Engine (con tu proyecto) |
| Redes neuronales | Al calcular un cultivo de una provincia | Supabase (lectura pública) |

### La red neuronal

Es la misma arquitectura que la herramienta `RedNeuronal.pyt` del proyecto de ArcGIS:
- 7 entradas → 8 neuronas *tanh* → 1 salida;
- pérdida *pinball* con τ = 0,90 (aprende el NDVI que alcanzan las mejores parcelas en esas condiciones).

**Entradas por píxel:** altitud, pendiente, orientación (coseno y seno), índice topográfico de humedad (TWI), temperatura media y lluvia anual.

**Salida:** el **NDVI potencial**. La **brecha** es la diferencia entre el potencial y el NDVI medio de los veranos desde 2019.

Hay una red **por provincia y cultivo**. Para elegir la red de un cultivo se prueba en este orden:
1. La de su provincia (local o bajada de Supabase).
2. Una entrenada al momento con muestras del mismo cultivo de otras provincias, ampliando el radio: 50, 100, 200, 400 km y toda España.
3. La de la provincia más cercana que tenga ese cultivo.
4. Si no hay nada en ninguna parte, la aplicación lo indica.

Detalle de la metodología y diferencias con el flujo de ArcGIS: [docs/motor.md](docs/motor.md).

---

## Provincias entrenadas y entrenamiento anual

Redes ya entrenadas y subidas a Supabase (campaña 2026):

| Provincia | Redes (cultivos) |
|---|---|
| 01 Álava | 36 |
| 02 Albacete | 80 |
| 03 Alicante | 56 |
| 28 Madrid | 38 |

En el resto de España la aplicación funciona igual, pero usa la red de la provincia más cercana con ese cultivo. Para la demostración conviene usar parcelas de estas cuatro provincias.

**El equipo no tiene que entrenar.** El entrenamiento lo hace una sola persona, una vez al año (después del 15 de septiembre, cuando ya hay imágenes del verano):

```bat
Precalcular.bat 45 13          :: entrenar provincias concretas (Toledo y Ciudad Real)
Precalcular.bat --estado       :: qué provincias están entrenadas
Entrenar_Espana.bat            :: todas las provincias; se puede cerrar y sigue donde lo dejó
```

Por cada provincia:
1. Baja los recintos SIGPAC a una base temporal.
2. Pide a Earth Engine una muestra de píxeles de hasta 250 recintos por cultivo.
3. Entrena una red por cultivo.
4. Sube las redes y las muestras a Supabase. Para subir hace falta la **clave secreta** de Supabase en `backend\.env` (ver abajo).

> **Estado:** el entrenamiento con muestras funciona con lotes pequeños de recintos, pero todavía no se ha completado ninguna provincia entera con este método. Las cuatro provincias de la tabla se entrenaron con el método anterior (descarga completa de la provincia).

Para entrenar con PyTorch, como el script original, instala además las dependencias de entrenamiento:

```bat
backend\.venv\Scripts\pip install -r backend\requirements-entrenamiento.txt --index-url https://download.pytorch.org/whl/cpu
```

Sin PyTorch se entrena la misma red con NumPy.

---

## Instalación manual (Windows, macOS, Linux)

```bash
git clone https://github.com/ratadecloaca/greensat.git
cd greensat

# 1. Backend
cd backend
python -m venv .venv
source .venv/bin/activate            # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env                 # Windows: copy .env.example .env  → pon tu GREENSAT_GEE_PROJECT
earthengine authenticate             # una vez

# 2. Web
cd ../frontend
npm install
npm run demo                         # datos de la portada (frontend/public/demo)
VITE_API_URL=mismo npm run build     # Windows (cmd): set VITE_API_URL=mismo && npm run build

# 3. Arrancar (sirve la API y la web en http://localhost:8000)
cd ../backend
uvicorn greensat.api:app --port 8000
```

**Desarrollo de la web con recarga automática:**
1. Con el backend arrancado, crea `frontend/.env.local` con `VITE_API_URL=http://localhost:8000`.
2. Ejecuta `npm run dev`.
3. Abre http://localhost:5173.

**Sin `VITE_API_URL`**, la web funciona en **modo demostración**: geometría real de un recinto de Aranjuez y valores simulados, siempre señalados en pantalla. Así se publica en GitHub Pages.

---

## Despliegue completo paso a paso

GreenSat tiene cuatro piezas. Para usar la aplicación solo hace falta la primera; las demás ya están montadas para el equipo y solo hay que repetirlas si se despliega desde cero (por ejemplo, el comprador del activo).

| Pieza | Dónde vive | Quién la necesita |
|---|---|---|
| 1. Aplicación completa (servidor + web) | Ordenador del usuario, `localhost:8000` | Todos |
| 2. Demo pública | GitHub Pages | Se publica sola en cada *push* |
| 3. Base de datos de Agrofriends | Supabase (proyecto `znvwcetukopgmccoinok`) | Solo al montarla desde cero |
| 4. Redes neuronales | Supabase (proyecto `greensat-motor`) | Solo quien entrena, una vez al año |

### 1. Aplicación completa en un ordenador

Lo más sencillo es `GreenSat.bat` / `GreenSat.command` ([instalación rápida](#instalación-rápida-windows)). A mano, sigue [Instalación manual](#instalación-manual-windows-macos-linux). En ambos casos el servidor FastAPI sirve también la web compilada en http://localhost:8000.

> Tras cambiar el código de la web hay que recompilar: borra `frontend/dist` y vuelve a abrir `GreenSat.bat`, o ejecuta `VITE_API_URL=mismo npm run build` en `frontend/`.

### 2. Demo pública en GitHub Pages

1. En GitHub: **Settings → Pages → Source: GitHub Actions** (una sola vez).
2. Cada *push* a `main` que toque `frontend/` o `backend/greensat/` lanza `.github/workflows/pages.yml`, que genera los datos de demostración (`npm run demo`), compila la web **sin** `VITE_API_URL` (modo demostración) y la publica en https://ratadecloaca.github.io/greensat/.
3. Para lanzarlo a mano: pestaña **Actions → Web en GitHub Pages → Run workflow**.

La demo no tiene servidor: usa geometrías reales y valores simulados, siempre señalados en pantalla. Agrofriends sí funciona, porque habla directamente con Supabase.

### 3. Base de datos de Agrofriends (Supabase)

1. Crea un proyecto en https://supabase.com (plan gratuito).
2. **SQL Editor**: ejecuta `supabase/schema.sql` (tablas y reglas de seguridad) y después `supabase/ejemplos.sql` (agricultores de ejemplo).
3. **Authentication → URL Configuration**: *Site URL* `https://ratadecloaca.github.io/greensat/` y, en *Redirect URLs*, `https://ratadecloaca.github.io/greensat/**` y `http://localhost:5173/**`.
4. Para la presentación, en **Authentication → Sign In / Providers → Email** desactiva *Confirm email*: así las cuentas (también las creadas con nombre de usuario) funcionan al momento.
5. Si usas un proyecto nuevo, cambia `URL_SUPABASE` y `CLAVE_PUBLICA` en `frontend/src/lib/supabase.ts`. La clave pública (*anon*) puede ir en el código: la seguridad la dan las reglas RLS.

Detalles en [supabase/README.md](supabase/README.md).

### 4. Redes neuronales (entrenamiento anual)

1. En el proyecto de Supabase del motor, ejecuta `supabase/motor.sql`.
2. Pon su clave **secreta** en `backend/.env` como `GREENSAT_SUPABASE_MOTOR_CLAVE` (nunca en GitHub).
3. Después del 15 de septiembre, cuando ya hay imágenes del verano, ejecuta `Precalcular.bat <provincias>` o `Entrenar_Espana.bat` ([ver arriba](#provincias-entrenadas-y-entrenamiento-anual)). Las redes se suben solas y los usuarios las descargan al calcular.

### Uso comercial

El proyecto usa licencias académicas o no comerciales en Earth Engine, MERIT Hydro, EOX cloudless y Open-Meteo. Para explotarlo comercialmente hay que contratar el plan de pago de Earth Engine (o una cuenta de servicio con `GREENSAT_GEE_SERVICE_ACCOUNT_KEY`) y sustituir o licenciar esas fuentes.

---

## Configuración (`backend/.env`)

Copia `backend/.env.example` a `backend/.env` (`GreenSat.bat` lo hace solo). **`.env` nunca se sube al repositorio.**

| Variable | Obligatoria | Para qué |
|---|---|---|
| `GREENSAT_GEE_PROJECT` | Sí | ID de tu proyecto de Google Earth Engine |
| `GREENSAT_GEE_SERVICE_ACCOUNT_KEY` | No | Ruta a la clave JSON de una cuenta de servicio, **fuera** del repositorio. Vacío = usa `earthengine authenticate` |
| `GREENSAT_CORS_ORIGINS` | No | Orígenes permitidos para la web en desarrollo (por defecto `http://localhost:5173`) |
| `GREENSAT_SUPABASE_MOTOR_CLAVE` | Solo para entrenar | Clave **secreta** de Supabase para subir redes. La lectura ya funciona con la clave pública incluida en el código |
| `GREENSAT_MOTOR_DIR` | No | Carpeta de la caché del motor (por defecto `backend/datos_motor`) |

> **Nunca subas claves al repositorio** (`.env`, JSON de cuentas de servicio, la clave secreta de Supabase). `.gitignore` ya los excluye.

---

## Estructura del repositorio

```
GreenSat.bat              arranca la aplicación en Windows (instala todo la primera vez)
GreenSat.command          lo mismo en Mac
Precalcular.bat           entrena provincias concretas (una persona, una vez al año)
Entrenar_Espana.bat       entrena todas las provincias (se reanuda solo)

backend/                  API en Python (FastAPI)
  greensat/
    api.py                endpoints REST y servidor de la web compilada
    config.py             configuración (lee backend/.env)
    sigpac.py             cliente de la OGC API del FEGA
    gee.py                índices Sentinel-2 en Earth Engine (vista Vigor)
    metrics.py            cálculos puros: percentiles, % del máximo, tendencia
    recommendations.py    avisos y recomendaciones agronómicas
    weather.py            lluvia y temperatura (Open-Meteo)
    analysis.py           análisis completo de la vista Vigor
    demo.py               datos de demostración (portada y modo demo)
    motor/                vista Potencial: red neuronal bajo demanda (ver arriba)
      muestras.py         entrenamiento con muestras de Earth Engine
      precalcular.py      entrenamiento por provincias (lo usan los .bat)
      red.py              la red (PyTorch o NumPy)
      zonas.py            zonas de mejora (reclasificar, filtro mayoritario, polígonos)
  tests/                  pytest (sin conexión: SIGPAC, Earth Engine y Supabase simulados)
  probar_gee.py           prueba paso a paso de Earth Engine con una parcela real
  requirements.txt        dependencias
  requirements-entrenamiento.txt   PyTorch (opcional, para entrenar)

frontend/                 web (React + TypeScript + Vite + MapLibre + deck.gl)
  src/App.tsx             vistas y flujo principal
  src/components/         Portada, MapView, MisParcelas, PanelResultado, Agrofriends…
  src/lib/                llamadas a la API, capas del mapa, tipos

supabase/                 base de datos de Agrofriends y tablas del motor (SQL)
docs/                     memoria del proyecto, requisitos, arquitectura, metodología, motor y licencias
.github/workflows/        tests del backend y publicación de la demo en GitHub Pages
```

Más documentación:
- [docs/Memoria_GreenSat.docx](docs/Memoria_GreenSat.docx) ([PDF](docs/Memoria_GreenSat.pdf)): memoria del proyecto final.
- [docs/memoria.md](docs/memoria.md): memoria técnica ampliada ([Word](docs/memoria/Memoria_GreenSat.docx)).
- [docs/arquitectura.md](docs/arquitectura.md): arquitectura y decisiones de diseño.
- [docs/metodologia.md](docs/metodologia.md): metodología de la vista Vigor.
- [docs/motor.md](docs/motor.md): red neuronal, entrenamiento y diferencias con ArcGIS.
- [docs/requisitos.md](docs/requisitos.md): requisitos.
- [docs/fuentes-y-licencias.md](docs/fuentes-y-licencias.md): fuentes y licencias.
- [supabase/README.md](supabase/README.md): instalación de la base de datos de Agrofriends.

---

## Tests

```bash
cd backend
.venv\Scripts\python -m pytest -q      # macOS/Linux: .venv/bin/python -m pytest -q
```

No necesitan internet ni Earth Engine: los servicios externos están simulados. También se ejecutan solos en GitHub Actions en cada *push*.

---

## Problemas frecuentes

| Problema | Solución |
|---|---|
| `python` no se reconoce | Reinstala Python marcando *Add python.exe to PATH* y abre una consola nueva |
| `npm` no se reconoce | Instala Node.js LTS y abre una consola nueva |
| Error de Earth Engine (*not registered*, *project not found*, *permission*) | Mira [el proyecto compartido](#para-el-equipo-usar-el-proyecto-de-earth-engine-compartido). Comprueba `GREENSAT_GEE_PROJECT` en `backend\.env` y que el proyecto esté registrado para Earth Engine. Repite `backend\.venv\Scripts\earthengine authenticate` |
| La portada sale en blanco | Borra `frontend\dist` y `frontend\public\demo` y vuelve a abrir `GreenSat.bat` (los regenera) |
| *Puerto 8000 en uso* | Ya hay un GreenSat abierto: usa esa ventana o ciérrala antes |
| *No se pudo conectar con el satélite* | Sin internet o Earth Engine no responde: revisa la conexión y vuelve a calcular |
| He cambiado el código de la web y no se ve | Borra `frontend\dist` y vuelve a abrir `GreenSat.bat` (recompila) |
| Quiero empezar de cero | Borra `backend\datos_motor` (la caché); se vuelve a llenar sola |

---

## Fuentes de datos y licencias

| Dato | Fuente | Licencia |
|---|---|---|
| Recintos y cultivo declarado | FEGA – SIGPAC (OGC API) | CC BY 4.0 · "© FEGA O.A." |
| Parcelas catastrales | Dirección General del Catastro (WFS INSPIRE) | Licencia de uso del Catastro (cita de la fuente) |
| Imágenes | Copernicus Sentinel-2 L2A vía Google Earth Engine | Datos Copernicus libres |
| Máscara de nubes | Google Cloud Score+ | Catálogo de Earth Engine |
| Relieve | Copernicus DEM GLO-30 · MERIT Hydro (área drenada, TWI) | Copernicus libre · CC BY-NC 4.0 |
| Clima medio | WorldClim 1 | Uso académico |
| Relieve 3D del mapa | Terrain Tiles (AWS Open Data) | Varias fuentes abiertas |
| Ortofoto de fondo | PNOA – IGN | CC BY 4.0 · "PNOA cedido por © IGN" |
| Mosaico de vistas lejanas | Sentinel-2 cloudless 2020 – EOX | CC BY-NC-SA 4.0 |
| Meteorología | Open-Meteo | Uso no comercial |

Más detalle en [docs/fuentes-y-licencias.md](docs/fuentes-y-licencias.md).

---

## Equipo

| Persona | Parte |
|---|---|
| Carlos del Valle Fontán | Lógica de la aplicación, redes neuronales, motor de cálculo, servidor y bases de datos |
| Celeste Maldonado | Interfaz web (portada, mapa 3D, resultados, Agrofriends) y gestión del proyecto |
| Yiran Zhang | Modelo de negocio, vídeo del proyecto y presentación |

El código se desarrolló con Claude Code (Anthropic) siguiendo una metodología *spec-driven*: el equipo especificó, dirigió y revisó cada versión. Ver la declaración de uso de IA en la memoria.
