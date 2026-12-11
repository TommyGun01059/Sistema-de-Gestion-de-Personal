# PODSpace · Referencia de la API (E1 a E5)

## Convenciones

- **Un único punto de entrada:** `index.php?controlador=<entidad>&action=<ACCIÓN>`.
- **Lecturas** (`SEARCH`, `SEARCH_BY`, `SHOWCURRENT`, `OCUPACION`, `RESUMEN`, `CATALOGOS`, `CURSOS`, `PLANTILLA`, `ME`, `PING`) por `GET`, con los parámetros en la URL. También se aceptan por `POST`.
- **Escrituras** (`ADD`, `EDIT`, `DELETE`, `LOGIN`, `LOGOUT`, `VALIDAR`, `APLICAR`, `DESCARTAR`) solo por `POST`, con cuerpo JSON (`Content-Type: application/json`). `importacion/VALIDAR` admite también `multipart/form-data`. Por `GET` → `405`.
- **Autenticación:** cabecera `Authorization: Bearer <token>` en todo salvo `auth/LOGIN` y `sistema/PING`.
- Respuestas en JSON UTF-8, salvo `escenario/EXPORTAR`, que devuelve el fichero CSV o PDF (sus errores sí van en JSON).

### Respuesta correcta

```json
{ "ok": true, "codigo": "SEARCH_OK", "datos": [ … ],
  "paginacion": { "pagina": 1, "tam_pagina": 10, "total": 47, "paginas": 5 } }
```

`codigo` es `<ACCIÓN>_OK`. `paginacion` solo aparece en `SEARCH` y `SEARCH_BY`. `ADD` responde `201`; el resto, `200`.

### Respuesta de error

```json
{ "ok": false, "codigo": "VALIDACION", "mensaje": "Revise los datos marcados.",
  "errores": { "capacidad": "Capacidad debe estar entre 1 y 12." } }
```

| HTTP | `codigo` | Cuándo |
|---|---|---|
| 400 | `FALTA_CONTROLADOR`, `FALTA_ACCION`, `JSON_INVALIDO` | Petición incompleta o cuerpo JSON mal formado |
| 401 | `TOKEN_AUSENTE`, `TOKEN_INVALIDO`, `CREDENCIALES_INCORRECTAS` | Sin token; token caducado, cerrado o falso; usuario o clave incorrectos |
| 404 | `CONTROLADOR_DESCONOCIDO`, `ACCION_DESCONOCIDA`, `NO_ENCONTRADO` | Entidad, acción o registro inexistente |
| 405 | `METODO_NO_PERMITIDO` | Escritura por `GET` |
| 409 | `DUPLICADO`, `TIENE_DEPENDENCIAS`, `CAPACIDAD_INSUFICIENTE`, `CAPACIDAD_COMPLETA`, `DESPACHO_OCUPADO`, `PUESTO_EN_USO`, `INTEGRIDAD`, `IMPORTACION_NO_PENDIENTE` | Conflicto con los datos existentes |
| 422 | `VALIDACION`, `REFERENCIA_INEXISTENTE` | Datos no válidos o referencia a un registro que no existe; `errores` trae un mensaje por campo |
| 422 | `FICHERO_VACIO`, `FICHERO_NO_VALIDO`, `FICHERO_DEMASIADO_GRANDE`, `FICHERO_NO_RECIBIDO`, `DEMASIADAS_FILAS`, `ESTRUCTURA_INVALIDA`, `SIN_FILAS_VALIDAS`, `DECISION_NO_VALIDA` | Carga del POD (E2). `ESTRUCTURA_INVALIDA` incluye `estructura` (cabecera leída y mapeo) para asignar columnas a mano |
| 500 | `ERROR_BD`, `ERROR_INTERNO`, `SIN_CONFIGURACION`, `CONFIGURACION_INVALIDA` | Fallo del servidor (el detalle técnico solo se muestra con `depuracion => true`) |

## Paginación y orden (`SEARCH`, `SEARCH_BY`)

| Parámetro | Por defecto | Notas |
|---|---|---|
| `pagina` | 1 | |
| `tam_pagina` | 10 (`paginacion.tam_defecto`) | Máximo 100 (`paginacion.tam_maximo`); por encima → `422` |
| `orden` | depende de la entidad | Ver tabla de entidades |
| `dir` | `asc` | `asc` o `desc` |

`SEARCH_BY` admite además los filtros de cada entidad. Con `modo like` busca «contiene»; `q` busca en varios campos a la vez.

## Autenticación

| Acción | Entrada | Salida |
|---|---|---|
| `auth/LOGIN` | `{ "login", "clave" }` | `{ token, tipo: "Bearer", expira (UTC, ISO 8601), usuario: { id, login, nombre, rol } }` |
| `auth/LOGOUT` | — | Invalida el token actual |
| `auth/ME` | — | Usuario del token |
| `sistema/PING` | — (pública) | `{ aplicacion, entrega, version, esquema }` |

El token (64 caracteres hexadecimales) solo se entrega una vez; en la BD se guarda su SHA-256. Validez: `token.horas_validez` (8 h).

## Entidades

### `centro`
| Campo | Tipo | Reglas |
|---|---|---|
| `codigo` | texto ≤ 20 | Obligatorio, único, se guarda en mayúsculas (`A-Z 0-9 . _ -`) |
| `nombre` | texto ≤ 150 | Obligatorio |
| `campus` | texto ≤ 80 | Obligatorio |
| `direccion` | texto ≤ 200 | |

Filtros: `codigo`, `nombre`, `campus` (contiene), `q`. Orden: `codigo`, `nombre`, `campus`. Las filas incluyen los recuentos `num_edificios` y `num_despachos`. No se borra si tiene edificios (`409 TIENE_DEPENDENCIAS`).

### `edificio`
| Campo | Tipo | Reglas |
|---|---|---|
| `centro_id` | id | Obligatorio, debe existir |
| `codigo` | texto ≤ 20 | Obligatorio, único dentro del centro |
| `nombre` | texto ≤ 150 | Obligatorio |
| `direccion` | texto ≤ 200 | |

Filtros: `centro_id`, `codigo`, `nombre`, `q`. Orden: `centro`, `codigo`, `nombre`. Las filas incluyen `centro_codigo`, `centro_nombre`, `num_plantas` y `num_despachos`. No se borra si tiene plantas.

### `planta`
| Campo | Tipo | Reglas |
|---|---|---|
| `edificio_id` | id | Obligatorio |
| `numero` | entero −5…30 | Obligatorio, único dentro del edificio |
| `nombre` | texto ≤ 60 | Obligatorio («Planta baja», «Sótano 1»…) |

Filtros: `edificio_id`, `centro_id`, `numero`, `nombre`. Orden: `numero`, `nombre`. Las filas incluyen `num_despachos`. No se borra si tiene despachos.

### `despacho`
| Campo | Tipo | Reglas |
|---|---|---|
| `planta_id` | id | Obligatorio |
| `codigo` | texto ≤ 20 | Obligatorio, único dentro de la planta |
| `capacidad` | entero 1…`capacidad_maxima` (12) | Obligatorio. Número de puestos |
| `tipologia` | opción | `individual`, `compartido`, `investigacion`, `visitantes` (configurable) |
| `superficie_m2` | decimal 1…500 | |
| `observaciones` | texto ≤ 255 | |

Filtros: `centro_id`, `edificio_id`, `planta_id`, `tipologia`, `capacidad`, `codigo` (contiene), `ocupacion` (`libre` / `parcial` / `completo`), `q`.
Orden: `ubicacion` (por defecto), `codigo`, `capacidad`, `tipologia`, `ocupacion`.
Cada fila incluye la ubicación (`centro_codigo`, `centro_nombre`, `edificio_codigo`, `edificio_nombre`, `planta_numero`, `planta_nombre`) y `puestos_total`, `puestos_ocupados`, `puestos_reservados`, `puestos_libres`.

**Reglas de capacidad**
- Al crear un despacho se crean `capacidad` puestos libres (1…n).
- Si sube la capacidad, se añaden puestos libres; si baja, se quitan los libres de número más alto.
- No se puede bajar la capacidad por debajo de los puestos ocupados o reservados → `409 CAPACIDAD_INSUFICIENTE`.
- Un despacho con puestos ocupados o reservados no se borra → `409 DESPACHO_OCUPADO`. Si está libre, se borra con sus puestos.

**`despacho/OCUPACION`** (`id`, `curso_academico` opcional) → el despacho con su ubicación y `puestos: [ { id, numero, estado, ocupante, tipo_ocupante, docente_id, docente_identificador, clase, horas, titulacion_codigo, centro_mayoria_codigo, desajustes[] } ]`. Los campos desde `docente_id` son de la E3 (ver más abajo).

### `puesto`
| Campo | Tipo | Reglas |
|---|---|---|
| `despacho_id` | id | Obligatorio |
| `numero` | entero 1…capacidad máxima | Único dentro del despacho |
| `estado` | opción | `libre`, `ocupado`, `reservado` |
| `ocupante` | texto ≤ 150 | Obligatorio si `ocupado` |
| `tipo_ocupante` | opción | `docente`, `investigador`, `pas`, `otro`; obligatorio si `ocupado` |
| `docente_id` | id de `docente` (E3) | Opcional. Si se indica, `ocupante` toma el nombre del censo y `tipo_ocupante`, si no se envía, pasa a `docente` o `investigador` según la categoría |

Si el estado es `libre`, `ocupante`, `tipo_ocupante` y `docente_id` se vacían. Si en un `EDIT` cambia el texto de `ocupante` y no se envía `docente_id`, el vínculo se pierde. Filtros E3 de `SEARCH_BY`: `docente_id` y `vinculado` (`si`, o `no` para los no libres sin vínculo). `q` busca también por identificador. `ADD` con el despacho lleno → `409 CAPACIDAD_COMPLETA`. `DELETE` de un puesto no libre → `409 PUESTO_EN_USO`.

### `inventario`
- `RESUMEN` → `centros`, `edificios`, `plantas`, `despachos`, `capacidad_total`, `puestos_ocupados`, `puestos_reservados`, `puestos_libres`, `porcentaje_ocupacion`, `por_tipologia[]`, `por_centro[]`.
- `CATALOGOS` → `tipologias`, `tipos_ocupante`, `estados_puesto` (valor → etiqueta), `capacidad_maxima`, `tam_pagina`, `tam_pagina_maximo`. El frontend construye sus desplegables con esto, así que una tipología nueva en `config.php` aparece sin tocar código.

## E2 · POD y censo docente

### Curso académico

Formato `AAAA/AA` con años consecutivos (`2026/27`). Las acciones de `docente` y `censo/RESUMEN` admiten `curso_academico`; si no se indica, se usa el último curso con POD cargado (o `censo.curso_academico` de `config.php` si aún no hay ninguno).

### `importacion` · carga del POD (RF-02)

| Acción | Entrada | Salida |
|---|---|---|
| `PLANTILLA` | — | `campos[]` (`campo`, `etiqueta`, `requerido`, `alias[]`), `separadores`, `modos`, `limites` (`max_bytes`, `max_filas`), `horas_maximas_fila`, `horas_maximas_docente`, `curso_defecto`, `cursos` |
| `VALIDAR` (POST) | `curso_academico` (opcional si el CSV lo trae), y el fichero: `contenido_base64` + `nombre_fichero` en JSON, o campo `fichero` en `multipart/form-data`. Opcional `mapeo`: `{campo: cabecera o nº de columna}` (`""` = no usar) | `201`. `id`, `estado: "validada"`, `estructura` (codificación, separador, cabecera, mapeo, `columnas_ignoradas`), `resumen` (`filas_total`, `filas_validas`, `filas_rechazadas`, `filas_vacias`, `errores`, `avisos`, `docentes`, `asignaturas`, `titulaciones`, `horas_totales`), `inconsistencias[]` (`fila`, `campo`, `valor`, `motivo`, `nivel`: `error`/`aviso`), `conciliacion`, `vista_previa[]`. **No modifica el censo** |
| `APLICAR` (POST) | `id`, `modo` (`sustituir` por defecto, o `actualizar`), `decisiones` (opcional) | `filas_cargadas`, `filas_rechazadas`, `filas_reemplazadas`, `docentes`, `horas_totales`, `docentes_nuevos`/`_actualizados`/`_conservados`, `categorias_creadas`, `departamentos_creados`, `titulaciones_creadas`/`_actualizadas`, `asignaturas_creadas`/`_actualizadas`, `valores_asignados`, `centros_sin_asignar` |
| `DESCARTAR` (POST) | `id` | La carga validada pasa a `descartada` |
| `SEARCH`, `SEARCH_BY` | Filtros `curso_academico`, `estado` (`validada`/`aplicada`/`descartada`), `q` (fichero). Orden `reciente` (defecto), `fecha`, `curso`, `fichero` | Historial (sin el informe) |
| `SHOWCURRENT` | `id` | La carga con su informe completo y su `resultado`. Si sigue `validada`, la conciliación se recalcula con el estado actual de la BD |

**Conciliación** (`conciliacion` en VALIDAR):

- `items[]`, cada uno con `clave`, `tipo`, `entidad`, `valor`, `mensaje` y `propuesta`:
  - `nuevo`: categoría, departamento o titulación que no existe. Incluye `codigo_propuesto` y `candidatos[]` (con `parecido` en %). Decisiones: `{"accion":"crear"}` o `{"accion":"asignar","id":N}`.
  - `desconocido`: centro que no está en el inventario. Decisiones: `{"accion":"ninguno"}` o `{"accion":"asignar","id":N}`.
  - `cambios`: docente o titulación ya existentes con otros datos. Incluye `cambios` (`{campo: {actual, nuevo}}`). Decisiones: `{"accion":"actualizar"}` o `{"accion":"conservar"}`.
- `pendientes`, `docentes_nuevos`, `docentes_existentes`.
- `reemplazo`: lo que ya hay del curso (`filas_actuales`, `docentes_actuales`, `horas_actuales`) y lo que pasaría en cada modo (`docentes_que_salen`, `horas_que_salen`, `lista_docentes_que_salen`, `horas_actuales_de_los_docentes_del_fichero`).

En `APLICAR`, `decisiones` es un objeto `{clave: decisión}`; las claves que no se envían toman la `propuesta`. La conciliación se recalcula al aplicar y todo va en **una transacción**: si algo falla, no se guarda nada.

El formato del fichero y las reglas de validación están en [formato_pod.md](formato_pod.md).

### `docente` (RF-03)

| Campo | Tipo | Reglas |
|---|---|---|
| `identificador` | texto ≤ 30 | Obligatorio, único, en mayúsculas (`A-Z 0-9 . _ - /`) |
| `nombre` | texto ≤ 150 | Obligatorio |
| `email` | texto ≤ 150 | Formato de correo; se guarda en minúsculas |
| `categoria_id` | id | Obligatorio |
| `departamento_id` | id | Obligatorio |

- **Filtros:** `departamento_id`, `categoria_id`, `titulacion_id` (imparte en esa titulación en el curso), `centro_id` (ídem por centro), `con_pod` (`si` / `no`), `q` (identificador, nombre, correo).
- **Orden:** `nombre` (defecto), `identificador`, `categoria`, `departamento`, `horas`.
- **Filas:** incluyen `categoria_codigo`, `categoria_nombre`, `departamento_codigo`, `departamento_nombre` y, del curso, `horas`, `num_asignaturas`, `titulaciones[]` (códigos) y `curso_academico`.
- **`SHOWCURRENT`:** añade `desglose[]` (asignatura, titulación, centro, grupo, horas), `por_titulacion[]` (horas y asignaturas por titulación, de más a menos horas) y `cursos[]` (cursos en los que tiene POD).
- **Borrado:** no se borra si tiene docencia (`409 TIENE_DEPENDENCIAS`).

### `docencia`

Horas de un docente en una asignatura y grupo en un curso. Llega con la carga del POD; aquí se corrige a mano.

- **Campos:** `docente_id`, `asignatura_id`, `curso_academico`, `grupo` (≤ 20, opcional), `horas` (decimal > 0, como mucho `horas_maximas_fila`).
- **Unicidad:** docente + asignatura + curso + grupo.
- **Filtros:** `docente_id`, `asignatura_id`, `titulacion_id`, `curso_academico`.

### Catálogos del censo

| Controlador | Campos | Filtros | No se borra si tiene… |
|---|---|---|---|
| `departamento` | `codigo` (≤ 20, único), `nombre` (≤ 150) | `q` | docentes |
| `categoria` | `codigo` (≤ 20, único), `nombre` (≤ 120) | `q` | docentes |
| `titulacion` | `codigo` (≤ 20, único), `nombre` (≤ 200), `centro_id` (opcional, del inventario) | `centro_id`, `q` | asignaturas |
| `asignatura` | `codigo` (≤ 30, único), `nombre` (≤ 200), `titulacion_id` | `titulacion_id`, `centro_id`, `q` | docencia |

La migración crea diez categorías habituales: CU, TU, CEU, TEU, PCD, PAD, PAS, PI, INV y VIS. Desde la E2, un `centro` tampoco se borra si tiene titulaciones.

### `censo`

- **`RESUMEN`** (`curso_academico` opcional) devuelve:
  - `docentes`, `docentes_con_pod`, `docentes_sin_pod`, `horas_totales`, `horas_media`, `departamentos`, `titulaciones`, `asignaturas`;
  - `por_categoria[]`, `por_departamento[]` y `por_titulacion[]`, con docentes y horas;
  - `ultima_importacion`, `cursos[]`.
- **`CURSOS`** devuelve `cursos[]` y `curso_defecto`.

## E3 · Mayoría docente y ocupación

Las reglas de cálculo y desempate, las clases de puesto y los desajustes están en [mayoria_docente.md](mayoria_docente.md). Todas las acciones admiten `curso_academico` (por defecto, el último con POD). Los listados paginan como `SEARCH` (`pagina`, `tam_pagina`, `orden`, `dir`).

### `mayoria` (RF-04)

| Acción | Devuelve |
|---|---|
| `SEARCH` / `SEARCH_BY` | Docentes con POD y su mayoría: `id`, `identificador`, `nombre`, categoría, departamento, `horas`, `titulacion_id/codigo/nombre/horas/porcentaje`, `centro_id/codigo/horas/porcentaje`, `empate_titulacion`, `regla_titulacion`, `empate_centro`, `regla_centro`, `titulacion_en_otro_centro`. Filtros: `centro_id` (de adscripción; `0` = sin centro), `titulacion_id` (mayoritaria), `departamento_id`, `categoria_id`, `empate=si`, `otro_centro=si`, `q`. Orden: `nombre`, `horas`, `porcentaje`, `titulacion`, `centro` |
| `SHOWCURRENT` (`id`) | El docente con `mayoria` (incluye `por_titulacion[]` y `por_centro[]`, con horas y %), `reglas` y `puestos[]` que ocupa. `mayoria` es `null` si no tiene horas en el curso |
| `CENTROS` | `docentes_con_pod`, `docentes_sin_centro` y `centros[]`: `docentes_adscritos`, `horas_adscritos`, `horas_en_el_centro`, `empates`, `por_categoria[]`, `por_titulacion[]`, `docentes_que_imparten`, `horas_impartidas`, `despachos`, `puestos`, `balance` |
| `REGLAS` | `centro`, `centro_descripcion`, `desempate_titulacion[]` y `desempate_centro[]` (`regla`, `descripcion`) en vigor |

`docente/SHOWCURRENT` incluye también `mayoria` y `puestos`.

### `ocupacion` (RF-05)

Filtros comunes:
- `centro_id`, `edificio_id`;
- `titulacion_id` (titulación mayoritaria del ocupante);
- `estado` (del despacho: `libre`, `parcial`, `completo`);
- `clase` (`docente_pod`, `investigador`, `sin_pod`, `reservado`, `libre`);
- `desajustes=si`;
- `q` (ocupante, identificador, despacho o edificio).

Un filtro no válido → `422 VALIDACION`.

| Acción | Devuelve |
|---|---|
| `RESUMEN` | `totales` (`despachos`, `puestos`, `ocupados`, `con_desajuste`, una cifra por clase, `docentes_pod`, `docentes_sin_despacho`, `docentes_sin_centro`), `desajustes` (número por tipo), `por_centro[]` (lo mismo por centro, más `docentes_pod` adscritos, `docentes_sin_despacho` y `balance`), `por_edificio[]`, `clases` y `tipos_desajuste` (clave → etiqueta) |
| `DESPACHOS` | Un elemento por despacho: ubicación, `estado`, `capacidad`, `puestos`, una cifra por clase, `desajustes` y `ocupantes[]` (`numero`, `nombre`, `clase`, `desajustes[]`). Orden: `ubicacion`, `libres`, `desajustes` |
| `PUESTOS` | Un elemento por puesto: ubicación, `estado`, `clase`, `ocupante`, `tipo_ocupante`, `docente_id`, `docente_identificador`, `categoria_codigo`, `horas`, `titulacion_codigo`, `centro_mayoria_codigo`, `desajustes[]`, `estado_despacho`. Orden: `ubicacion`, `ocupante`, `clase`, `horas` |
| `DESAJUSTES` | `tipo`, `descripcion`, `mensaje` (frase lista para mostrar), ubicación, puesto y docente. Filtro extra `tipo` |
| `VINCULAR` (POST) | Vincula con el censo los ocupantes que coinciden con un único docente. Devuelve `revisados`, `vinculados`, `ambiguos[]` y `sin_coincidencia[]` |

Los totales de `RESUMEN` cuadran siempre con `PUESTOS`, `DESPACHOS` y `DESAJUSTES` para los mismos filtros.

## E4 · Asignación de despachos y escenarios

Las reglas del motor (alcance, prioridad, políticas, puestos que se reparten, elección del puesto) están en [asignacion_despachos.md](asignacion_despachos.md). Un escenario es una propuesta: ninguna acción de la E4 cambia la ocupación real de los puestos.

### `asignacion` (RF-06)

| Acción | Devuelve |
|---|---|
| `REGLAS` | `prioridad[]` (`nivel`, `nombre`, `categorias`), `categorias_invitado`, `categorias_investigador`, `politicas[]`, `politica_defecto`, `departamentos_aparte_defecto`, `mantener_defecto`, `max_escenarios`, `estados`, `cambios` y `departamentos[]` (`id`, `codigo`, `nombre`, `docentes`, `centro_id`, `centro_codigo`, `centro_fijado`) para el curso |
| `CALCULAR` (POST) | Ejecuta el motor y guarda el escenario (`201`). Parámetros: `politica` (`titulacion` o `departamento`), `departamentos_aparte` (ids o códigos, en lista o separados por comas; solo con `titulacion`), `mantener` (`si`/`no`), `nombre` (opcional, máx. 120), `curso_academico`. Devuelve la cabecera del escenario |

### `escenario` (RF-07)

**Cabecera de un escenario:** `id`, `nombre`, `notas`, `curso_academico`, `politica`, `parametros`, `conservado`, `creado`, `usuario`, `desactualizado` (los datos han cambiado desde el cálculo) y `resumen`.

El `resumen` incluye:
- `totales`: `alcance`, `asignados`, `sin_plaza`, `excluidos`, `mantienen`, `cambian`, `nuevos`, `pierden`, `puestos_bolsa`, `puestos_fijos`, `puestos_libres`, `puestos_fuera`, `desajuste_actual`, `desajuste_escenario` y `sin_centro`;
- `por_centro[]`: `demanda`, `asignados`, `sin_plaza`, `puestos_bolsa`, `puestos_libres`, `puestos_fijos` y `balance`;
- `por_nivel[]`.

| Acción | Devuelve |
|---|---|
| `SEARCH` / `SEARCH_BY` | Historial, los más recientes primero. Filtros: `curso_academico`, `politica`, `conservado` (`si`/`no`) y `q` (nombre). Orden: `reciente`, `nombre`, `asignados` |
| `SHOWCURRENT` (`id`) | Cabecera, `centros_departamento` usados y `reglas` en vigor |
| `DOCENTES` (`id`) | Resultado por docente, en orden de reparto. Ver la lista de campos y filtros debajo |
| `DESPACHOS` (`id`) | Resultado por despacho. Ver la lista de campos y filtros debajo |
| `EDIT` (POST) | `nombre`, `notas`, `conservado` (`si`/`no`). Un escenario conservado no se borra automáticamente |
| `DELETE` (POST) | Borra el escenario |

**`DOCENTES`**
- **Campos de cada docente:**
  - `orden`, `nivel` y `nivel_nombre`;
  - datos del docente y `horas`;
  - `centro_mayoria_*`, `reparto` (`titulacion`/`departamento`), `grupo` y `zona_centro_*`;
  - `estado` (`asignado`, `sin_plaza`, `excluido`), `cambio` (`mantiene`, `cambia`, `nuevo`, `pierde`, `sin_cambio`) y `motivo`;
  - `actual` y `propuesto` (puesto, despacho, edificio y centro);
  - `desajuste_actual` y `desajuste_escenario`.
- **Filtros:** `estado`, `cambio`, `centro_id` (zona), `departamento_id`, `nivel` y `q`.
- **Orden:** `orden`, `nombre`, `estado`, `centro`.

**`DESPACHOS`**
- **Campos de cada despacho:** ubicación, `capacidad`, `asignados`, `fijos`, `libres` y `fuera`.
- **Campos de cada puesto** (`puestos[]`):
  - `numero` y `tipo`: `asignado`; `fijo` (no se reparte); `libre`; o `fuera` (por encima de la capacidad);
  - `ocupante`, `docente_id`, `cambio`, `estado_actual` y `ocupante_actual`.
- **Filtros:** `centro_id`, `edificio_id`, `con_libres=si` y `q`.
- **Orden:** `ubicacion`, `libres`, `asignados`.

`docente` admite el campo **`tutorias`** (`1`/`0`; por defecto `1`) y el filtro `tutorias=si|no`. Los invitados sin tutorías no reciben despacho.

## E5 · Tablas resumen, comparador y exportación

Todo se calcula a partir de lo que guarda cada escenario: no hay tablas nuevas y ninguna acción cambia datos.

| Acción (`escenario`) | Parámetros | Devuelve |
|---|---|---|
| `TABLAS` | `id` | `escenario` (`id`, `nombre`), `por_centro[]`, `total`, `por_edificio[]` y `sin_centro`. Ver los campos debajo |
| `COMPARAR` | `ids`: de 2 a 4 escenarios distintos, separados por comas (o en lista). El primero es la base | `escenarios[]` (cabecera reducida), `avisos[]` (cursos distintos, escenarios desactualizados), `indicadores[]`, `por_centro[]` y `docentes` (`total`, `distintos`, `iguales`) |
| `COMPARAR_DOCENTES` | `ids`; `solo_distintos` (`si` por defecto, `no`), `q`; paginación; orden `orden` o `nombre` | Por docente: datos, `actual`, `distinto` y `valores[]` (uno por escenario, o `null` si no está): `estado`, `cambio`, `zona_centro_codigo`, `propuesto` |
| `EXPORTAR` | `formato` (`csv` o `pdf`) y `id` (informe de un escenario) o `ids` (informe de una comparación) | **El fichero**, no JSON: `Content-Type` `text/csv; charset=utf-8` o `application/pdf` y `Content-Disposition: attachment; filename="escenario_7.csv"` (o `comparacion_7-8.pdf`). Los errores (`422`, `404`, `401`) sí llegan en JSON |

**`TABLAS`**
- `por_centro[]` y `total`: `demanda`, `asignados`, `sin_plaza`, `puestos_disponibles` (los que se reparten), `puestos_libres`, `puestos_fijos`, `balance`, `deficit_puestos` (`max(0, demanda − disponibles)`), `despachos_total`, `despachos_disponibles` (con algún puesto para repartir), `despachos_usados`, `despachos_vacios`, `despachos_necesarios`, `despachos_sobrantes` y `ocupacion` (% de los puestos que se reparten).
- **Despachos necesarios:** el mínimo de despachos del centro que cubren su demanda, tomando primero los que más puestos tienen para repartir. Si no llegan, son todos los disponibles (y `deficit_puestos` > 0). El total suma los de cada centro.
- `por_edificio[]`: `codigo`, `centro_codigo`, `despachos`, `despachos_usados`, `despachos_vacios`, `puestos_disponibles`, `asignados`, `puestos_libres`, `puestos_fijos` y `ocupacion`.

**`COMPARAR`**
- `indicadores[]`: `clave`, `nombre`, `sentido` (`1` más es mejor, `-1` menos es mejor, `0` neutro), `valores[]` y `diferencias[]` (respecto al primero; la del primero es `null`). Claves: `asignados`, `sin_plaza`, `excluidos`, `mantienen`, `cambian`, `nuevos`, `pierden`, `desajuste_escenario`, `puestos_libres`, `despachos_necesarios`, `despachos_usados` y `deficit_puestos`.
- `por_centro[]`: `codigo`, `nombre` y `valores[]` por escenario (`demanda`, `puestos_disponibles`, `balance`, `asignados`, `sin_plaza`, `despachos_necesarios`, `despachos_disponibles`, `despachos_usados`); el último es el total.
- Un docente es **distinto** si su resultado o su puesto propuesto no coinciden en todos los escenarios, o si falta en alguno.

**Ficheros**
- CSV: UTF-8 con BOM, separador `;`, decimales con coma, secciones separadas por una línea en blanco. Los textos que empiezan por `=`, `+`, `-` o `@` (salvo números con signo) llevan un apóstrofo delante para que la hoja de cálculo no los ejecute.
- PDF: A4 apaisado, mismas secciones que el CSV.

## Ejemplos con curl

```bash
API=http://localhost/podspace/api/index.php
TOKEN=$(curl -s -X POST "$API?controlador=auth&action=LOGIN" \
  -H 'Content-Type: application/json' -d '{"login":"admin","clave":"…"}' | jq -r .datos.token)

curl -s "$API?controlador=despacho&action=SEARCH_BY&ocupacion=libre&tam_pagina=5" -H "Authorization: Bearer $TOKEN"

curl -s -X POST "$API?controlador=despacho&action=ADD" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"planta_id":3,"codigo":"1.20","capacidad":2,"tipologia":"compartido"}'

# Carga del POD: validar (multipart) y aplicar aceptando las propuestas
ID=$(curl -s -X POST "$API?controlador=importacion&action=VALIDAR" -H "Authorization: Bearer $TOKEN" \
  -F curso_academico=2026/27 -F fichero=@pod.csv | jq .datos.id)
curl -s -X POST "$API?controlador=importacion&action=APLICAR" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d "{\"id\":$ID,\"modo\":\"sustituir\"}"
```

`upload_max_filesize` es 2M por defecto en Debian: para ficheros mayores (hasta `pod.max_bytes`), use JSON con `contenido_base64`, como hace el asistente.

```bash
# E3: ocupación de un centro y docentes con empate
curl -s "$API?controlador=ocupacion&action=RESUMEN&centro_id=1" -H "Authorization: Bearer $TOKEN"
curl -s "$API?controlador=mayoria&action=SEARCH_BY&empate=si" -H "Authorization: Bearer $TOKEN"
curl -s -X POST "$API?controlador=ocupacion&action=VINCULAR" -H "Authorization: Bearer $TOKEN"
```

```bash
# E4: escenario por titulación con Matemáticas aparte, y su resultado por docente sin plaza
curl -s -X POST "$API?controlador=asignacion&action=CALCULAR" -H "Authorization: Bearer $TOKEN" \
     -H 'Content-Type: application/json' -d '{"politica":"titulacion","departamentos_aparte":["MATEMATICAS"]}'
curl -s "$API?controlador=escenario&action=DOCENTES&id=1&estado=sin_plaza" -H "Authorization: Bearer $TOKEN"
```

```bash
# E5: tablas de un escenario, comparación de tres y exportación
curl -s "$API?controlador=escenario&action=TABLAS&id=7" -H "Authorization: Bearer $TOKEN"
curl -s "$API?controlador=escenario&action=COMPARAR&ids=7,8,9" -H "Authorization: Bearer $TOKEN"
curl -s -OJ "$API?controlador=escenario&action=EXPORTAR&ids=7,8,9&formato=pdf" -H "Authorization: Bearer $TOKEN"   # → comparacion_7-8-9.pdf
```

## CORS

Si el frontend se sirve desde otro dominio, añada su origen en `cors.origenes` de `config.php` (por defecto `['*']`). Las peticiones `OPTIONS` se responden con `204`.
