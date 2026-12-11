@echo off
rem Diagnóstico del acceso de admin@uvigo.es (solo lectura, no muestra claves)
cd /d "%~dp0"
where php >nul 2>nul || if exist "%LOCALAPPDATA%\Microsoft\WinGet\Links\php.exe" set "PATH=%LOCALAPPDATA%\Microsoft\WinGet\Links;%PATH%"
for /f "delims=" %%i in ('php -n -r "echo dirname(realpath(PHP_BINARY));"') do set "PHPDIR=%%i"
php -d extension_dir="%PHPDIR%\ext" -d extension=pdo_mysql backend\bin\ver_usuario.php admin@uvigo.es
pause
