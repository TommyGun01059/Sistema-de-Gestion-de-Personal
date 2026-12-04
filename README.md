# PODSpace · Entrega 4 (E4) — Asignación de despachos por políticas

PODSpace gestiona los despachos del profesorado según el POD. Esta versión acumula las cuatro primeras entregas:

- **E1 · Inventario de espacios físicos.** Centros, edificios, plantas y despachos (con capacidad y tipología), la **ocupación física** de cada despacho puesto a puesto y el **acceso con token**.
- **E2 · Ingesta del POD y censo docente.** Carga del POD desde un CSV con un **asistente de cuatro pasos**: fichero y columnas, **informe de inconsistencias**, **conciliación** y resultado. Incluye el **censo del profesorado**, consultable y filtrable, con sus horas lectivas por titulación.
- **E3 · Mayoría docente y ocupación actual.** La **titulación y el centro** en los que cada docente imparte más horas, con **reglas de desempate documentadas y configurables**, y la **población docente por centro**. El **informe de ocupación** de los despachos distingue docentes con POD, investigadores, personal sin POD, reservados y libres, y señala los **desajustes**.
- **E4 · Asignación de despachos por políticas.** Un **motor por reglas** propone un despacho para cada profesor:
  - **política por titulación** (centro de su mayoría docente) o **por departamento**, con departamentos que se reparten aparte, como Matemáticas;
  - prioridad **Catedráticos > Titulares > resto > Investigadores**;
  - **exclusión de invitados sin tutorías** y respeto de la **capacidad**.

  Cada cálculo es un **escenario**: se puede cambiar de política sin recargar, **volver exactamente al anterior** y **conservar** los que interesen.

| Requisito | Cómo se cumple |
|---|---|
| RF-01 Inventario (E1) | CRUD de centro, edificio, planta y despacho con `ADD`, `EDIT`, `DELETE`, `SEARCH_BY`, `SEARCH` (paginada) y `SHOWCURRENT` |
| RF-02 Ingesta del POD (E2) | `importacion/VALIDAR` → `APLICAR`. Detecta la codificación y el separador, asigna columnas (configurable o a mano), informa de cada fila rechazada (fila, campo, valor, motivo), concilia con el censo y aplica todo en una sola transacción |
| RF-03 Censo docente (E2) | CRUD de docente, departamento, categoría, titulación, asignatura y docencia. Visor filtrable por curso, departamento, categoría, titulación y «con/sin POD», y ficha con las horas por titulación y asignatura |
| RF-04 Mayoría docente (E3) | `mayoria/SEARCH_BY`, `SHOWCURRENT`, `CENTROS` y `REGLAS`. Titulación y centro por horas (al céntimo), desglose por titulación y centro, desempates en `config.php` → `mayoria` ([docs/mayoria_docente.md](docs/mayoria_docente.md)), censo por centro con balance de puestos |
| RF-05 Ocupación actual (E3) | `ocupacion/RESUMEN`, `DESPACHOS`, `PUESTOS`, `DESAJUSTES` y `VINCULAR`. Filtros por centro, edificio, titulación, estado y clase. Panel por centro y edificio. Totales que cuadran con el detalle (probado con tolerancia cero). Accesible: icono, texto y trama, no solo color |
| RF-06 Asignación por políticas (E4) | `asignacion/CALCULAR`: motor determinista sin dependencias ([docs/asignacion_despachos.md](docs/asignacion_despachos.md)). Prioridad configurable, invitados sin tutorías excluidos (`docente.tutorias`), cada docente en su centro, nunca por encima de la capacidad. Probado: ninguna regla violada con escasez, empates y varios departamentos; el desajuste con la mayoría no empeora (52 → 23 en la demo) |
| RF-07 Escenarios (E4) | `escenario/SEARCH`, `SHOWCURRENT`, `DOCENTES`, `DESPACHOS`, `EDIT` y `DELETE`. Fotografía completa de cada cálculo (recuperación exacta aunque cambien los datos, con aviso de desactualizado), «Volver al anterior» sin recargar, conservar y podar a 20 |
| RF-09 Acceso | `auth/LOGIN` devuelve un token Bearer (8 h, configurable); en BD solo se guarda su hash SHA-256 |
| RNF-01 API desacoplada | `backend/` es una API JSON; `frontend/` solo habla con ella por `fetch` |
| RNF-02 Debian 11 + Apache + MariaDB | PHP 7.4 con las extensiones de serie (no necesita `mbstring`). Sin reglas de Apache; funciona a cualquier nivel del DocumentRoot. El POD cabe en los límites por defecto de PHP |
| RNF-03 Solo se editan ficheros de configuración | `backend/config/config.php` y `frontend/config.js`. Las claves nuevas de cada entrega tienen valores por defecto: un `config.php` anterior sigue valiendo |
| RNF-04 Instalador | `instalar.sh`; sobre una instalación anterior **actualiza sin perder datos** (probado de E1 a E2, de E2 a E3 y de E3 a E4) |
| RNF-05 Datos anonimizados | `--demo` carga el inventario (47 despachos) y un POD de ejemplo (96 docentes «Docente 001»…, 433 filas) |
| RNF-06 Responsive y errores legibles | Bootstrap 5; errores con mensaje y por campo; el informe del POD se descarga en CSV |
| RNF-08 Parámetros en configuración | E1: capacidad, tipologías, tipos de ocupante, paginación, CORS y token. E2: curso por defecto, máximos de horas, límites del fichero y **alias de las columnas del POD**. E3: **reglas de mayoría y desempate** y categorías «investigador». E4: **prioridad, invitados, política por defecto, departamentos aparte, centro de cada departamento** y número de escenarios |

Lo que cambia en cada entrega está en [CHANGELOG.md](CHANGELOG.md).

## Estructura

```
instalar.sh            Instalador / actualizador
empaquetar.sh          Genera dist/podspace-<entrega>-<versión>.zip
backend/               API REST en PHP (sin frameworks)
  index.php            Único punto de entrada: ?controlador=…&action=…
  config/              config.ejemplo.php (plantilla) → config.php (lo genera el instalador)
  nucleo/              Petición, respuesta, BD, autenticación, validador, CRUD genérico,
                       ImportadorPod (lectura, validación, conciliación y carga del POD), Texto,
                       Mayoria (RF-04), Ocupacion (RF-05), Asignacion (RF-06) y Escenarios (RF-07)
  controladores/       Un controlador por entidad
  sql/migraciones/     001_e1_inventario.sql … 004_e4_asignacion.sql
  bin/                 Scripts de consola: migrar, crear_usuario, cargar_demo
  datos/               Datos de demostración anonimizados (inventario y POD)
  tests/               Pruebas unitarias y de integración (PHPUnit 9)
frontend/              HTML + CSS + JS sin frameworks, Bootstrap 5 local
  config.js            URL de la API y MODO_DEMO
  plantillas/          Plantilla del POD y ficheros de ejemplo (uno de ellos con errores)
  js/api.js            Cliente de la API (token, errores, tiempo de espera)
  js/pod.js            Lectura y validación del POD en el navegador (vista previa y modo demo)
  js/mayoria.js        Cálculo de la mayoría docente en el navegador (modo demo; idéntico al PHP)
  js/asignacion.js     Motor de asignación en el navegador (modo demo; idéntico al PHP)
  js/mock/             Servidor simulado para MODO_DEMO
  js/vistas/           Una vista por pantalla
  tests/               Pruebas unitarias (Jest)
docs/                  Manuales, referencia de la API, formato del POD, reglas de mayoría y de asignación
```

## Puesta en marcha rápida

**Ver el frontend sin instalar nada** (datos simulados): ponga `MODO_DEMO: true` en `frontend/config.js` y sirva la carpeta `frontend/` con cualquier servidor web (por ejemplo `cd frontend && php -S localhost:8000`). Usuario `demo`, contraseña `demo1234`. En *Asignación* se calcula el reparto de despachos y en *Informes* están la ocupación y la mayoría docente. En «Carga del POD», los botones *Probar con el POD de ejemplo* y *Probar con un POD con errores* enseñan el asistente completo.

**Instalar o actualizar en Debian 11** (detalles en [docs/manual_instalacion.md](docs/manual_instalacion.md)):

```bash
sudo apt install apache2 mariadb-server php libapache2-mod-php php-mysql
unzip podspace-e4-4.0.0.zip && cd podspace-e4-4.0.0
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
- **92 pruebas de la API** (3347 aserciones), todas en verde: 24 de la E1, 19 de la E2, 28 de la E3 y 21 de la E4. Entre las de la E4:
  - casos de referencia del motor: prioridad con escasez, empates de categoría, invitados con y sin tutorías, capacidad y puestos fijos, varios centros y departamentos, departamentos aparte, agrupación, mantener puestos, determinismo y prioridad configurable;
  - invariantes con escasez en cuatro variantes de política: un puesto por docente, siempre en su centro, capacidad y prioridad respetadas;
  - sobre los datos demo y por la API, con las cuatro políticas:
    - ninguna regla violada y el desajuste con la mayoría no empeora;
    - resultado determinista, y la ocupación real no cambia;
    - vuelta exacta al escenario anterior y aviso de desactualizado;
    - conservar, podar y borrar escenarios.
- **79 pruebas del frontend**, todas en verde: 26 de la E1, 18 de la E2, 19 de la E3 y 16 de la E4. Incluyen los mismos casos del motor en JS y los escenarios en modo demo.
- Paridad PHP ↔ JS del motor sobre los datos demo con cinco combinaciones de parámetros, y API ↔ modo demo en 29 peticiones de la E4: misma respuesta.
- Recorrido en navegador en modo real (también sobre Apache tras actualizar) y en modo demo, a 390, 1200 y 1366 px, sin errores en consola: calcular, cambiar de política, volver dos veces al anterior, conservar, filtrar y ver por despacho.
- Actualización real de una instalación E3 a E4 conservando los datos. Compatibilidad con PHP 7.4 comprobada con PHPCompatibility.

## Documentación

- [CHANGELOG.md](CHANGELOG.md) — cambios de cada entrega
- [docs/manual_instalacion.md](docs/manual_instalacion.md) — instalación, actualización, desinstalación
- [docs/manual_usuario.md](docs/manual_usuario.md) — uso de la aplicación
- [docs/formato_pod.md](docs/formato_pod.md) — plantilla de carga del POD y reglas de validación
- [docs/mayoria_docente.md](docs/mayoria_docente.md) — mayoría docente, desempates, clases de ocupación y desajustes
- [docs/asignacion_despachos.md](docs/asignacion_despachos.md) — motor de asignación, políticas, prioridad y escenarios
- [docs/api.md](docs/api.md) — referencia de la API
- [docs/adaptacion_esqueleto.md](docs/adaptacion_esqueleto.md) — qué cambiar para encajar en el esqueleto del cliente

JAST Software · ET4 · versión 4.0.0
