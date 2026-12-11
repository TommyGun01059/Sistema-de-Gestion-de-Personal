@echo off
rem Arranca PODSpace en local conservando los datos de la BD (sin cargar la demo).
rem Crea el usuario admin/admin1234 solo si no existe.
setlocal
cd /d "%~dp0"
where php >nul 2>nul || if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\php.exe" set "PATH=%LOCALAPPDATA%\Microsoft\WinGet\Links;%PATH%"
for /f "delims=" %%i in ('php -n -r "echo dirname(realpath(PHP_BINARY));"') do set "PHPDIR=%%i"
set PHPX=-d extension_dir="%PHPDIR%\ext" -d extension=pdo_mysql -d extension=mbstring
php %PHPX% backend\bin\migrar.php || goto :fallo
set "PODSPACE_CLAVE=admin1234"
php %PHPX% backend\bin\crear_usuario.php --login=admin --nombre="Responsable de espacios" || goto :fallo
set "PODSPACE_CLAVE="
echo.
echo PODSpace en http://localhost:8080/frontend/   Ctrl+C para parar
php %PHPX% -S localhost:8080 -t .
goto :eof
:fallo
echo Ha fallado la preparacion.
pause
