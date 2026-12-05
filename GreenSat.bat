@echo off
rem GreenSat en este ordenador: doble clic y se abre la pagina de inicio en el navegador.
rem Si ya estaba en marcha, solo abre el navegador. No cierres esta ventana: al cerrarla se para.
chcp 65001 >nul
title GreenSat
cd /d "%~dp0"

powershell -NoProfile -Command "try { Invoke-WebRequest http://localhost:8000/api/rapido/estado -UseBasicParsing -TimeoutSec 3 | Out-Null; exit 0 } catch { exit 1 }"
if %errorlevel%==0 (
  echo GreenSat ya estaba en marcha. Abriendo el navegador...
  start "" http://localhost:8000/
  timeout /t 3 >nul
  exit /b 0
)

if not exist backend\.venv (
  echo Primera vez: instalando el servidor...
  python -m venv backend\.venv || goto :error
  backend\.venv\Scripts\python -m pip install -r backend\requirements.txt || goto :error
)
if not exist frontend\public\demo\portada.json (
  echo Generando los datos de la portada...
  pushd backend
  .venv\Scripts\python -m greensat.demo ..\frontend\public\demo || goto :error
  popd
  if exist frontend\dist rmdir /s /q frontend\dist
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
rem Abre el navegador en cuanto el servidor responde (en segundo plano)
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for ($i = 0; $i -lt 90; $i++) { try { Invoke-WebRequest http://localhost:8000/api/rapido/estado -UseBasicParsing -TimeoutSec 2 | Out-Null; Start-Process 'http://localhost:8000/'; break } catch { Start-Sleep 1 } }"
echo.
echo   GreenSat en marcha:  http://localhost:8000
echo   No cierres esta ventana (al cerrarla se para la aplicacion).
echo.
.venv\Scripts\python -m uvicorn greensat.api:app --port 8000
echo.
echo GreenSat se ha parado. Revisa los mensajes de arriba.
pause
exit /b 1

:error
echo.
echo Algo ha fallado. Revisa los mensajes de arriba.
pause
exit /b 1
