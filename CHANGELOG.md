# Cambios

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
