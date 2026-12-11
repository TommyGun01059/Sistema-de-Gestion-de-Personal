# Adaptar PODSpace al esqueleto del cliente

Este código se escribió **desde cero imitando el estilo esqueleto** (`controlador` + `action`, acciones `ADD / EDIT / DELETE / SEARCH_BY / SEARCH / SHOWCURRENT`, token Bearer), porque el esqueleto real no estaba disponible. Esta guía indica qué revisar cuando el equipo lo tenga.

## 1. Lo que encaja tal cual

- El reparto en `index.php` → controlador → método `accion<Nombre>` sigue el mismo patrón.
- Las respuestas son JSON con `ok`, `codigo`, `datos` y `mensaje`.
- La lógica de negocio está en los controladores y no depende del transporte. Si el esqueleto trae su propio *router*, solo cambia quién llama a `accionAdd()`, `accionSearch()`, etc.

## 2. Puntos que hay que comparar con el esqueleto

| Aspecto | Aquí | Qué comprobar en el esqueleto |
|---|---|---|
| Nombre del parámetro de acción | `action` (y `controlador`) | Si usa `accion`, `op`… → cambiar en `nucleo/Peticion.php` y `frontend/js/api.js` |
| Formato de respuesta | `{ok, codigo, datos, paginacion?}` / `{ok:false, codigo, mensaje, errores?}` | Si usa otros nombres (`resource`, `code`…) → cambiar `Controlador::ok()`, `ErrorApi::cuerpo()` y `PS.api.llamar` |
| Códigos de respuesta | `<ACCIÓN>_OK` y los de la tabla de `docs/api.md` | Si el esqueleto define un catálogo de códigos, mapearlos en `ErrorApi` |
| Token | Aleatorio, hash SHA-256 en `token_acceso`, 8 h | Si el esqueleto usa JWT u otra tabla → sustituir `nucleo/Autenticacion.php` (interfaz: `iniciarSesion`, `validar`, `cerrarSesion`) |
| Usuarios | Tabla `usuario` propia con rol `responsable` | Usar la tabla de usuarios del esqueleto y borrar la nuestra en la migración |
| Paginación | `pagina`, `tam_pagina`, `orden`, `dir` | Nombres de parámetros (`start`/`size`, `page`…) en `ControladorCrud::listar()` y en las vistas |
| Validación | `nucleo/Validador.php` y `frontend/js/validacion.js` (mismos mensajes) | Si el esqueleto trae validador, migrar las reglas de `reglas()` de cada controlador |
| Acceso a BD | PDO con sentencias preparadas | Si el esqueleto tiene su propia capa de modelo, mover los SQL de `listar()`/`cargar()` |

## 3. Modelo de datos

El modelo de `sql/migraciones/001_e1_inventario.sql` se diseñó para la E1. Hay que contrastarlo con el **modelo de la Fase 0** del documento de planificación:
- **Nombres** de tablas y columnas.
- **`puesto`**: no estaba explícito en la planificación. Es lo que permite la vista de ocupación física.
- **`tipo_ocupante` y `ocupante`** son texto libre.
- **Censo (E2):**
  - `docente` se identifica por `identificador`, el campo que traiga el POD (NIF o código interno). Si el cliente usa otro identificador estable, es el que hay que mapear.
  - `docencia` guarda las horas por docente, asignatura, grupo y **curso académico**, así que varios cursos conviven.
  - `importacion` guarda el historial de cargas con su informe.
  - Las categorías iniciales (CU, TU, PCD…) están en la migración 002; ajústelas a las figuras reales de la universidad.
- **Ocupación (E3):** `puesto.docente_id` (migración 003) une el ocupante con el censo. El texto `ocupante` se conserva para el personal que no está en el censo (PAS, visitantes…). Si el esqueleto tiene una entidad «persona» común, ese es el campo que habría que apuntar a ella.

## 4. Formato del POD (E2)

- No tenemos todavía una exportación oficial del POD del cliente. La plantilla (`frontend/plantillas/plantilla_pod.csv`) y los alias de columnas (`config.php` → `pod.columnas`) están pensados para que una exportación razonable de e-POD entre sin tocar código.
- En cuanto el cliente pase un POD real (aunque sea anonimizado):
  1. cárguelo en el asistente;
  2. añada en `pod.columnas` las cabeceras que no se reconozcan;
  3. revise el informe de inconsistencias.
- Si el POD real trae **una fila por asignatura con varios docentes** en la misma celda, o **créditos en lugar de horas**, hay que adaptar `ImportadorPod::analizar()` (y su réplica en `frontend/js/pod.js`). El resto del flujo no cambia.

## 4 bis. Mayoría docente (E3)

- Las reglas de desempate son una **propuesta nuestra**: `config.php` → `mayoria`, documentadas en [mayoria_docente.md](mayoria_docente.md). Hay que validarlas con el cliente; cambiar el orden o el modo de centro no requiere tocar código.
- Si el cliente usa **créditos** en vez de horas, la mayoría funciona igual: solo cambia la unidad.
- La regla de «investigador» depende de las categorías de `ocupacion.categorias_investigador` (por defecto `INV`). Hay que ajustarla a las figuras reales: contratados predoctorales, posdoctorales…
- El cálculo existe dos veces, en PHP (`nucleo/Mayoria.php`) y en JS (`js/mayoria.js`, solo para el modo demo). Cualquier cambio en las reglas va en los dos, y las pruebas de referencia (`MayoriaTest.php` y `mayoria.test.js`) deben seguir en verde.

## 4 ter. Asignación de despachos (E4)

- **Tutorías:** el plan excluye a los «invitados sin tutorías». El POD no trae ese dato, así que va en la ficha del docente (`docente.tutorias`). Si el cliente lo tiene en otro sistema, se puede añadir como columna opcional del POD.
- **Prioridad:** el plan da «Catedráticos > Titulares > Investigadores». El resto del profesorado va entre titulares e investigadores. Es una propuesta que hay que validar; se cambia en `config.php` → `asignacion.prioridad`.
- **Centro de cada departamento:** se calcula con la mayoría docente. Si el cliente tiene una adscripción oficial, se fija en `asignacion.centro_departamento`.
- **Escenarios:** son propuestas y no mueven a nadie. Aplicar un escenario a la ocupación real queda fuera del alcance del plan; la E5 los compara y los exporta.
- El motor existe dos veces, en PHP (`nucleo/Asignacion.php`) y en JS (`js/asignacion.js`, solo para el modo demo). Cualquier cambio de reglas va en los dos, y `AsignacionTest.php` y `asignacion.test.js` deben seguir en verde.

## 4 quater. Tablas resumen, comparador y exportación (E5)

- **Despachos necesarios:** el plan no define el cálculo. Se toma el mínimo de despachos del centro que dan puesto a toda su demanda, empezando por los que más puestos tienen para repartir. Si el cliente lo entiende de otra forma (por ejemplo, contar despachos completos o por tipología), se cambia en `Comparador::despachosNecesarios` y en `js/comparador.js`, y las pruebas `ComparadorTest.php` y `comparador.test.js` lo comprueban.
- **«Mejor» y «peor»** en el comparador salen del sentido de cada indicador (`Comparador::INDICADORES`). Los que no son buenos ni malos por sí mismos (despachos necesarios, puestos libres, puestos nuevos) no llevan valoración.
- **PDF:** FPDF 1.9, incluida en `backend/lib/fpdf` (licencia libre, sin Composer). Usa las fuentes estándar en Windows-1252: los textos en español salen bien; los caracteres fuera de ese juego se sustituyen.
- El comparador y el CSV existen dos veces, en PHP y en JS (modo demo). Cualquier cambio va en los dos.

## 5. Frontend y prototipo

- Las pantallas siguen la navegación del prototipo: Inicio · Centros · Edificios · Despachos · Docentes · Carga del POD · Asignación (E4) · Comparar (E5) · Informes (E3: Ocupación de despachos, Mayoría docente) · Catálogos.
- **Revisar** contra los mockups aprobados: textos, orden de columnas y colores (definidos como variables en `css/app.css`).
- El **modo demo** (`MODO_DEMO: true`) sirve para enseñar el prototipo funcionando sin servidor; el servidor simulado (`js/mock/servidor_mock.js`) reproduce las reglas de la API y sus códigos de error.

## 6. Checklist antes de entregar

- [ ] Cambiar el nombre de los parámetros o del formato si el esqueleto lo exige, en PHP y en `api.js` a la vez.
- [ ] Pasar las pruebas: `vendor/bin/phpunit` (API) y `npm test` (frontend).
- [ ] Probar la carga con un POD real del cliente y revisar el informe de inconsistencias.
- [ ] Validar con el cliente las reglas de desempate de la mayoría docente y las categorías «investigador».
- [ ] Revisar los desajustes del informe de ocupación con datos reales («Vincular ocupantes» y luego los no vinculados).
- [ ] Validar con el cliente el orden de prioridad, los departamentos que se reparten aparte y el centro de cada departamento. Marcar las tutorías de los invitados.
- [ ] Instalar en una Debian 11 limpia con `sudo ./instalar.sh --demo` y hacer el recorrido del manual de usuario.
- [ ] Comprobar que `config.php` de desarrollo **no** va en el zip (`empaquetar.sh` lo excluye).
- [ ] Revisar los datos demo: están anonimizados («Docente 001»…), sin nombres reales.
