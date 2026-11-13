# PODSpace · Manual de instalación (E1)

## 1. Requisitos

Sistema objetivo: **Debian 11** con los paquetes de la propia distribución.

| Componente | Versión en Debian 11 | Paquete |
|---|---|---|
| Apache | 2.4 | `apache2` |
| PHP | 7.4 | `php`, `libapache2-mod-php`, `php-mysql` |
| MariaDB | 10.5 | `mariadb-server` (o `mariadb-client` si la BD está en otra máquina) |

```bash
sudo apt update
sudo apt install apache2 mariadb-server php libapache2-mod-php php-mysql unzip
```

No hace falta Composer, Node, módulos de Apache adicionales (`mod_rewrite` incluido) ni cambiar `php.ini` o la configuración de Apache. El instalador **no modifica el sistema**: solo copia ficheros en las carpetas que se le indiquen y crea la base de datos y su usuario.

## 2. Instalación

```bash
unzip podspace-e1-1.0.0.zip
cd podspace-e1-1.0.0
sudo ./instalar.sh --demo
```

El instalador:
1. Comprueba PHP ≥ 7.4, `pdo_mysql`, el cliente de MariaDB y el usuario `www-data`.
2. Crea la BD `podspace` y el usuario `podspace` con una contraseña aleatoria. Entra en MariaDB como `root` por socket, que es lo normal en Debian; si su `root` usa contraseña, añada `--bd-root-clave=…`.
3. Copia la API en `/var/www/html/podspace/api` y el frontend en `/var/www/html/podspace/web`.
4. Escribe `api/config/config.php` (permisos `640 root:www-data`) y ajusta `API_URL` en `web/config.js` con la **ruta relativa** entre ambas carpetas.
5. Aplica las migraciones, crea el usuario de la aplicación (pide la contraseña) y, con `--demo`, carga el inventario de demostración anonimizado.

Después abra `http://<servidor>/podspace/web/`.

### Otras ubicaciones

El frontend y la API pueden ir en **cualquier carpeta y a cualquier nivel** del DocumentRoot, incluso por separado:

```bash
sudo ./instalar.sh --dir-api=/var/www/html/servicios/podspace-api \
                   --dir-web=/var/www/html/uni/espacios/podspace
# config.js → API_URL: '../../../servicios/podspace-api/index.php'
```

Por seguridad, el instalador **se niega a usar una carpeta que no esté vacía** si no es una instalación anterior de PODSpace (la reconoce por el fichero `.podspace`).

### Instalación desatendida

```bash
sudo PODSPACE_ADMIN_CLAVE='…' ./instalar.sh -y --demo --admin-login=gestor \
     --bd-nombre=podspace --bd-usuario=podspace --bd-clave='…'
```

`./instalar.sh --ayuda` muestra todas las opciones.

## 3. Actualización

Descomprima la nueva versión y ejecute **el mismo comando** con las mismas carpetas:

```bash
sudo ./instalar.sh --dir-api=… --dir-web=…
```

Si encuentra `config/config.php`, el instalador entra en **modo actualización**:
- Sustituye el código.
- **Conserva** `config/config.php` y `config.js`.
- Aplica solo las migraciones nuevas (`sql/migraciones/NNN_*.sql`, registradas en la tabla `version_esquema`).
- No toca los datos ni los usuarios.

Se recomienda una copia de seguridad previa:

```bash
sudo mysqldump podspace > podspace-$(date +%F).sql
```

## 4. Configuración

Solo se editan estos dos ficheros (RNF-03).

**`api/config/config.php`**

| Clave | Significado |
|---|---|
| `bd` | Conexión: `host`, `puerto`, `nombre`, `usuario`, `clave` |
| `token.horas_validez` | Duración de la sesión (8 h) |
| `cors.origenes` | Orígenes permitidos si el frontend está en otro dominio (`['*']`) |
| `paginacion` | `tam_defecto` (10) y `tam_maximo` (100) |
| `inventario.capacidad_maxima` | Puestos máximos por despacho (12) |
| `inventario.tipologias` | Tipologías de despacho: clave → etiqueta |
| `inventario.tipos_ocupante` | Tipos de ocupante: clave → etiqueta |
| `depuracion` | `true` muestra el detalle técnico de los errores. **Debe ser `false` en producción** |

**`web/config.js`**

| Clave | Significado |
|---|---|
| `API_URL` | Ruta de la API, relativa a `index.html` o absoluta |
| `MODO_DEMO` | `true` = sin backend, con datos simulados en el navegador |
| `TAM_PAGINA` | Filas por página |
| `TIEMPO_ESPERA_MS` | Tiempo máximo de espera por llamada |

## 5. Tareas de administración

```bash
cd /var/www/html/podspace/api
sudo -u www-data php bin/migrar.php                       # aplicar migraciones pendientes
sudo -u www-data PODSPACE_CLAVE='…' php bin/crear_usuario.php --login=otro --nombre="Otra persona"
sudo -u www-data PODSPACE_CLAVE='…' php bin/crear_usuario.php --login=admin --actualizar   # cambiar contraseña
sudo -u www-data php bin/cargar_demo.php                  # datos demo (solo si el inventario está vacío)
sudo -u www-data php bin/cargar_demo.php --forzar         # ¡VACÍA el inventario y recarga la demo!
```

Los scripts de `bin/` solo funcionan desde la consola: por web devuelven `404`.

## 6. Seguridad

- `config.php` no es legible por otros usuarios del sistema (`640`). Si alguien lo pide por web, PHP lo ejecuta y no devuelve nada.
- Las carpetas internas (`config`, `bin`, `sql`, `datos`, `nucleo`, `controladores`) llevan un `.htaccess` con `Require all denied`. Solo tiene efecto si Apache permite `.htaccess` (`AllowOverride`), que Debian trae desactivado. Si el administrador quiere bloquearlas sin `.htaccess`, puede publicar solo `index.php`, pero no es necesario para el funcionamiento.
- Use HTTPS en producción: el token viaja en la cabecera `Authorization`.

## 7. Desinstalación

```bash
sudo rm -rf /var/www/html/podspace
sudo mysql -e "DROP DATABASE podspace; DROP USER 'podspace'@'localhost';"
```

## 8. Problemas frecuentes

| Síntoma | Causa y solución |
|---|---|
| «No se puede contactar con la API» en el acceso | `API_URL` de `config.js` no apunta a la API. Compruebe que `http://<servidor>/<ruta-api>/index.php?controlador=sistema&action=PING` responde `PING_OK` |
| `500 SIN_CONFIGURACION` | Falta `config/config.php`: ejecute el instalador |
| `500 ERROR_BD` | Datos de conexión incorrectos en `config.php`, o MariaDB parada (`systemctl status mariadb`) |
| `401 TOKEN_AUSENTE` en todas las llamadas con Apache + PHP-FPM | Algunos montajes FPM no pasan la cabecera `Authorization`. La API ya la busca en `HTTP_AUTHORIZATION`, `REDIRECT_HTTP_AUTHORIZATION` y `getallheaders()`; con `mod_php` (lo estándar en Debian 11) funciona sin hacer nada |
