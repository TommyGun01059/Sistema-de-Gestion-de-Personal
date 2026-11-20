# PODSpace · Entrega 2 (E2) — POD y censo docente

PODSpace gestiona los despachos del profesorado según el POD. Esta versión acumula las dos primeras entregas:

- **E1 · Inventario de espacios físicos.** Centros, edificios, plantas y despachos (con capacidad y tipología), la **ocupación física** de cada despacho puesto a puesto y el **acceso con token**.
- **E2 · Ingesta del POD y censo docente.** Carga del POD desde un CSV con un **asistente de cuatro pasos**: fichero y columnas, **informe de inconsistencias**, **conciliación** y resultado. Incluye el **censo del profesorado**, consultable y filtrable, con sus horas lectivas por titulación.

| Requisito | Cómo se cumple |
|---|---|
| RF-01 Inventario (E1) | CRUD de centro, edificio, planta y despacho con `ADD`, `EDIT`, `DELETE`, `SEARCH_BY`, `SEARCH` (paginada) y `SHOWCURRENT` |
| RF-02 Ingesta del POD (E2) | `importacion/VALIDAR` → `APLICAR`. Detecta la codificación y el separador, asigna columnas (configurable o a mano), informa de cada fila rechazada (fila, campo, valor, motivo), concilia con el censo y aplica todo en una sola transacción |
| RF-03 Censo docente (E2) | CRUD de docente, departamento, categoría, titulación, asignatura y docencia. Visor filtrable por curso, departamento, categoría, titulación y «con/sin POD», y ficha con las horas por titulación y asignatura |
| RF-09 Acceso | `auth/LOGIN` devuelve un token Bearer (8 h, configurable); en BD solo se guarda su hash SHA-256 |
| RNF-01 API desacoplada | `backend/` es una API JSON; `frontend/` solo habla con ella por `fetch` |
| RNF-02 Debian 11 + Apache + MariaDB | PHP 7.4 con las extensiones de serie (no necesita `mbstring`). Sin reglas de Apache; funciona a cualquier nivel del DocumentRoot. El POD cabe en los límites por defecto de PHP |
| RNF-03 Solo se editan ficheros de configuración | `backend/config/config.php` y `frontend/config.js`. Las claves nuevas de la E2 tienen valores por defecto: el `config.php` de la E1 sigue valiendo |
| RNF-04 Instalador | `instalar.sh`; sobre una instalación anterior **actualiza sin perder datos** (probado de E1 a E2) |
| RNF-05 Datos anonimizados | `--demo` carga el inventario (47 despachos) y un POD de ejemplo (96 docentes «Docente 001»…, 433 filas) |
| RNF-06 Responsive y errores legibles | Bootstrap 5; errores con mensaje y por campo; el informe del POD se descarga en CSV |
| RNF-08 Parámetros en configuración | E1: capacidad, tipologías, tipos de ocupante, paginación, CORS y token. E2: curso por defecto, máximos de horas, límites del fichero y **alias de las columnas del POD** |

Lo que cambia respecto a la E1 está en [CHANGELOG.md](CHANGELOG.md).

## Estructura

```
instalar.sh            Instalador / actualizador
empaquetar.sh          Genera dist/podspace-<entrega>-<versión>.zip
backend/               API REST en PHP (sin frameworks)
  index.php            Único punto de entrada: ?controlador=…&action=…
  config/              config.ejemplo.php (plantilla) → config.php (lo genera el instalador)
  nucleo/              Petición, respuesta, BD, autenticación, validador, CRUD genérico,
                       ImportadorPod (lectura, validación, conciliación y carga del POD), Texto
  controladores/       Un controlador por entidad
  sql/migraciones/     001_e1_inventario.sql, 002_e2_censo.sql
  bin/                 Scripts de consola: migrar, crear_usuario, cargar_demo
  datos/               Datos de demostración anonimizados (inventario y POD)
  tests/               Pruebas unitarias y de integración (PHPUnit 9)
frontend/              HTML + CSS + JS sin frameworks, Bootstrap 5 local
  config.js            URL de la API y MODO_DEMO
  plantillas/          Plantilla del POD y ficheros de ejemplo (uno de ellos con errores)
  js/api.js            Cliente de la API (token, errores, tiempo de espera)
  js/pod.js            Lectura y validación del POD en el navegador (vista previa y modo demo)
  js/mock/             Servidor simulado para MODO_DEMO
  js/vistas/           Una vista por pantalla
  tests/               Pruebas unitarias (Jest)
docs/                  Manuales, referencia de la API y formato del POD
```

## Puesta en marcha rápida

**Ver el frontend sin instalar nada** (datos simulados): ponga `MODO_DEMO: true` en `frontend/config.js` y sirva la carpeta `frontend/` con cualquier servidor web (por ejemplo `cd frontend && php -S localhost:8000`). Usuario `demo`, contraseña `demo1234`. En «Carga del POD», los botones *Probar con el POD de ejemplo* y *Probar con un POD con errores* enseñan el asistente completo.

**Instalar o actualizar en Debian 11** (detalles en [docs/manual_instalacion.md](docs/manual_instalacion.md)):

```bash
sudo apt install apache2 mariadb-server php libapache2-mod-php php-mysql
unzip podspace-e2-2.0.0.zip && cd podspace-e2-2.0.0
sudo ./instalar.sh --demo
# → http://<servidor>/podspace/web/
```

## Pruebas

```bash
# API: crea y borra su propia BD podspace_test (root por socket, o
# PODSPACE_TEST_USUARIO_BD / PODSPACE_TEST_CLAVE_BD con permiso sobre ella)
cd backend && composer install && sudo vendor/bin/phpunit
# Frontend
cd frontend && npm install && npm test
```

Resultado en esta entrega:
- **43 pruebas de la API** (468 aserciones), todas en verde: 24 de la E1 y 19 de la E2. Entre las de la E2:
  - el criterio de éxito «las horas por docente coinciden con el fichero de origen»;
  - formatos cambiantes: UTF-8, BOM, Windows-1252, UTF-16, `;` `,` tabulador `|`, comillas, cabeceras en otro orden y mapeo manual;
  - una tabla de 20 000 filas dentro de los límites de PHP de Debian;
  - funcionamiento sin `mbstring`.
- **44 pruebas del frontend**, todas en verde: 26 de la E1 y 18 de la E2.
- Recorrido completo en navegador en modo real (Apache + mod_php) y en modo demo.
- Actualización real de una instalación E1 a E2 conservando los datos.

## Documentación

- [CHANGELOG.md](CHANGELOG.md) — cambios de la E2 respecto a la E1
- [docs/manual_instalacion.md](docs/manual_instalacion.md) — instalación, actualización, desinstalación
- [docs/manual_usuario.md](docs/manual_usuario.md) — uso de la aplicación
- [docs/formato_pod.md](docs/formato_pod.md) — plantilla de carga del POD y reglas de validación
- [docs/api.md](docs/api.md) — referencia de la API
- [docs/adaptacion_esqueleto.md](docs/adaptacion_esqueleto.md) — qué cambiar para encajar en el esqueleto del cliente

JAST Software · ET2 · versión 2.0.0
