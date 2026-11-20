# PODSpace · Formato del POD para la carga (E2)

El POD se carga desde un **CSV**, la exportación estándar de cualquier hoja de cálculo. Cada fila es **un docente impartiendo una asignatura (y un grupo) con unas horas**. PODSpace no se conecta a e-POD ni necesita sus credenciales: basta con exportar el POD con estas columnas (plan de respuesta PR1).

Plantilla: `frontend/plantillas/plantilla_pod.csv`. Ejemplos: `pod_ejemplo.csv` (POD completo de demostración) y `pod_ejemplo_con_errores.csv` (con incidencias, para ver el informe y la conciliación).

## Columnas

| Columna | Obligatoria | Ejemplo | Notas |
|---|---|---|---|
| Curso académico | — | `2026/27` | Si no viene en el fichero, se indica en el asistente. Las filas de otro curso se rechazan |
| Identificador del docente | **Sí** | `D0001`, `12345678Z` | NIF o código interno. Letras sin tilde, números, `.` `-` `_` `/`. Se pasa a mayúsculas. Identifica al docente entre cargas |
| Docente | **Sí** | `Pérez Gil, Ana` | Nombre completo |
| Correo | — | `ana@uvigo.es` | Si no es válido, se carga la fila sin él (aviso) |
| Categoría | **Sí** | `TU` o `Profesor/a Titular de Universidad` | Código o nombre de la categoría |
| Departamento | **Sí** | `Informática` | Código o nombre |
| Titulación | **Sí** | `Grado en Ingeniería Informática` | Código o nombre |
| Centro | — | `ESEI` | Código o nombre de un centro del **inventario**. Si no está, la titulación queda sin centro o se asigna a mano |
| Código de asignatura | **Sí** | `GII-101` | Único en toda la universidad |
| Asignatura | — | `Programación I` | Nombre |
| Grupo | — | `T1`, `P2` | Distingue varias filas del mismo docente en la misma asignatura |
| Horas | **Sí** | `45`, `22,5` | Mayor que 0 y como mucho `censo.horas_maximas_fila` (300). Decimales con coma o punto |

### Nombres de columna admitidos

La cabecera se compara **sin tildes, mayúsculas ni signos**: «Horas lectivas», «HORAS_LECTIVAS» y «horas lectivas» son lo mismo. Cada columna admite varios nombres, por ejemplo:

- Identificador: `NIF`, `DNI`, `id_docente`, `codigo_docente`…
- Docente: `Profesor/a`, `nombre_docente`, `apellidos y nombre`…
- Titulación: `grado`, `plan de estudios`…
- Horas: `horas lectivas`, `horas impartidas`…

La lista completa está en `config.php`, en `pod.columnas`. **Si el POD de un curso trae otra cabecera**, se añade allí sin tocar código, o se asigna a mano en el primer paso del asistente. Las columnas que no se reconocen se ignoran y el informe las enumera.

## Formato del fichero

- **Codificación:** UTF-8 (con o sin BOM), Windows-1252 (lo que guarda Excel en Windows) o UTF-16 (el «Texto Unicode» de Excel). Se detecta sola.
- **Separador:** punto y coma, coma, tabulador o barra vertical. Se detecta en la cabecera.
- **Comillas:** los campos con separadores o saltos de línea van entre comillas dobles (`"Pérez, Ana"`).
- **Límites:** `pod.max_bytes` (5 MB) y `pod.max_filas` (50 000), dentro de lo que permite PHP en Debian por defecto (`post_max_size` 8M). Un POD de 20 000 filas se valida en menos de un segundo.

## Qué se valida

**Se rechaza la fila (error)** y el informe dice fila, campo, valor y motivo cuando:

- falta un dato obligatorio;
- un texto supera su longitud;
- el identificador o el código de asignatura tienen caracteres no válidos;
- las horas no son un número mayor que 0 o superan el máximo;
- la fila es de otro curso;
- la fila tiene un número de columnas distinto de la cabecera;
- la fila está **duplicada** (mismo docente, asignatura y grupo que otra anterior).

**Se carga con aviso** cuando:

- el mismo docente aparece con otro nombre, categoría o departamento (manda la primera fila);
- la misma asignatura aparece en otra titulación, o la misma titulación con otro centro;
- el correo no es válido;
- un docente suma más horas de `censo.horas_maximas_docente` (450).

**Se rechaza el fichero entero** cuando está vacío, no es texto, es demasiado grande, no tiene filas de datos o le faltan columnas obligatorias (en ese caso se pueden asignar a mano).

## Conciliación

Antes de guardar, PODSpace compara el fichero con lo que ya hay en la base de datos y propone una decisión para cada caso:

| Caso | Opciones | Propuesta |
|---|---|---|
| Categoría, departamento o titulación que no existe | **Crear** con un código propuesto (siglas: «Ingeniería de Sistemas y Automática» → `ISA`) o **asignar** a uno existente | Asignar si hay uno con un parecido de al menos el 85 % («Dpto. de Informática» → Informática); si no, crear |
| Centro que no está en el inventario | **Dejar sin centro** o **asignar** a un centro | Asignar si es muy parecido; si no, dejar sin centro |
| Docente que ya está en el censo con otro nombre, correo, categoría o departamento | **Actualizar** con el POD o **conservar** lo del censo | Actualizar |
| Titulación a la que el POD asigna otro centro | Actualizar o conservar | Actualizar |

También se elige el **modo de carga**:

- **Sustituir** todo el POD del curso. Es lo normal con el POD completo. El asistente avisa de cuántos docentes se quedarían sin horas.
- **Actualizar** solo los docentes del fichero. Sirve para un POD parcial, por ejemplo el de un departamento.

Las asignaturas se crean o se actualizan (nombre y titulación) según el POD. Los docentes que dejan de aparecer no se borran: siguen en el censo, sin horas en ese curso.
