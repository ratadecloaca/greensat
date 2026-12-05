@echo off
rem Entrena provincias concretas del motor (redes por cultivo) y las sube a Supabase. Ejemplos:
rem   Precalcular.bat 28 23        (Madrid y Jaen)
rem   Precalcular.bat --todas      (toda Espana; se puede cortar y seguir)
rem   Precalcular.bat --estado
chcp 65001 >nul
cd /d "%~dp0backend"
set PYTHONIOENCODING=utf-8
.venv\Scripts\python -m greensat.motor.precalcular %* 2>&1 | powershell -NoProfile -Command "$input | ForEach-Object { $_; Add-Content -Path precalcular.log -Value $_ -Encoding UTF8 }"
pause
