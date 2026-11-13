# PODSpace · Referencia de la API (E1)

## Convenciones

- **Un único punto de entrada:** `index.php?controlador=<entidad>&action=<ACCIÓN>`.
- **Lecturas** (`SEARCH`, `SEARCH_BY`, `SHOWCURRENT`, `OCUPACION`, `RESUMEN`, `CATALOGOS`, `ME`, `PING`) por `GET`, con los parámetros en la URL. También se aceptan por `POST`.
- **Escrituras** (`ADD`, `EDIT`, `DELETE`, `LOGIN`, `LOGOUT`) solo por `POST`, con cuerpo JSON (`Content-Type: application/json`). Por `GET` → `405`.
- **Autenticación:** cabecera `Authorization: Bearer <token>` en todo salvo `auth/LOGIN` y `sistema/PING`.
- Respuestas siempre en JSON UTF-8.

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
| 409 | `DUPLICADO`, `TIENE_DEPENDENCIAS`, `CAPACIDAD_INSUFICIENTE`, `CAPACIDAD_COMPLETA`, `DESPACHO_OCUPADO`, `PUESTO_EN_USO`, `INTEGRIDAD` | Conflicto con los datos existentes |
| 422 | `VALIDACION`, `REFERENCIA_INEXISTENTE` | Datos no válidos o referencia a un registro que no existe; `errores` trae un mensaje por campo |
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

**`despacho/OCUPACION`** (`id`) → el despacho con su ubicación y `puestos: [ { id, numero, estado, ocupante, tipo_ocupante } ]`.

### `puesto`
| Campo | Tipo | Reglas |
|---|---|---|
| `despacho_id` | id | Obligatorio |
| `numero` | entero 1…capacidad máxima | Único dentro del despacho |
| `estado` | opción | `libre`, `ocupado`, `reservado` |
| `ocupante` | texto ≤ 150 | Obligatorio si `ocupado` |
| `tipo_ocupante` | opción | `docente`, `investigador`, `pas`, `otro`; obligatorio si `ocupado` |

Si el estado es `libre`, `ocupante` y `tipo_ocupante` se vacían. `ADD` con el despacho lleno → `409 CAPACIDAD_COMPLETA`. `DELETE` de un puesto no libre → `409 PUESTO_EN_USO`.

### `inventario`
- `RESUMEN` → `centros`, `edificios`, `plantas`, `despachos`, `capacidad_total`, `puestos_ocupados`, `puestos_reservados`, `puestos_libres`, `porcentaje_ocupacion`, `por_tipologia[]`, `por_centro[]`.
- `CATALOGOS` → `tipologias`, `tipos_ocupante`, `estados_puesto` (valor → etiqueta), `capacidad_maxima`, `tam_pagina`, `tam_pagina_maximo`. El frontend construye sus desplegables con esto, así que una tipología nueva en `config.php` aparece sin tocar código.

## Ejemplos con curl

```bash
API=http://localhost/podspace/api/index.php
TOKEN=$(curl -s -X POST "$API?controlador=auth&action=LOGIN" \
  -H 'Content-Type: application/json' -d '{"login":"admin","clave":"…"}' | jq -r .datos.token)

curl -s "$API?controlador=despacho&action=SEARCH_BY&ocupacion=libre&tam_pagina=5" -H "Authorization: Bearer $TOKEN"

curl -s -X POST "$API?controlador=despacho&action=ADD" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"planta_id":3,"codigo":"1.20","capacidad":2,"tipologia":"compartido"}'
```

## CORS

Si el frontend se sirve desde otro dominio, añada su origen en `cors.origenes` de `config.php` (por defecto `['*']`). Las peticiones `OPTIONS` se responden con `204`.
