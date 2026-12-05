@echo off
rem Importa un zip de datos de GreenSat (provincias ya preparadas y entrenadas).
rem Uso: arrastra el zip encima de este archivo, o deja el zip en la carpeta del proyecto y haz doble clic.
chcp 65001 >nul
cd /d "%~dp0"
set "ZIP=%~1"
if "%ZIP%"=="" for %%f in (greensat-datos-*.zip) do set "ZIP=%%~ff"
if "%ZIP%"=="" (
  echo No encuentro ningun greensat-datos-*.zip. Arrastra el zip encima de este archivo.
  pause
  exit /b 1
)
if not exist backend\.venv (
  echo Primero abre GreenSat.bat una vez para instalar el servidor.
  pause
  exit /b 1
)
cd backend
set PYTHONIOENCODING=utf-8
.venv\Scripts\python -m greensat.motor.compartir importar "%ZIP%"
pause
