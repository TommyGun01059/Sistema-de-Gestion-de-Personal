# PODSpace · Entrega 1 (E1) — Inventario de espacios físicos

PODSpace gestiona los despachos del profesorado según el POD. Esta primera entrega cubre el **inventario físico**: centros, edificios, plantas y despachos (con capacidad y tipología), la **ocupación física** de cada despacho puesto a puesto y el **acceso con token**.

| Requisito | Cómo se cumple |
|---|---|
| RF-01 Inventario | CRUD de centro, edificio, planta y despacho con `ADD`, `EDIT`, `DELETE`, `SEARCH_BY`, `SEARCH` (paginada) y `SHOWCURRENT` |
| RF-09 Acceso | `auth/LOGIN` devuelve un token Bearer (8 h, configurable); en BD solo se guarda su hash SHA-256 |
| RNF-01 API desacoplada | `backend/` es una API JSON; `frontend/` solo habla con ella por `fetch` |
| RNF-02 Debian 11 + Apache + MariaDB | PHP 7.4, sin extensiones raras ni reglas de Apache; funciona a cualquier nivel del DocumentRoot |
| RNF-03 Solo se editan ficheros de configuración | `backend/config/config.php` y `frontend/config.js` |
| RNF-04 Instalador | `instalar.sh` dentro del zip; si detecta una instalación, **actualiza sin perder datos** (migraciones versionadas) |
| RNF-05 Datos anonimizados | `--demo` carga 3 centros, 4 edificios, 9 plantas y 47 despachos; ocupantes «Docente 001»… |
| RNF-06 Responsive y errores legibles | Bootstrap 5; los errores de la API llegan con mensaje y error por campo |
| RNF-08 Parámetros en configuración | capacidad máxima, tipologías, tipos de ocupante, paginación, CORS, duración del token |

## Estructura

```
instalar.sh            Instalador / actualizador
backend/               API REST en PHP (sin frameworks)
  index.php            Único punto de entrada: ?controlador=…&action=…
  config/              config.ejemplo.php (plantilla) → config.php (lo genera el instalador)
  nucleo/              Petición, respuesta, BD, autenticación, validador, CRUD genérico
  controladores/       Un controlador por entidad
  sql/migraciones/     001_e1_inventario.sql (migraciones numeradas)
  bin/                 Scripts de consola: migrar, crear_usuario, cargar_demo
  datos/               Datos de demostración anonimizados
  tests/               Pruebas de integración (PHPUnit 9)
frontend/              HTML + CSS + JS sin frameworks, Bootstrap 5 local
  config.js            URL de la API y MODO_DEMO
  js/api.js            Cliente de la API (token, errores, tiempo de espera)
  js/mock/             Servidor simulado para MODO_DEMO
  js/vistas/           Una vista por pantalla
  tests/               Pruebas unitarias (Jest)
docs/                  Manuales y referencia de la API
```

## Puesta en marcha rápida

**Ver el frontend sin instalar nada** (datos simulados): ponga `MODO_DEMO: true` en `frontend/config.js` y abra `frontend/index.html` desde cualquier servidor web estático (por ejemplo `cd frontend && php -S localhost:8000`). Usuario `demo`, contraseña `demo1234`.

**Instalar en Debian 11** (detalles en [docs/manual_instalacion.md](docs/manual_instalacion.md)):

```bash
sudo apt install apache2 mariadb-server php libapache2-mod-php php-mysql
unzip podspace-e1-1.0.0.zip && cd podspace-e1-1.0.0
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

Resultado en la entrega: 24 pruebas de la API (85 aserciones) y 26 del frontend, todas en verde; recorrido completo en navegador con Apache + mod_php, con el frontend en dos niveles distintos del DocumentRoot.

## Documentación

- [docs/manual_instalacion.md](docs/manual_instalacion.md) — instalación, actualización, desinstalación
- [docs/manual_usuario.md](docs/manual_usuario.md) — uso de la aplicación
- [docs/api.md](docs/api.md) — referencia de la API
- [docs/adaptacion_esqueleto.md](docs/adaptacion_esqueleto.md) — qué cambiar para encajar en el esqueleto del cliente

JAST Software · ET2 · versión 1.0.0
