#!/usr/bin/env bash
# Genera dist/podspace-<entrega>-<versión>.zip listo para entregar.
# Excluye la configuración de desarrollo y las dependencias (vendor, node_modules).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
VERSION="$(sed -n "s/^define('PODSPACE_VERSION', '\(.*\)');/\1/p" backend/nucleo/arranque.php)"
ENTREGA="$(sed -n "s/^define('PODSPACE_ENTREGA', '\(.*\)');/\1/p" backend/nucleo/arranque.php | tr 'A-Z' 'a-z')"
NOMBRE="podspace-${ENTREGA}-${VERSION}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

mkdir -p "$TMP/$NOMBRE" dist
tar --exclude='./backend/config/config.php' \
    --exclude='./backend/vendor' --exclude='./frontend/node_modules' \
    --exclude='./dist' --exclude='./.git' --exclude='*.log' --exclude='.phpunit.result.cache' \
    -cf - . | tar -xf - -C "$TMP/$NOMBRE"

# Comprobaciones de seguridad del paquete
[ ! -f "$TMP/$NOMBRE/backend/config/config.php" ] || { echo "config.php no debe ir en el paquete" >&2; exit 1; }
if grep -rq "devclave" "$TMP/$NOMBRE" --include='*.php' --include='*.js'; then
  echo "El paquete contiene claves de desarrollo" >&2; exit 1
fi
grep -q "MODO_DEMO: false" "$TMP/$NOMBRE/frontend/config.js" || echo "Aviso: config.js no está en MODO_DEMO false" >&2

chmod +x "$TMP/$NOMBRE/instalar.sh" "$TMP/$NOMBRE/empaquetar.sh"
rm -f "dist/${NOMBRE}.zip"
( cd "$TMP" && zip -qr9 - "$NOMBRE" ) > "dist/${NOMBRE}.zip"
echo "dist/${NOMBRE}.zip ($(du -h "dist/${NOMBRE}.zip" | cut -f1))"
