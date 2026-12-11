# PODSpace · Manual de instalación (E1 a E5)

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

No hace falta Composer, Node, módulos de Apache adicionales (`mod_rewrite` incluido) ni cambiar `php.ini` o la configuración de Apache. Tampoco hace falta `php-mbstring`: la aplicación usa solo las extensiones que trae `php` en Debian (`pdo_mysql`, `json`, `iconv`). Los PDF (E5) se generan con FPDF, que va incluida en el paquete (`api/lib/fpdf`) y no necesita extensiones nuevas. Los límites de PHP por defecto (`post_max_size` 8M, `memory_limit` 128M) bastan para cargar un POD de decenas de miles de filas. El instalador **no modifica el sistema**: solo copia ficheros en las carpetas que se le indiquen y crea la base de datos y su usuario.

## 2. Instalación

```bash
unrar podspace-e5-5.0.0.rar
cd podspace-e5-5.0.0
sudo ./instalar.sh --demo
```

El instalador:
1. Comprueba PHP ≥ 7.4, las extensiones `pdo_mysql`, `json` e `iconv`, el cliente de MariaDB y el usuario `www-data`.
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

### Windows en local (contra DBUNI o una MariaDB propia)

Sin Apache: el servidor integrado de PHP sirve frontend y API desde la raíz del repositorio.

1. `instalar_php.bat` (solo la primera vez): instala PHP 8.3 con `winget`. Cierre y abra de nuevo la consola.
2. Obtenga la rama `entrega-5` (`git clone --branch entrega-5 …`, GitHub Desktop o *Download ZIP*).
3. Cree `backend\config\config.php` a partir de `config.ejemplo.php` con la conexión (sección `bd`). No está en Git: contiene la contraseña.
4. Compruebe `frontend\config.js`: `API_URL: '../backend/index.php'` y `MODO_DEMO: false`.
5. Doble clic en **`arrancar_conservando.bat`**: aplica las migraciones pendientes, crea el usuario `admin` (contraseña `admin1234`, cámbiela) solo si no existe y arranca `http://localhost:8080/frontend/`. No toca los datos.

| Script | Qué hace |
|---|---|
| `arrancar_conservando.bat` | Migraciones + `admin` si falta + servidor. Uso normal contra DBUNI |
| `arrancar_local.bat` | Solo el servidor (y abre el navegador) |
| `preparar_local.bat` | Crea BD y tablas, `admin` y **datos de demostración**. Solo con una MariaDB propia y vacía: **nunca contra DBUNI** |
| `ver_bd.bat` | Bases de datos, permisos y tablas visibles para el usuario de `config.php` |
| `ver_usuario.bat` | Formato de la contraseña de un usuario (sin mostrar el hash) |

La ventana del servidor debe quedar abierta; solo puede haber un servidor en el puerto 8080.

### DBUNI (base de datos compartida)

- `dbuni_personal` ya trae las tablas de la E1. El usuario de la aplicación (`personal_user`) no tiene permiso de `CREATE`, así que las tablas de la E2 a la E4 las crea **una vez** un administrador ejecutando `podspace_tablas_E2_E4.sql` (raíz del repositorio). La E5 no añade tablas.
- La tabla `usuario` es compartida: PODSpace solo acepta contraseñas bcrypt (`$2y$`/`$2b$`), no MD5. Alta o cambio de contraseña con `bin/crear_usuario.php`.
- Si DBUNI expone las tablas como **vistas** sobre otra base de datos, todas tienen que resolver: un error `1356 View … references invalid table(s)` en el registro del servidor significa que falta una tabla de origen o un permiso del definidor de la vista, y lo debe corregir el administrador de DBUNI.

### Vercel

Vercel no ejecuta PHP de serie: hay que usar el runtime comunitario `vercel-php`. El repositorio ya trae `vercel.json` y `api/index.php`:

- `api/index.php` carga `backend/index.php`; `vercel.json` le asigna `vercel-php@0.7.4`, redirige `/` a `/frontend/`, envía `/backend/index.php` a la API (así `config.js` no cambia) y bloquea el resto de `/backend/`.

En el panel del proyecto de Vercel:

1. *Settings → Build and Deployment → Root Directory*: **vacío** (la raíz del repositorio, no `frontend`). *Framework Preset*: *Other*, sin comando de build.
2. *Settings → Environment Variables*: `PODSPACE_BD_HOST`, `PODSPACE_BD_PUERTO` (3306), `PODSPACE_BD_NOMBRE`, `PODSPACE_BD_USUARIO` y `PODSPACE_BD_CLAVE`. Sin `config.php`, la API toma la conexión de ahí, y la contraseña no entra en Git.
3. Redespliegue y compruebe `https://<proyecto>.vercel.app/backend/index.php?controlador=sistema&action=PING`.

La base de datos debe aceptar conexiones desde cualquier IP: las de Vercel cambian.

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

**De la E1 a la E2** (probado sobre una instalación real de la E1 con datos):

```bash
unrar podspace-e2-2.0.0.rar && cd podspace-e2-2.0.0
sudo ./instalar.sh            # mismas carpetas que la E1 (por defecto /var/www/html/podspace)
sudo ./instalar.sh --demo     # …o, además, cargar el POD de ejemplo si el censo está vacío
```

- Se aplica la migración `002_e2_censo.sql`, que solo **añade** tablas: departamento, categoría, titulación, asignatura, docente, docencia e importación.
- El inventario, la ocupación y los usuarios de la E1 quedan como estaban.
- El `config.php` de la E1 se conserva y sigue valiendo: las claves nuevas (`censo`, `pod`) toman los valores de `config.ejemplo.php` mientras no se añadan.

**De la E2 a la E3** (probado sobre una instalación real de la E2 con Apache, con datos añadidos a mano):

```bash
unrar podspace-e3-3.0.0.rar && cd podspace-e3-3.0.0
sudo ./instalar.sh            # mismas carpetas que la E2
```

- Se aplica la migración `003_e3_ocupacion.sql`. Solo **añade** la columna `puesto.docente_id`, con su índice y su clave ajena (`ON DELETE SET NULL`).
- La misma migración vincula con el censo los ocupantes cuyo nombre o identificador coincide con un único docente. No cambia el texto de ningún ocupante.
- El inventario, el censo, el POD y los usuarios quedan igual: se comprobaron recuentos y sumas de control antes y después.
- Las claves nuevas (`mayoria`, `ocupacion`) toman sus valores de `config.ejemplo.php`.
- También se puede actualizar directamente de la E1 a la E3: se aplican la 002 y la 003 seguidas.

**De la E3 a la E4** (probado sobre una instalación real de la E3 con Apache, con datos añadidos a mano):

```bash
unrar podspace-e4-4.0.0.rar && cd podspace-e4-4.0.0
sudo ./instalar.sh            # mismas carpetas que la E3
```

- Se aplica la migración `004_e4_asignacion.sql`. Solo **añade**:
  - la columna `docente.tutorias`, que vale 1 por defecto: nadie queda excluido hasta que se indique;
  - la tabla `escenario`.
- El inventario, la ocupación, el censo, el POD y los usuarios quedan igual: se comprobaron recuentos y sumas de control antes y después, y el informe de ocupación sale idéntico.
- La clave nueva `asignacion` toma sus valores de `config.ejemplo.php`.
- Después de actualizar, marque en la ficha de cada **invitado sin tutorías** «Tutorías: No». Si no, recibirá despacho.

**De la E4 a la E5** (probado sobre una instalación real de la E4 con Apache, con escenarios guardados):

```bash
unrar podspace-e5-5.0.0.rar && cd podspace-e5-5.0.0
sudo ./instalar.sh            # mismas carpetas que la E4
```

- **No hay migraciones:** el esquema sigue en la versión 4. Las tablas resumen, el comparador y la exportación se calculan con lo que ya guarda cada escenario.
- El inventario, la ocupación, el censo, el POD, los usuarios y los escenarios de la E4 quedan igual, y los escenarios antiguos se pueden comparar y exportar.
- No hay claves nuevas en `config.php`.
- Se añade la carpeta `api/lib/fpdf` (librería de PDF), protegida con `.htaccess` como el resto de carpetas internas.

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
| `censo.curso_academico` (E2) | Curso que se propone al cargar el POD si aún no hay ninguno (`2026/27`) |
| `censo.horas_maximas_fila` (E2) | Horas máximas en una fila del POD; por encima, la fila se rechaza (300) |
| `censo.horas_maximas_docente` (E2) | Horas totales a partir de las que un docente sale con aviso (450) |
| `pod.max_bytes`, `pod.max_filas` (E2) | Tamaño máximo del fichero (5 MB) y filas máximas (50 000) |
| `pod.tiempo_maximo` (E2) | Segundos para validar o aplicar una carga (120) |
| `pod.max_inconsistencias` (E2) | Inconsistencias que se guardan en el informe (5000) |
| `pod.columnas` (E2) | **Nombres de columna aceptados** en el CSV para cada dato. Si el POD de un curso trae otra cabecera, se añade aquí. Ver [formato_pod.md](formato_pod.md) |
| `mayoria.centro` (E3) | `horas_centro` (centro en el que más horas imparte) o `titulacion` (centro de la titulación mayoritaria) |
| `mayoria.desempate_titulacion` (E3) | Orden de las reglas de desempate de la titulación: `centro_despacho`, `centro_mayoritario`, `mas_asignaturas` (`codigo` siempre cierra). Ver [mayoria_docente.md](mayoria_docente.md) |
| `mayoria.desempate_centro` (E3) | Orden de las reglas de desempate del centro: `centro_despacho`, `centro_titulacion` (`codigo` siempre cierra) |
| `ocupacion.categorias_investigador` (E3) | Códigos de categoría que cuentan como personal investigador en el informe de ocupación (`['INV']`) |
| `asignacion.prioridad` (E4) | Niveles de prioridad de la asignación, de más a menos: `nombre` y `categorias`. Las categorías no listadas van al final. Ver [asignacion_despachos.md](asignacion_despachos.md) |
| `asignacion.categorias_invitado` (E4) | Categorías de invitados: sin tutorías no reciben despacho (`['VIS']`) |
| `asignacion.politica` (E4) | Política propuesta por defecto: `titulacion` o `departamento` |
| `asignacion.departamentos_aparte` (E4) | Códigos de departamento que, por titulación, se reparten por departamento (p. ej. `['MATEMATICAS']`) |
| `asignacion.centro_departamento` (E4) | Centro de cada departamento (código ⇒ código de centro). Si falta, se calcula con la mayoría docente |
| `asignacion.mantener_puestos` (E4) | Mantener a cada docente en su puesto si ya está en su centro (`true`) |
| `asignacion.max_escenarios` (E4) | Escenarios sin conservar que se guardan (20) |
| `depuracion` | `true` muestra el detalle técnico de los errores. **Debe ser `false` en producción** |

**`web/config.js`**

| Clave | Significado |
|---|---|
| `API_URL` | Ruta de la API, relativa a `index.html` o absoluta |
| `MODO_DEMO` | `true` = sin backend, con datos simulados en el navegador |
| `TAM_PAGINA` | Filas por página |
| `TIEMPO_ESPERA_MS` | Tiempo máximo de espera por llamada (la carga del POD usa su propio límite de 3 minutos) |

## 5. Tareas de administración

```bash
cd /var/www/html/podspace/api
sudo -u www-data php bin/migrar.php                       # aplicar migraciones pendientes
sudo -u www-data PODSPACE_CLAVE='…' php bin/crear_usuario.php --login=otro --nombre="Otra persona"
sudo -u www-data PODSPACE_CLAVE='…' php bin/crear_usuario.php --login=admin --actualizar   # cambiar contraseña
sudo -u www-data php bin/cargar_demo.php                  # datos demo: inventario si está vacío y POD de ejemplo si el censo está vacío
sudo -u www-data php bin/cargar_demo.php --sin-pod        # solo el inventario de demostración
sudo -u www-data php bin/cargar_demo.php --forzar         # ¡VACÍA el inventario y el censo y recarga la demo!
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
| `500 SIN_CONFIGURACION` | Falta `config/config.php` (y no hay variables `PODSPACE_BD_*`): ejecute el instalador o cree el fichero |
| `500 ERROR_BD` | Datos de conexión incorrectos en `config.php`, o MariaDB parada (`systemctl status mariadb`) |
| La descarga de CSV o PDF da error o se abre en blanco | Compruebe que `api/lib/fpdf/` existe (se instala con la E5) y que `http://<servidor>/<ruta-api>/index.php?controlador=sistema&action=PING` responde `5.0.0`. Si hay un proxy delante, debe dejar pasar la cabecera `Content-Disposition` |
| `401 TOKEN_AUSENTE` en todas las llamadas con Apache + PHP-FPM | Algunos montajes FPM no pasan la cabecera `Authorization`. La API ya la busca en `HTTP_AUTHORIZATION`, `REDIRECT_HTTP_AUTHORIZATION` y `getallheaders()`; con `mod_php` (lo estándar en Debian 11) funciona sin hacer nada |
| «Error 403 en la API» en Vercel | Vercel publica el frontend pero no ejecuta PHP: falta el runtime o la *Root Directory* es `frontend`. Ver «Vercel» en el apartado 2 |
| `500 ERROR_BD` y en el registro `1356 View … references invalid table(s)` | DBUNI sirve las tablas como vistas y una tabla de origen falta o cambió. Lo corrige el administrador de DBUNI |
