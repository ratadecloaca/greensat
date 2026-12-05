@echo off
rem Empaqueta en un zip las provincias YA TERMINADAS (base + teselas) para pasarselas a los companeros.
rem Se puede usar mientras Entrenar_Espana.bat sigue trabajando. El zip queda en backend\datos_compartir.
rem Ejemplo para elegir provincias:  Compartir_datos.bat 28 1
chcp 65001 >nul
cd /d "%~dp0backend"
set PYTHONIOENCODING=utf-8
.venv\Scripts\python -m greensat.motor.compartir exportar %*
echo.
echo Sube el zip a GitHub (Releases) o a Drive. Tus companeros lo importan con Importar_datos.bat
explorer datos_compartir
pause
