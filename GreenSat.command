#!/bin/bash
# GreenSat en Mac: doble clic y se abre la página de inicio en el navegador.
# Si ya estaba en marcha, solo abre el navegador. No cierres esta ventana: al cerrarla se para.
# (Equivale a GreenSat.bat de Windows.)

cd "$(dirname "$0")" || exit 1
printf '\033]0;GreenSat\007'

fallo() {
  echo
  echo "Algo ha fallado. Revisa los mensajes de arriba."
  read -r -n 1 -p "Pulsa una tecla para cerrar..."
  exit 1
}

if curl -s -m 3 -o /dev/null http://localhost:8000/api/rapido/estado; then
  echo "GreenSat ya estaba en marcha. Abriendo el navegador..."
  open http://localhost:8000/
  sleep 2
  exit 0
fi

# Python 3.11 o 3.12
PY=""
for p in python3.12 python3.11 python3; do
  if command -v "$p" >/dev/null 2>&1 && "$p" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)' 2>/dev/null; then
    PY="$p"; break
  fi
done
if [ -z "$PY" ]; then
  echo "Falta Python 3.11 o 3.12. Instálalo desde https://www.python.org/downloads/macos/ y vuelve a abrir GreenSat."
  fallo
fi
if ! command -v npm >/dev/null 2>&1; then
  echo "Falta Node.js. Instala la versión LTS desde https://nodejs.org y vuelve a abrir GreenSat."
  fallo
fi

if [ ! -d backend/.venv ]; then
  echo "Primera vez: instalando el servidor..."
  "$PY" -m venv backend/.venv || fallo
  backend/.venv/bin/python -m pip install --upgrade pip >/dev/null
  backend/.venv/bin/python -m pip install -r backend/requirements.txt || { rm -rf backend/.venv; fallo; }
fi

if [ ! -f backend/.env ]; then
  echo
  echo "Primera vez: falta tu proyecto de Google Earth Engine."
  echo "  - Si te han pasado el .env del equipo, ciérrame, ponlo en la carpeta backend y vuelve a abrirme."
  echo "  - Si no, crea un proyecto gratis en https://code.earthengine.google.com/register (uso académico)"
  echo
  read -r -p "ID del proyecto de Earth Engine: " GEE_ID
  sed "s/^GREENSAT_GEE_PROJECT=.*/GREENSAT_GEE_PROJECT=${GEE_ID}/" backend/.env.example > backend/.env || fallo
fi

if [ ! -f "$HOME/.config/earthengine/credentials" ]; then
  echo
  echo "Primera vez: se abre el navegador para iniciar sesión en Google con tu cuenta (solo esta vez)..."
  backend/.venv/bin/earthengine authenticate || fallo
fi

if [ ! -f frontend/public/demo/portada.json ]; then
  echo "Generando los datos de la portada..."
  (cd backend && .venv/bin/python -m greensat.demo ../frontend/public/demo) || fallo
  rm -rf frontend/dist
fi

if [ ! -f frontend/dist/index.html ]; then
  echo "Primera vez: preparando la web..."
  (cd frontend && npm install && VITE_API_URL=mismo npm run build) || fallo
fi

# Abre el navegador en cuanto el servidor responde (en segundo plano)
(
  for _ in $(seq 1 90); do
    if curl -s -m 2 -o /dev/null http://localhost:8000/api/rapido/estado; then open http://localhost:8000/; break; fi
    sleep 1
  done
) &

echo
echo "  GreenSat en marcha:  http://localhost:8000"
echo "  No cierres esta ventana (al cerrarla se para la aplicación)."
echo
cd backend && .venv/bin/python -m uvicorn greensat.api:app --port 8000
echo
echo "GreenSat se ha parado. Revisa los mensajes de arriba."
read -r -n 1 -p "Pulsa una tecla para cerrar..."
