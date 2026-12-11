# Cambios

## 5.0.0 · ajustes de despliegue (11/12/2026)

- **Vercel:** `vercel.json` y `api/index.php` para el runtime `vercel-php`; sin `config.php`, la API toma la conexión de las variables `PODSPACE_BD_*`.
- **Códigos nulos de DBUNI:** los centros, edificios o catálogos sin código ya no se muestran como «null · …» en filtros y etiquetas (`ui.unir`).
- **Manual de instalación:** instalación en Windows, DBUNI y Vercel; el paquete de ejemplo es el de la E5.
- Pruebas nuevas: configuración por variables de entorno (PHPUnit) y `ui.unir` (Jest).

## 5.0.0 · E5 — Tablas resumen, comparador de escenarios y cierre (11/12/2026)

### Nuevo

**Tablas resumen de despachos (RF-08)**
- Para cada escenario, **despachos necesarios frente a disponibles por centro**:
  - puestos: demanda, disponibles para el reparto, balance y déficit;
  - despachos: **necesarios** (los mínimos del centro que dan puesto a toda su demanda, empezando por los que más puestos tienen para repartir), disponibles, ocupados y vacíos;
  - ocupación de los puestos que se reparten, y fila de total.
- **Resumen por edificio:** despachos, ocupados, vacíos, puestos, asignados, libres, fijos y ocupación.
- En *Asignación*, pestaña nueva **Necesarios / disponibles** junto a «Por profesor» y «Por despacho».

**Comparador de escenarios (RF-08)**
- Página nueva **Comparar** (menú y botón *Comparar* en cada escenario): se eligen de 2 a 4 escenarios del historial; el primero (A) es la base.
- **Indicadores lado a lado** con la diferencia respecto a A: flecha, número y «mejor»/«peor» según el indicador (no solo color).
- **Necesarios frente a disponibles por centro** en cada escenario.
- **Docentes con resultado distinto** entre escenarios, con su resultado y puesto en cada uno; búsqueda, «mostrar también los que no cambian» y paginación (se cargan al abrir la comparación, no antes).
- Avisos si se comparan escenarios de cursos distintos o desactualizados. La URL guarda la selección (`#/comparador?ids=…`).

**Exportación en CSV y PDF (RF-08)**
- De un escenario (*Más → Exportar informe*) y de una comparación (botones *CSV* y *PDF*).
- CSV en UTF-8 con BOM y `;`, que Excel abre directamente; los textos que empiezan por `=`, `+`, `-` o `@` se neutralizan para que no se ejecuten como fórmulas.
- PDF A4 apaisado con **FPDF 1.9** (licencia libre, incluida en `backend/lib/fpdf`; no hace falta Composer ni extensiones nuevas). Cabecera, pie con fecha y página, y tablas que se ajustan al ancho y repiten la cabecera en cada página.
- En el modo demo el «PDF» es el mismo informe en HTML, que se abre para imprimir o guardar como PDF desde el navegador.

**API**
- `escenario`: acciones nuevas `TABLAS`, `COMPARAR`, `COMPARAR_DOCENTES` y `EXPORTAR` (devuelve el fichero con `Content-Disposition`; los errores siguen llegando en JSON). Ver [docs/api.md](docs/api.md).
- **Sin migraciones:** todo se calcula a partir de lo que ya guarda cada escenario. El esquema sigue en la versión 4.

**Pruebas**
- **PHPUnit 22 nuevas:** 8 unitarias del comparador y la exportación, y 14 de la API sobre los datos demo (tablas que cuadran con el resultado, diferencias, docentes distintos, validaciones, CSV y PDF, que exportar no cambia datos y que hace falta sesión).
- **Jest 15 nuevas:** mismos casos del comparador en JS, las acciones nuevas en modo demo y que la interfaz no muestra un número de entrega fijo.
- Paridad PHP ↔ JS del comparador y del CSV, y API ↔ modo demo en 25 peticiones: mismas respuestas y mismo CSV byte a byte.

### Cambios en lo que ya había

- **Corregido:** la pantalla de acceso decía «Entrega 1». Ahora muestra la versión que informa la API (`JAST Software · PODSpace 5.0.0`), así que no vuelve a quedarse desfasada.
- El CSV por profesor de la E4 se sustituye por el informe completo del escenario (incluye la misma lista por docente).
- `bin/migrar.php` ya no intenta crear `version_esquema` si existe: con el esquema al día funciona con un usuario de BD sin permiso `CREATE`. Nuevo `bin/crear_bd.php` (crea la BD de `config.php` si no existe) y `bin/ver_bd.php` (muestra a qué bases y tablas llega el usuario configurado).
- Versión 5.0.0, entrega E5, esquema 4.

### Actualizar desde la E4

`sudo ./instalar.sh` con las mismas carpetas que la E4. No hay migraciones: los datos, los usuarios, los escenarios guardados y `config.php` quedan como estaban, y los escenarios de la E4 se pueden comparar y exportar.

## 4.0.0 · E4 — Asignación de despachos por políticas (04/12/2026)

### Nuevo

**Motor de asignación (RF-06)** — reglas en [docs/asignacion_despachos.md](docs/asignacion_despachos.md)
- Propone un despacho para cada profesor. Funciona por reglas, sin optimización ni dependencias externas, y es determinista.
- **Políticas:**
  - **por titulación:** el docente va al centro de su mayoría docente (E3) y se agrupa con su titulación;
  - **por departamento:** va al centro de su departamento.

  Con la política por titulación, los **departamentos marcados aparte** (p. ej. Matemáticas) se reparten por departamento.
- **Prioridad:**
  - por niveles: Catedráticos (CU, CEU) > Titulares (TU, TEU) > resto del profesorado > Investigadores (INV), configurable en `config.php` → `asignacion.prioridad`;
  - a igual nivel, más horas en el POD; después, identificador.
- **Exclusión de invitados sin tutorías.** Campo nuevo `docente.tutorias`, en el formulario y la ficha del docente, con filtro en el censo.
- **Capacidad:** nunca se supera.
- **Puestos que no se tocan:** reservados y ocupados por personas a las que no afecta el reparto.
- **Elección del puesto:**
  - si se elige «mantener», el docente sigue en su puesto actual cuando ya está en su centro;
  - si no, va al despacho con más compañeros de su grupo; después, al despacho más pequeño.
- **Resumen:**
  - por centro: demanda, puestos, asignados, sin plaza, libres y balance;
  - por nivel de prioridad;
  - **desajuste con la mayoría docente antes y después.** En la demo, por titulación, pasa de 52 a 23: el criterio de éxito del plan («no empeora»).

**Escenarios (RF-07)**
- Cada cálculo se guarda con una **fotografía completa**. Un escenario anterior se recupera exactamente igual aunque cambien los datos, con aviso de «desactualizado».
- Página *Asignación*:
  - selector de política, departamentos aparte, «mantener puestos» y nombre del escenario;
  - indicadores, tablas por centro y por prioridad;
  - resultado **por profesor** y **por despacho**, con filtros;
  - **cambio de política sin recargar** y **Volver al anterior**;
  - historial de escenarios;
  - **conservar** (no se borran solos; se guardan los últimos 20 sin conservar), renombrar con notas, exportar CSV y borrar.
- API `asignacion` (`REGLAS`, `CALCULAR`) y `escenario` (`SEARCH`, `SEARCH_BY`, `SHOWCURRENT`, `DOCENTES`, `DESPACHOS`, `EDIT`, `DELETE`).
- Accesible: el resultado de cada docente y de cada puesto lleva icono y texto, no solo color.

**Datos, modo demo y pruebas**
- Migración `004_e4_asignacion.sql`: solo añade `docente.tutorias` (1 por defecto) y la tabla `escenario`.
- Demo: cuatro invitados sin tutorías (D0002, D0060, D0090, D0095).
- Modo demo con el mismo motor (`js/asignacion.js`). Se ha comparado con el PHP sobre los datos demo y con la API petición a petición: mismas respuestas.
- Pruebas nuevas:
  - **PHPUnit 21:** 11 casos de referencia e invariantes del motor y 10 de la API sobre los datos demo;
  - **Jest 16.**

### Cambios en lo que ya había

- Menú **Asignación**.
- **Corregido:** si se cambiaba de página mientras la anterior seguía cargando, su resultado podía pintarse encima de la página nueva (por ejemplo, el inicio sobre otra vista). Ahora cada vista pinta en su propio contenedor.
- Versión 4.0.0, entrega E4, esquema 4. El modo demo guarda sus datos con una clave nueva (`podspace-demo-v4`).

### Actualizar desde la E3

`sudo ./instalar.sh` con las mismas carpetas que la E3.
- Probado sobre una instalación real de la E3 (Apache) con datos añadidos a mano. Recuentos y sumas de control de puestos, docentes y docencia salieron idénticos, el informe de ocupación también, y `config.php` se conservó.
- Después de actualizar, marque «Tutorías: No» en los invitados que no las tengan.


## 3.0.0 · E3 — Mayoría docente y ocupación actual (27/11/2026)

### Nuevo

**Mayoría docente (RF-04)**
- Para cada docente con POD:
  - **titulación mayoritaria**: la de más horas;
  - **centro de adscripción**: el centro con más horas sumando todas sus titulaciones, o, si se configura, el de la titulación mayoritaria;
  - desglose de horas y % por titulación y por centro.
- **Desempates documentados y configurables** (`config.php` → `mayoria`):
  - titulación: centro del despacho, centro con más horas, más asignaturas, código;
  - centro: centro del despacho, centro de la titulación, código.
- Cálculo en céntimos de hora (sin errores de redondeo) y determinista. Cada resultado dice si hubo empate y qué regla lo resolvió.
- **Población docente por centro**: adscritos, horas, docentes que imparten en el centro, empates, reparto por categoría y titulación, puestos y balance.
- Pantalla *Informes → Mayoría docente* (filtros por centro, titulación, departamento, categoría, empate y «titulación de otro centro»). Recuadro de mayoría en la ficha del docente, con su despacho actual.
- API `mayoria`: `SEARCH`, `SEARCH_BY`, `SHOWCURRENT`, `CENTROS`, `REGLAS`. `docente/SHOWCURRENT` añade `mayoria` y `puestos`.
- Reglas y casos de referencia en [docs/mayoria_docente.md](docs/mayoria_docente.md).

**Informe de ocupación actual (RF-05)**
- Cada puesto se clasifica como **docente con POD**, **investigador/a**, **sin POD**, **reservado** o **libre**.
- **Desajustes**:
  - ocupante no vinculado al censo;
  - docente fuera de su centro de adscripción;
  - docente con varios puestos;
  - docente con POD sin despacho.
- Filtros: curso, centro, edificio, titulación (mayoritaria), estado del despacho (libre/parcial/completo), clase, «solo con desajustes» y búsqueda.
- Panel con indicadores y tablas por centro y por edificio. Cada centro muestra sus docentes con POD adscritos, los que no tienen despacho y el balance. Pestañas de despachos, puestos y desajustes, y exportación a CSV.
- **Totales coherentes con el detalle**: todo sale de la misma lista filtrada. La fila *Total* coincide con los indicadores.
- **Accesible**: cada clase tiene icono, texto y trama propios (no solo color). Las barras tienen descripción textual y los recuentos van también en columnas.
- API `ocupacion`: `RESUMEN`, `DESPACHOS`, `PUESTOS`, `DESAJUSTES`, `VINCULAR`. `despacho/OCUPACION` añade la clase, el vínculo y los desajustes de cada puesto.

**Vínculo puesto–docente**
- `puesto.docente_id` (opcional): con docente, el nombre y el tipo de ocupante salen del censo. Desplegable «Docente del censo» en el formulario del puesto.
- *Vincular ocupantes* une los ocupantes cuyo nombre o identificador coincide con un único docente, sin tildes ni mayúsculas. Los ambiguos no se tocan.

**Datos y pruebas**
- Migración `003_e3_ocupacion.sql`: solo añade `puesto.docente_id` (clave ajena `ON DELETE SET NULL`) y vincula las coincidencias exactas.
- Datos demo con ocupantes coherentes con el censo y desajustes intencionados: 2 no vinculados, 5 fuera de su centro, 2 varios puestos y 51 docentes sin despacho. `bin/cargar_demo.php` vincula al terminar.
- Pruebas nuevas:
  - PHPUnit 28: 12 casos de referencia de la mayoría (empates de cada regla, una titulación, sin horas, varios centros, modo titulación, titulación sin centro, totales exactos al céntimo) y 16 de la API (resumen = detalle en 11 combinaciones de filtros, vínculo puesto–docente, población por centro, horas = censo);
  - Jest 19: los mismos casos de referencia en JS y el modo demo.
- El modo demo incluye todo lo de la E3, comparado con la API real petición a petición: mismas respuestas.

### Cambios en lo que ya había

- Menú **Informes** (Ocupación de despachos, Mayoría docente). Entre 1200 y 1500 px los iconos del menú se ocultan para que quepa en una línea.
- El inicio añade el bloque «Ocupación actual».
- Vista CRUD genérica: opciones `soloLectura`, `accionLista`, `botones`, `antesDeTabla`, `alCargar`, `clave` y `textoVacio`. `Controlador::paginarLista()` pagina y ordena listas calculadas con las mismas reglas que el CRUD.
- **Corregido:** los textos solo para lector de pantalla dentro de una tabla con scroll horizontal ensanchaban la página en el móvil (`.table-responsive { position: relative }`).
- Versión 3.0.0, entrega E3, esquema 3. El modo demo guarda sus datos con una clave nueva (`podspace-demo-v3`): los datos de la demo E2 del navegador se regeneran.

### Actualizar desde la E2

`sudo ./instalar.sh` con las mismas carpetas que la E2. Probado sobre una instalación real de la E2 (Apache) con datos añadidos a mano. Recuentos, puestos y docencia se mantuvieron idénticos (comprobado con sumas de control), `config.php` se conservó y un ocupante escrito en minúsculas quedó vinculado a su docente.


## 2.0.0 · E2 — Ingesta del POD y censo docente (20/11/2026)

### Nuevo

**Carga del POD (RF-02)**
- Asistente de cuatro pasos: fichero y columnas → validación → conciliación → resultado.
- Lee CSV en UTF-8 (con o sin BOM), Windows-1252 (Excel) y UTF-16. El separador (`;` `,` tabulador `|`) se detecta solo, y respeta comillas y saltos de línea dentro de los campos.
- Mapeo de columnas configurable (`config.php` → `pod.columnas`, con alias como «NIF» o «Plan de estudios») y asignable a mano en el asistente, con vista previa antes de subir el fichero.
- Informe de inconsistencias con fila, campo, valor, motivo y nivel. Los errores rechazan la fila; los avisos la cargan. Se puede filtrar y descargar en CSV.
- Conciliación con propuestas automáticas: valores de catálogo nuevos (crear o asignar a uno parecido, como «Dpto. de Informática» → Informática), centros que no están en el inventario y docentes con datos distintos (actualizar o conservar).
- Dos modos de carga: **sustituir** todo el POD del curso o **actualizar** solo los docentes del fichero (POD parcial). El asistente avisa de quién se quedaría sin horas.
- Carga transaccional (todo o nada). La conciliación se recalcula al aplicar.
- Historial de cargas con su informe; una carga validada se puede retomar o descartar.
- API: `importacion/PLANTILLA`, `VALIDAR`, `APLICAR`, `DESCARTAR`, `SEARCH`, `SEARCH_BY` y `SHOWCURRENT`. El fichero va como JSON en base64 o en `multipart/form-data`.

**Censo docente (RF-03)**
- Entidades nuevas con CRUD completo (`ADD`, `EDIT`, `DELETE`, `SEARCH`, `SEARCH_BY`, `SHOWCURRENT`): docente, departamento, categoría, titulación (con su centro del inventario), asignatura y docencia (horas por docente, asignatura, grupo y curso académico).
- Visor de docentes filtrable por curso, departamento, categoría, titulación y «con/sin POD», con búsqueda y ordenación por horas.
- Ficha del docente con horas por titulación (y su peso) y la docencia del POD, editable a mano.
- `censo/RESUMEN` y `censo/CURSOS`. El inicio muestra el censo del curso: docentes con y sin POD, horas, horas por titulación y docentes por categoría.
- Varios cursos académicos conviven; por defecto se muestra el último con POD.

**Datos y pruebas**
- Migración `002_e2_censo.sql`. Solo añade tablas, y carga 10 categorías habituales (CU, TU, PCD…).
- POD de demostración anonimizado (96 docentes, 433 filas, 16 927,5 h), coherente con los centros de la demo de la E1. Se suman la plantilla del POD y un POD de ejemplo con errores para enseñar el informe y la conciliación.
- `bin/cargar_demo.php` carga también el POD (opción `--sin-pod` para no hacerlo).
- El modo demo del frontend incluye todo lo de la E2 (servidor simulado con las mismas reglas y mensajes).
- Pruebas nuevas:
  - PHPUnit: 19, que incluyen el criterio de éxito «las horas por docente coinciden con el fichero», formatos cambiantes, una tabla de 20 000 filas y el funcionamiento sin mbstring.
  - Jest: 18, con el lector del POD en JS y el modo demo.
- Documentación: [docs/formato_pod.md](docs/formato_pod.md) y secciones de la E2 en la API, el manual de usuario y el de instalación.

### Cambios en lo que ya había (E1)

- **Corregido:** la validación usaba `mb_strlen` y `mb_strtoupper`, y `php-mbstring` no se instala en Debian 11 con `apt install php`. Una instalación limpia habría dado error 500 al guardar. Ahora usa `nucleo/Texto.php`, que funciona con o sin mbstring.
- La configuración que falta en `config.php` se completa con `config.ejemplo.php`: al actualizar se conserva el `config.php` de la E1 y las claves nuevas toman su valor por defecto.
- Un centro ya no se puede borrar si alguna titulación lo usa.
- `ErrorApi` admite datos extra en la respuesta (la cabecera leída cuando faltan columnas del POD).
- `ControladorCrud` tiene un nuevo tipo de filtro `cond` (condición SQL propia, p. ej. «imparte en la titulación X»).
- El cliente JS admite un tiempo de espera por llamada (la carga del POD usa 3 minutos).
- Menú: Docentes, Carga del POD y Catálogos. El menú se recoge por debajo de 1200 px y el nombre de usuario largo se recorta.
- `instalar.sh` comprueba también la extensión `iconv`. `empaquetar.sh` nombra el zip según la entrega (`podspace-e2-2.0.0.zip`).
- Versión 2.0.0, entrega E2, esquema 2.

### Actualizar desde la E1

`sudo ./instalar.sh` con las mismas carpetas que la E1. Conserva datos, usuarios y configuración, y aplica solo la migración 002. Probado sobre una instalación real de la E1 con datos añadidos a mano.

## 1.0.0 · E1 — Inventario de espacios físicos (13/11/2026)

Primera entrega:
- inventario de centros, edificios, plantas y despachos;
- ocupación física por puestos;
- acceso con token Bearer;
- instalador para Debian 11, modo demo y pruebas (PHPUnit y Jest).
