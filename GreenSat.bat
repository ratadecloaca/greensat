@echo off
rem GreenSat como aplicacion de escritorio: un solo servidor en este ordenador que sirve
rem la web y el motor de calculo. Doble clic y se abre en el navegador.
chcp 65001 >nul
cd /d "%~dp0"
if not exist backend\.venv (
  echo Primera vez: instalando el servidor...
  python -m venv backend\.venv || goto :error
  backend\.venv\Scripts\python -m pip install -r backend\requirements.txt || goto :error
)
if not exist frontend\dist\index.html (
  echo Primera vez: preparando la web...
  pushd frontend
  call npm install || goto :error
  set VITE_API_URL=mismo
  call npm run build || goto :error
  popd
)
cd backend
start "" http://localhost:8000/#mapa
echo GreenSat en marcha en http://localhost:8000  (cierra esta ventana para pararlo)
.venv\Scripts\python -m uvicorn greensat.api:app --port 8000
goto :eof
:error
echo Algo ha fallado. Revisa los mensajes de arriba.
pause
