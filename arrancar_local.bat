@echo off
rem PODSpace en local (Windows): frontend + API con el servidor de PHP,
rem contra la BD configurada en backend\config\config.php.
rem   arrancar_local.bat            arranca en http://localhost:8080/frontend/
rem   arrancar_local.bat preparar   antes, crea la BD y tablas, usuario admin y datos demo
setlocal
cd /d "%~dp0"
where php >nul 2>nul || if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\php.exe" set "PATH=%LOCALAPPDATA%\Microsoft\WinGet\Links;%PATH%"
where php >nul 2>nul || for /d %%d in ("%LOCALAPPDATA%\Microsoft\WinGet\Packages\PHP.PHP.8.3*") do set "PATH=%%~fd;%PATH%"
where php >nul 2>nul || (echo Falta PHP. Instalalo con:  winget install PHP.PHP.8.3  y abre otra consola. & exit /b 1)
for /f "delims=" %%i in ('php -n -r "echo dirname(realpath(PHP_BINARY));"') do set "PHPDIR=%%i"
set PHPX=-d extension_dir="%PHPDIR%\ext" -d extension=pdo_mysql -d extension=mbstring
if not exist backend\config\config.php (echo Falta backend\config\config.php & exit /b 1)
php %PHPX% -r "exit(extension_loaded('pdo_mysql')?0:1);" || (echo PHP no carga pdo_mysql & exit /b 1)
if /i "%~1"=="preparar" (
  php %PHPX% backend\bin\crear_bd.php || exit /b 1
  php %PHPX% backend\bin\migrar.php || exit /b 1
  set "PODSPACE_CLAVE=admin1234"
  php %PHPX% backend\bin\crear_usuario.php --login=admin --nombre="Responsable de espacios" || exit /b 1
  php %PHPX% backend\bin\cargar_demo.php || exit /b 1
)
echo.
echo PODSpace en http://localhost:8080/frontend/   (usuario admin)   Ctrl+C para parar
start "" http://localhost:8080/frontend/
php %PHPX% -S localhost:8080 -t .
