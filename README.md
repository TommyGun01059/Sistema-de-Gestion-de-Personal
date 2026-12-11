# PODSpace · Entrega 5 (E5) — Tablas resumen, comparador de escenarios y cierre

PODSpace gestiona los despachos del profesorado según el POD. Esta versión es la final y acumula las cinco entregas:

- **E1 · Inventario de espacios físicos.** Centros, edificios, plantas y despachos (con capacidad y tipología), la **ocupación física** de cada despacho puesto a puesto y el **acceso con token**.
- **E2 · Ingesta del POD y censo docente.** Carga del POD desde un CSV con un **asistente de cuatro pasos**: fichero y columnas, **informe de inconsistencias**, **conciliación** y resultado. Incluye el **censo del profesorado**, consultable y filtrable, con sus horas lectivas por titulación.
- **E3 · Mayoría docente y ocupación actual.** La **titulación y el centro** en los que cada docente imparte más horas, con **reglas de desempate documentadas y configurables**, y la **población docente por centro**. El **informe de ocupación** de los despachos distingue docentes con POD, investigadores, personal sin POD, reservados y libres, y señala los **desajustes**.
- **E4 · Asignación de despachos por políticas.** Un **motor por reglas** propone un despacho para cada profesor:
  - **política por titulación** (centro de su mayoría docente) o **por departamento**, con departamentos que se reparten aparte, como Matemáticas;
  - prioridad **Catedráticos > Titulares > resto > Investigadores**;
  - **exclusión de invitados sin tutorías** y respeto de la **capacidad**.

  Cada cálculo es un **escenario**: se puede cambiar de política sin recargar, **volver exactamente al anterior** y **conservar** los que interesen.
- **E5 · Tablas resumen, comparador y exportación.** Para cada escenario, **despachos necesarios frente a disponibles** por centro y resumen por edificio. El **comparador** pone de 2 a 4 escenarios lado a lado, con la diferencia de cada indicador respecto al primero y los docentes cuyo resultado cambia. Escenarios y comparaciones se **exportan en CSV y PDF**.

| Requisito | Cómo se cumple |
|---|---|
| RF-01 Inventario (E1) | CRUD de centro, edificio, planta y despacho con `ADD`, `EDIT`, `DELETE`, `SEARCH_BY`, `SEARCH` (paginada) y `SHOWCURRENT` |
| RF-02 Ingesta del POD (E2) | `importacion/VALIDAR` → `APLICAR`. Detecta la codificación y el separador, asigna columnas (configurable o a mano), informa de cada fila rechazada (fila, campo, valor, motivo), concilia con el censo y aplica todo en una sola transacción |
| RF-03 Censo docente (E2) | CRUD de docente, departamento, categoría, titulación, asignatura y docencia. Visor filtrable por curso, departamento, categoría, titulación y «con/sin POD», y ficha con las horas por titulación y asignatura |
| RF-04 Mayoría docente (E3) | `mayoria/SEARCH_BY`, `SHOWCURRENT`, `CENTROS` y `REGLAS`. Titulación y centro por horas (al céntimo), desglose por titulación y centro, desempates en `config.php` → `mayoria` ([docs/mayoria_docente.md](docs/mayoria_docente.md)), censo por centro con balance de puestos |
| RF-05 Ocupación actual (E3) | `ocupacion/RESUMEN`, `DESPACHOS`, `PUESTOS`, `DESAJUSTES` y `VINCULAR`. Filtros por centro, edificio, titulación, estado y clase. Panel por centro y edificio. Totales que cuadran con el detalle (probado con tolerancia cero). Accesible: icono, texto y trama, no solo color |
| RF-06 Asignación por políticas (E4) | `asignacion/CALCULAR`: motor determinista sin dependencias ([docs/asignacion_despachos.md](docs/asignacion_despachos.md)). Prioridad configurable, invitados sin tutorías excluidos (`docente.tutorias`), cada docente en su centro, nunca por encima de la capacidad. Probado: ninguna regla violada con escasez, empates y varios departamentos; el desajuste con la mayoría no empeora (52 → 23 en la demo) |
| RF-07 Escenarios (E4) | `escenario/SEARCH`, `SHOWCURRENT`, `DOCENTES`, `DESPACHOS`, `EDIT` y `DELETE`. Fotografía completa de cada cálculo (recuperación exacta aunque cambien los datos, con aviso de desactualizado), «Volver al anterior» sin recargar, conservar y podar a 20 |
| RF-08 Tablas resumen, comparador y exportación (E5) | `escenario/TABLAS`, `COMPARAR`, `COMPARAR_DOCENTES` y `EXPORTAR` (CSV y PDF con FPDF incluido). Sin tablas nuevas: todo sale de la fotografía de cada escenario. Página *Comparar* y pestaña *Necesarios / disponibles*. Diferencias con flecha y texto, no solo color |
| RF-09 Acceso | `auth/LOGIN` devuelve un token Bearer (8 h, configurable); en BD solo se guarda su hash SHA-256 |
| RNF-01 API desacoplada | `backend/` es una API JSON; `frontend/` solo habla con ella por `fetch` |
| RNF-02 Debian 11 + Apache + MariaDB | PHP 7.4 con las extensiones de serie (no necesita `mbstring`). Sin reglas de Apache; funciona a cualquier nivel del DocumentRoot. El POD cabe en los límites por defecto de PHP |
| RNF-03 Solo se editan ficheros de configuración | `backend/config/config.php` y `frontend/config.js`. Las claves nuevas de cada entrega tienen valores por defecto: un `config.php` anterior sigue valiendo |
| RNF-04 Instalador | `instalar.sh`; sobre una instalación anterior **actualiza sin perder datos** (probado de E1 a E2, de E2 a E3, de E3 a E4 y de E4 a E5) |
| RNF-05 Datos anonimizados | `--demo` carga el inventario (47 despachos) y un POD de ejemplo (96 docentes «Docente 001»…, 433 filas) |
| RNF-06 Responsive y errores legibles | Bootstrap 5; errores con mensaje y por campo; el informe del POD se descarga en CSV |
| RNF-07 Rendimiento | Con los datos demo, `COMPARAR` de 4 escenarios responde en unos 10 ms y el PDF de la comparación se genera en unos 12 ms; los docentes comparados se paginan y se cargan al abrir la comparación |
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
                       Mayoria (RF-04), Ocupacion (RF-05), Asignacion (RF-06), Escenarios (RF-07),
                       Comparador, Exportador e InformePdf (RF-08)
  lib/fpdf/            FPDF 1.9 para los PDF (licencia libre)
  controladores/       Un controlador por entidad
  sql/migraciones/     001_e1_inventario.sql … 004_e4_asignacion.sql
  bin/                 Scripts de consola: migrar, crear_usuario, cargar_demo, crear_bd, ver_bd
  datos/               Datos de demostración anonimizados (inventario y POD)
  tests/               Pruebas unitarias y de integración (PHPUnit 9)
frontend/              HTML + CSS + JS sin frameworks, Bootstrap 5 local
  config.js            URL de la API y MODO_DEMO
  plantillas/          Plantilla del POD y ficheros de ejemplo (uno de ellos con errores)
  js/api.js            Cliente de la API (token, errores, tiempo de espera)
  js/pod.js            Lectura y validación del POD en el navegador (vista previa y modo demo)
  js/mayoria.js        Cálculo de la mayoría docente en el navegador (modo demo; idéntico al PHP)
  js/asignacion.js     Motor de asignación en el navegador (modo demo; idéntico al PHP)
  js/comparador.js     Tablas resumen, comparador y CSV en el navegador (modo demo; idéntico al PHP)
  js/mock/             Servidor simulado para MODO_DEMO
  js/vistas/           Una vista por pantalla
  tests/               Pruebas unitarias (Jest)
docs/                  Manuales, referencia de la API, formato del POD, reglas de mayoría y de asignación
```

## Puesta en marcha rápida

**Ver el frontend sin instalar nada** (datos simulados): ponga `MODO_DEMO: true` en `frontend/config.js` y sirva la carpeta `frontend/` con cualquier servidor web (por ejemplo `cd frontend && php -S localhost:8000`). Usuario `demo`, contraseña `demo1234`. En *Asignación* se calcula el reparto de despachos, en *Comparar* se ponen escenarios lado a lado y en *Informes* están la ocupación y la mayoría docente. En «Carga del POD», los botones *Probar con el POD de ejemplo* y *Probar con un POD con errores* enseñan el asistente completo.

**Instalar o actualizar en Debian 11** (detalles en [docs/manual_instalacion.md](docs/manual_instalacion.md)):

```bash
sudo apt install apache2 mariadb-server php libapache2-mod-php php-mysql
unzip podspace-e5-5.0.0.zip && cd podspace-e5-5.0.0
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
- **114 pruebas de la API** (PHPUnit), todas en verde: 24 de la E1, 19 de la E2, 28 de la E3, 21 de la E4 y 22 de la E5. Entre las de la E5:
  - unitarias: despachos necesarios (primero los que más puestos tienen; si no llegan, todos), tablas por centro y edificio, diferencias respecto a la base, docentes distintos (incluido el que falta en un escenario), CSV con fórmulas neutralizadas y PDF válido con acentos;
  - sobre los datos demo y por la API: las tablas cuadran con el resultado del escenario, cada diferencia es valor − base, el recuento de docentes distintos coincide con su lista paginada, validaciones de `ids` y `formato`, CSV y PDF descargables con su nombre, que exportar exige sesión y que nada de la E5 cambia datos.
- **94 pruebas del frontend** (Jest), todas en verde: 26 de la E1, 18 de la E2, 19 de la E3, 16 de la E4 y 15 de la E5. Incluyen los mismos casos del comparador en JS, las acciones nuevas en modo demo y una comprobación de que la interfaz no muestra un número de entrega fijo.
- Paridad PHP ↔ JS (motor, comparador y CSV) sobre los datos demo, y API ↔ modo demo en 25 peticiones de la E5: mismas respuestas y mismo CSV byte a byte.
- Recorrido en navegador en modo real y en modo demo, a 390 y 1366 px, sin errores en consola: calcular, pestaña *Necesarios / disponibles*, exportar CSV y PDF, comparar, buscar y paginar docentes, recargar con la selección en la URL.
- Actualización de una instalación E4 (Apache) a E5 conservando los datos. Compatibilidad con PHP 7.4 comprobada con PHPCompatibility, FPDF incluida.

## Documentación

- [CHANGELOG.md](CHANGELOG.md) — cambios de cada entrega
- [docs/manual_instalacion.md](docs/manual_instalacion.md) — instalación, actualización, desinstalación
- [docs/manual_usuario.md](docs/manual_usuario.md) — uso de la aplicación
- [docs/formato_pod.md](docs/formato_pod.md) — plantilla de carga del POD y reglas de validación
- [docs/mayoria_docente.md](docs/mayoria_docente.md) — mayoría docente, desempates, clases de ocupación y desajustes
- [docs/asignacion_despachos.md](docs/asignacion_despachos.md) — motor de asignación, políticas, prioridad y escenarios
- [docs/api.md](docs/api.md) — referencia de la API
- [docs/adaptacion_esqueleto.md](docs/adaptacion_esqueleto.md) — qué cambiar para encajar en el esqueleto del cliente

JAST Software · ET5 · versión 5.0.0
