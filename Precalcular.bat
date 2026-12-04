@echo off
rem Prepara provincias para el motor rapido. Ejemplos:
rem   Precalcular.bat 28 23        (Madrid y Jaen)
rem   Precalcular.bat --todas      (toda Espana, varias horas; se puede cortar y seguir)
rem   Precalcular.bat --estado
chcp 65001 >nul
cd /d "%~dp0backend"
set PYTHONIOENCODING=utf-8
.venv\Scripts\python -m greensat.motor.precalcular %* 2>&1 | powershell -NoProfile -Command "$input | Tee-Object -FilePath precalcular.log -Append"
pause
