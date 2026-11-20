#!/usr/bin/env bash
# =============================================================================
#  PODSpace · Instalador / actualizador
#  Debian 11 + Apache 2.4 + PHP 7.4 + MariaDB 10.5
#
#  · No modifica la configuración del sistema (ni Apache, ni PHP, ni MariaDB):
#    solo copia ficheros dentro del DocumentRoot y crea la BD y su usuario.
#  · El frontend y la API pueden ir en cualquier carpeta (y nivel) del
#    DocumentRoot; el instalador calcula la ruta relativa entre ambos.
#  · Si detecta una instalación anterior, la ACTUALIZA: sustituye el código,
#    conserva config.php / config.js y aplica solo las migraciones pendientes.
#    Los datos no se tocan.
#
#  Uso:  sudo ./instalar.sh [opciones]       (./instalar.sh --ayuda)
# =============================================================================
set -euo pipefail

ORIGEN="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VERSION="$(sed -n "s/^define('PODSPACE_VERSION', '\(.*\)');/\1/p" "$ORIGEN/backend/nucleo/arranque.php")"

# ---------------------------------------------------------------- valores por defecto
DESTINO="/var/www/html/podspace"
DIR_API=""
DIR_WEB=""
BD_HOST="localhost"
BD_NOMBRE="podspace"
BD_USUARIO="podspace"
BD_CLAVE=""
BD_ROOT_USUARIO="root"
BD_ROOT_CLAVE=""
ADMIN_LOGIN="admin"
ADMIN_NOMBRE="Responsable de espacios"
ADMIN_CLAVE=""
CARGAR_DEMO=0
MODO_DEMO_WEB=0
USUARIO_WEB="www-data"
SI_A_TODO=0

ayuda() {
  cat <<EOF
PODSpace ${VERSION} · instalador

  sudo ./instalar.sh [opciones]

Ubicación (cualquier carpeta dentro del DocumentRoot):
  --destino=DIR        Carpeta base; crea DIR/api y DIR/web     [${DESTINO}]
  --dir-api=DIR        Carpeta de la API (sustituye a DIR/api)
  --dir-web=DIR        Carpeta del frontend (sustituye a DIR/web)

Base de datos (solo en instalación nueva):
  --bd-host=HOST       [${BD_HOST}]
  --bd-nombre=NOMBRE   [${BD_NOMBRE}]
  --bd-usuario=USUARIO [${BD_USUARIO}]
  --bd-clave=CLAVE     Si no se indica, se genera una aleatoria
  --bd-root-usuario=U  Usuario administrador de MariaDB [${BD_ROOT_USUARIO}]
  --bd-root-clave=C    Si no se indica, se usa la autenticación por socket
                       de root (lo normal en Debian: «sudo mysql»)

Usuario de la aplicación (solo en instalación nueva):
  --admin-login=LOGIN  [${ADMIN_LOGIN}]
  --admin-nombre=TEXTO [${ADMIN_NOMBRE}]
  --admin-clave=CLAVE  Si no se indica, se pide por teclado
                       (o se toma de la variable PODSPACE_ADMIN_CLAVE)

Otros:
  --demo               Carga los datos de demostración anonimizados: el inventario
                       (si está vacío) y el POD de ejemplo (si el censo está vacío)
  --frontend-demo      Deja el frontend en MODO_DEMO (sin API; datos simulados)
  --usuario-web=U      Usuario de Apache [${USUARIO_WEB}]
  -y, --si             No pide confirmación
  -h, --ayuda          Muestra esta ayuda
EOF
}

# ---------------------------------------------------------------- utilidades
color() { if [ -t 1 ]; then printf '\033[%sm%s\033[0m' "$1" "$2"; else printf '%s' "$2"; fi; }
info()  { echo "$(color '1;34' '›') $*"; }
bien()  { echo "$(color '1;32' '✔') $*"; }
aviso() { echo "$(color '1;33' '!') $*" >&2; }
fallo() { echo "$(color '1;31' '✘') $*" >&2; exit 1; }

for arg in "$@"; do
  case "$arg" in
    --destino=*)         DESTINO="${arg#*=}" ;;
    --dir-api=*)         DIR_API="${arg#*=}" ;;
    --dir-web=*)         DIR_WEB="${arg#*=}" ;;
    --bd-host=*)         BD_HOST="${arg#*=}" ;;
    --bd-nombre=*)       BD_NOMBRE="${arg#*=}" ;;
    --bd-usuario=*)      BD_USUARIO="${arg#*=}" ;;
    --bd-clave=*)        BD_CLAVE="${arg#*=}" ;;
    --bd-root-usuario=*) BD_ROOT_USUARIO="${arg#*=}" ;;
    --bd-root-clave=*)   BD_ROOT_CLAVE="${arg#*=}" ;;
    --admin-login=*)     ADMIN_LOGIN="${arg#*=}" ;;
    --admin-nombre=*)    ADMIN_NOMBRE="${arg#*=}" ;;
    --admin-clave=*)     ADMIN_CLAVE="${arg#*=}" ;;
    --demo)              CARGAR_DEMO=1 ;;
    --frontend-demo)     MODO_DEMO_WEB=1 ;;
    --usuario-web=*)     USUARIO_WEB="${arg#*=}" ;;
    -y|--si)             SI_A_TODO=1 ;;
    -h|--ayuda|--help)   ayuda; exit 0 ;;
    *) fallo "Opción desconocida: $arg (use --ayuda)" ;;
  esac
done

DIR_API="${DIR_API:-$DESTINO/api}"
DIR_WEB="${DIR_WEB:-$DESTINO/web}"
DIR_API="${DIR_API%/}"
DIR_WEB="${DIR_WEB%/}"

# ---------------------------------------------------------------- comprobaciones
[ "$(id -u)" -eq 0 ] || fallo "Ejecute el instalador como root (sudo ./instalar.sh)."
[ -f "$ORIGEN/backend/index.php" ] && [ -f "$ORIGEN/frontend/index.html" ] || fallo "No se encuentran backend/ y frontend/ junto al instalador."

command -v php >/dev/null || fallo "No está PHP. En Debian 11: apt install php libapache2-mod-php php-mysql"
php -r 'exit(version_compare(PHP_VERSION, "7.4.0", ">=") ? 0 : 1);' || fallo "Se necesita PHP 7.4 o superior (hay $(php -r 'echo PHP_VERSION;'))."
for ext in pdo_mysql json iconv; do
  php -r "exit(extension_loaded('${ext}') ? 0 : 1);" || fallo "Falta la extensión PHP «${ext}». En Debian 11: apt install php-mysql"
done
command -v mysql >/dev/null || fallo "No está el cliente de MariaDB (apt install mariadb-client)."
id "$USUARIO_WEB" >/dev/null 2>&1 || fallo "No existe el usuario web «$USUARIO_WEB» (use --usuario-web=...)."

[[ "$BD_NOMBRE" =~ ^[A-Za-z0-9_]{1,64}$ ]] || fallo "--bd-nombre solo admite letras, números y _."
[[ "$BD_USUARIO" =~ ^[A-Za-z0-9_]{1,32}$ ]] || fallo "--bd-usuario solo admite letras, números y _."

case "$DIR_API" in /*) ;; *) fallo "--dir-api debe ser una ruta absoluta." ;; esac
case "$DIR_WEB" in /*) ;; *) fallo "--dir-web debe ser una ruta absoluta." ;; esac
[ "$DIR_API" != "$DIR_WEB" ] || fallo "La API y el frontend deben ir en carpetas distintas."
case "$DIR_WEB/" in "$DIR_API"/*) fallo "El frontend no puede ir dentro de la carpeta de la API." ;; esac
case "$DIR_API/" in "$DIR_WEB"/*) fallo "La API no puede ir dentro de la carpeta del frontend." ;; esac

# Solo se vacían carpetas vacías o que ya eran de PODSpace (marca .podspace),
# para no borrar nunca otro contenido del DocumentRoot por un error en la ruta.
MARCA=".podspace"
for d in "$DIR_API" "$DIR_WEB"; do
  if [ -d "$d" ] && [ -n "$(ls -A "$d" 2>/dev/null)" ] && [ ! -f "$d/$MARCA" ]; then
    fallo "$d no está vacía y no es una instalación de PODSpace. Elija otra carpeta."
  fi
done

ACTUALIZAR=0
[ -f "$DIR_API/config/config.php" ] && ACTUALIZAR=1

# Ruta de la API vista desde el frontend (relativa, para que funcione a cualquier nivel)
mkdir -p "$DIR_API" "$DIR_WEB"
API_URL="$(realpath --relative-to="$DIR_WEB" "$DIR_API")/index.php"

echo
echo "  PODSpace ${VERSION} · $( [ $ACTUALIZAR -eq 1 ] && echo 'ACTUALIZACIÓN (se conservan datos y configuración)' || echo 'INSTALACIÓN NUEVA')"
echo "  API ......... $DIR_API"
echo "  Frontend .... $DIR_WEB   (API_URL = $API_URL)"
[ $ACTUALIZAR -eq 0 ] && echo "  Base datos .. $BD_NOMBRE en $BD_HOST (usuario $BD_USUARIO)"
echo
if [ $SI_A_TODO -eq 0 ]; then
  read -r -p "¿Continuar? [s/N] " r
  [[ "$r" =~ ^[sSyY]$ ]] || { echo "Cancelado."; exit 0; }
fi

# ---------------------------------------------------------------- base de datos (instalación nueva)
mysql_root() {
  if [ -n "$BD_ROOT_CLAVE" ]; then
    MYSQL_PWD="$BD_ROOT_CLAVE" mysql -h "$BD_HOST" -u "$BD_ROOT_USUARIO" "$@"
  else
    mysql -u "$BD_ROOT_USUARIO" "$@"
  fi
}
sql_cadena() { printf "%s" "$1" | sed "s/\\\\/\\\\\\\\/g; s/'/\\\\'/g"; }

if [ $ACTUALIZAR -eq 0 ]; then
  if [ -z "$ADMIN_CLAVE" ]; then
    ADMIN_CLAVE="${PODSPACE_ADMIN_CLAVE:-}"
  fi
  if [ -z "$ADMIN_CLAVE" ]; then
    [ -t 0 ] || fallo "Indique la contraseña del usuario de la aplicación con --admin-clave o PODSPACE_ADMIN_CLAVE."
    while :; do
      read -r -s -p "Contraseña para el usuario «$ADMIN_LOGIN» (mín. 8): " ADMIN_CLAVE; echo
      read -r -s -p "Repítala: " c2; echo
      [ "$ADMIN_CLAVE" = "$c2" ] && [ ${#ADMIN_CLAVE} -ge 8 ] && break
      aviso "No coinciden o tiene menos de 8 caracteres."
    done
  fi
  [ ${#ADMIN_CLAVE} -ge 8 ] || fallo "La contraseña del usuario de la aplicación debe tener al menos 8 caracteres."
  [ -n "$BD_CLAVE" ] || BD_CLAVE="$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24)"

  info "Creando la base de datos y su usuario…"
  mysql_root -e "SELECT 1" >/dev/null 2>&1 || fallo "No se puede entrar en MariaDB como «$BD_ROOT_USUARIO». Indique --bd-root-clave o ejecute con sudo."
  HOST_USUARIO="localhost"
  [ "$BD_HOST" != "localhost" ] && [ "$BD_HOST" != "127.0.0.1" ] && HOST_USUARIO="%"
  mysql_root <<SQL
CREATE DATABASE IF NOT EXISTS \`$BD_NOMBRE\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '$BD_USUARIO'@'$HOST_USUARIO' IDENTIFIED BY '$(sql_cadena "$BD_CLAVE")';
ALTER USER '$BD_USUARIO'@'$HOST_USUARIO' IDENTIFIED BY '$(sql_cadena "$BD_CLAVE")';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES ON \`$BD_NOMBRE\`.* TO '$BD_USUARIO'@'$HOST_USUARIO';
FLUSH PRIVILEGES;
SQL
  bien "Base de datos «$BD_NOMBRE» lista."
fi

# ---------------------------------------------------------------- copia del código
info "Copiando la API…"
# Se sustituye el código, pero nunca config/config.php
find "$DIR_API" -mindepth 1 -maxdepth 1 ! -name config -exec rm -rf {} +
mkdir -p "$DIR_API/config"
( cd "$ORIGEN/backend" && tar --exclude='./config/config.php' --exclude='./vendor' --exclude='./tests' \
    --exclude='./composer.*' --exclude='./phpunit.xml*' -cf - . ) | ( cd "$DIR_API" && tar -xf - )

info "Copiando el frontend…"
CONFIG_JS_GUARDADO=""
if [ -f "$DIR_WEB/config.js" ]; then
  CONFIG_JS_GUARDADO="$(mktemp)"
  cp -p "$DIR_WEB/config.js" "$CONFIG_JS_GUARDADO"
fi
find "$DIR_WEB" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
( cd "$ORIGEN/frontend" && tar --exclude='./node_modules' --exclude='./tests' --exclude='./package*.json' -cf - . ) | ( cd "$DIR_WEB" && tar -xf - )

# ---------------------------------------------------------------- configuración
if [ -n "$CONFIG_JS_GUARDADO" ]; then
  mv "$CONFIG_JS_GUARDADO" "$DIR_WEB/config.js"
  bien "Se conserva frontend/config.js."
else
  DEMO_JS=false; [ $MODO_DEMO_WEB -eq 1 ] && DEMO_JS=true
  sed -i "s#API_URL: *'[^']*'#API_URL: '${API_URL}'#; s#MODO_DEMO: *[a-z]*#MODO_DEMO: ${DEMO_JS}#" "$DIR_WEB/config.js"
  bien "frontend/config.js → API_URL '${API_URL}', MODO_DEMO ${DEMO_JS}."
fi

if [ $ACTUALIZAR -eq 0 ]; then
  info "Escribiendo config/config.php…"
  PODSPACE_BD_HOST="$BD_HOST" PODSPACE_BD_NOMBRE="$BD_NOMBRE" PODSPACE_BD_USUARIO="$BD_USUARIO" PODSPACE_BD_CLAVE="$BD_CLAVE" \
  php -r '
    $c = require $argv[1];
    $c["bd"]["host"] = getenv("PODSPACE_BD_HOST");
    $c["bd"]["nombre"] = getenv("PODSPACE_BD_NOMBRE");
    $c["bd"]["usuario"] = getenv("PODSPACE_BD_USUARIO");
    $c["bd"]["clave"] = getenv("PODSPACE_BD_CLAVE");
    $c["depuracion"] = false;
    file_put_contents($argv[2], "<?php\n// Generado por instalar.sh el " . date("Y-m-d H:i") . ". Ver config.ejemplo.php.\nreturn " . var_export($c, true) . ";\n");
  ' "$DIR_API/config/config.ejemplo.php" "$DIR_API/config/config.php"
else
  bien "Se conserva config/config.php."
fi

echo "PODSpace ${VERSION} · API" > "$DIR_API/$MARCA"
echo "PODSpace ${VERSION} · frontend" > "$DIR_WEB/$MARCA"

# ---------------------------------------------------------------- permisos
info "Ajustando permisos…"
chown -R root:"$USUARIO_WEB" "$DIR_API" "$DIR_WEB"
find "$DIR_API" "$DIR_WEB" -type d -exec chmod 755 {} +
find "$DIR_API" "$DIR_WEB" -type f -exec chmod 644 {} +
chmod 640 "$DIR_API/config/config.php"

# ---------------------------------------------------------------- esquema y datos
info "Aplicando migraciones…"
php "$DIR_API/bin/migrar.php"

if [ $ACTUALIZAR -eq 0 ]; then
  PODSPACE_CLAVE="$ADMIN_CLAVE" php "$DIR_API/bin/crear_usuario.php" --login="$ADMIN_LOGIN" --nombre="$ADMIN_NOMBRE"
fi
if [ $CARGAR_DEMO -eq 1 ]; then
  php "$DIR_API/bin/cargar_demo.php"
fi

# ---------------------------------------------------------------- comprobación final
echo
bien "PODSpace ${VERSION} $( [ $ACTUALIZAR -eq 1 ] && echo actualizado || echo instalado )."
DOCROOT_GUESS="/var/www/html"
case "$DIR_WEB" in
  "$DOCROOT_GUESS"/*) echo "  Abra:  http://<servidor>/${DIR_WEB#"$DOCROOT_GUESS"/}/" ;;
  *)                  echo "  Abra la URL que corresponde a $DIR_WEB en su servidor web." ;;
esac
[ $ACTUALIZAR -eq 0 ] && echo "  Usuario: $ADMIN_LOGIN"
echo
