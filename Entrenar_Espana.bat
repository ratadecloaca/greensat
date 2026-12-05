@echo off
rem Entrena las redes de TODA Espana (flujo ligero): por cada provincia baja los recintos SIGPAC a una
rem base temporal, pide a Earth Engine solo una muestra de pixeles de cada cultivo, entrena una red por
rem cultivo y la sube a Supabase con su muestra. No se guardan imagenes: ocupa unos MB en total.
rem - Se puede cerrar y volver a abrir: sigue donde lo dejo.
rem - Si una provincia ya esta entrenada en Supabase (por otro ordenador), descarga las redes y no reentrena.
rem - Si algo falla, lo vuelve a intentar solo hasta terminar.
rem - El ordenador no se suspende mientras trabaja. Tarda muchas horas: dejalo encendido.
chcp 65001 >nul
title GreenSat - preparando toda Espana
cd /d "%~dp0backend"
set PYTHONIOENCODING=utf-8
set /a INTENTO=0

:otra
set /a INTENTO+=1
echo.
echo ===== Intento %INTENTO% - %date% %time% =====
.venv\Scripts\python -m greensat.motor.precalcular --todas 2>&1 | powershell -NoProfile -Command "$input | ForEach-Object { $_; Add-Content -Path precalcular_espana.log -Value $_ -Encoding UTF8 }"
.venv\Scripts\python -m greensat.motor.precalcular --estado > estado.txt 2>&1
.venv\Scripts\python -c "import sys; from greensat.motor.base import Base; from greensat.motor.provincias import PROVINCIAS; b = Base(); sys.exit(0 if all(b.hecho(p, 'modelos') for p in PROVINCIAS) else 3)"
if %errorlevel%==0 goto :fin
if %INTENTO% geq 30 goto :rendirse
echo Quedan provincias por terminar. Reintento en 2 minutos (cierra la ventana para parar)...
timeout /t 120 >nul
goto :otra

:fin
echo.
echo ===== Toda Espana lista. Las redes estan en Supabase para tus companeros. =====
pause
exit /b 0

:rendirse
echo.
echo Tras %INTENTO% intentos siguen faltando provincias. Mira precalcular_espana.log
pause
exit /b 1
