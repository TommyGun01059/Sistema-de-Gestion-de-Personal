@echo off
rem Instala PHP 8.3 (paquete oficial de winget) para arrancar PODSpace en local.
winget install -e --id PHP.PHP.8.3 --accept-source-agreements --accept-package-agreements
echo.
echo Fin de la instalacion de PHP (codigo %ERRORLEVEL%).
pause
