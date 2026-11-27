# PODSpace · Mayoría docente y ocupación actual (E3)

Este documento fija cómo calcula PODSpace la **mayoría docente** (RF-04) y cómo clasifica cada puesto en el **informe de ocupación** (RF-05). El cálculo vive en `backend/nucleo/Mayoria.php` y `backend/nucleo/Ocupacion.php`. El modo demo usa una réplica exacta en `frontend/js/mayoria.js`, con las mismas pruebas de referencia.

## 1. Mayoría docente

Para cada docente con horas en el POD de un curso académico:

| Resultado | Definición |
|---|---|
| **Titulación mayoritaria** | La titulación en la que imparte más horas (suma de todas sus asignaturas y grupos de esa titulación). |
| **Centro de adscripción** | Por defecto, el centro en el que imparte más horas: la suma de **todas** sus titulaciones de ese centro. Con `mayoria.centro = 'titulacion'`, es el centro de la titulación mayoritaria. |

- Las horas se comparan en **céntimos de hora**, con aritmética entera. Así, 60,00 h y 60,01 h no empatan y no hay errores de redondeo.
- Las horas de una titulación **sin centro** cuentan para la titulación, pero no para ningún centro. Si un docente solo imparte en titulaciones sin centro, se queda «sin centro».
- Un docente **sin horas** en el curso no tiene mayoría: no aparece en el listado y no se adscribe a ningún centro.
- El resultado es **determinista**: los mismos datos dan siempre el mismo resultado, sea cual sea el orden de las filas del POD.

Por eso la titulación mayoritaria puede estar en un centro distinto del de adscripción. Ejemplo: 50 h en GEP (FCED), 40 h en GII (ESEI) y 30 h en MII (ESEI). La titulación mayoritaria es GEP, pero el centro es ESEI, con 70 h. La aplicación lo marca como «Titulación de otro centro».

### Reglas de desempate

Si hay empate de horas, se aplican las reglas **en orden** hasta que queda una sola opción. Una regla que no separa a nadie, o que dejaría la lista vacía, se salta.

**Titulación** (`mayoria.desempate_titulacion`):

| Regla | Se queda con… |
|---|---|
| `centro_despacho` | la titulación cuyo centro coincide con el del despacho que ocupa (puesto vinculado al censo) |
| `centro_mayoritario` | la titulación del centro en el que más horas imparte |
| `mas_asignaturas` | la titulación en la que imparte más asignaturas distintas |
| `codigo` | el código de titulación menor en orden alfabético. **Siempre va la última y siempre decide.** |

**Centro** (`mayoria.desempate_centro`; solo en el modo `horas_centro`):

| Regla | Se queda con… |
|---|---|
| `centro_despacho` | el centro de su despacho actual |
| `centro_titulacion` | el centro de la titulación mayoritaria |
| `codigo` | el código de centro menor. **Siempre la última.** |

Configuración por defecto (`config/config.ejemplo.php`). Si `config.php` no tiene la sección, se usa esta:

```php
'mayoria' => [
    'centro' => 'horas_centro',            // o 'titulacion'
    'desempate_titulacion' => ['centro_despacho', 'centro_mayoritario', 'mas_asignaturas'],
    'desempate_centro' => ['centro_despacho', 'centro_titulacion'],
],
```

Las reglas desconocidas se ignoran, y `codigo` se añade al final aunque no se escriba. La API publica las reglas en vigor (`mayoria/REGLAS`), y la pantalla «Mayoría docente» las muestra.

Cada resultado indica si hubo empate (`empate_titulacion`, `empate_centro`) y qué regla lo deshizo (`regla_titulacion`, `regla_centro`). La regla que se muestra es **la última que redujo los candidatos**. Ejemplo: en un triple empate, `centro_despacho` descarta una titulación y `codigo` elige entre las otras dos; la regla que se muestra es `codigo`.

### Población docente por centro

`mayoria/CENTROS` da, por centro:
- docentes adscritos y sus horas;
- horas impartidas en el centro;
- empates resueltos;
- reparto por categoría y por titulación mayoritaria;
- docentes que imparten allí aunque estén adscritos a otro centro;
- despachos y puestos;
- **balance** = puestos del centro − docentes adscritos. Negativo: faltan puestos.

## 2. Ocupación actual de despachos

Cada puesto se clasifica para un curso académico:

| Clase | Cuándo |
|---|---|
| `docente_pod` · Docente con POD | Ocupado por un docente del censo **vinculado** al puesto y con horas en el POD del curso |
| `investigador` · Investigador/a | Ocupado, sin POD, y con tipo de ocupante «investigador» o docente de una categoría de `ocupacion.categorias_investigador` (por defecto `INV`) |
| `sin_pod` · Sin POD | Ocupado por cualquier otra persona: PAS, un docente sin horas en el curso o un ocupante que no está en el censo |
| `reservado` | Puesto reservado |
| `libre` | Puesto libre |

El **estado del despacho** (filtro `estado`) es `libre` si no tiene ningún puesto en uso, `parcial` si tiene alguno y `completo` si están todos en uso.

### Desajustes

| Tipo | Significa |
|---|---|
| `no_vinculado` | Puesto ocupado con tipo «docente» cuyo ocupante no está vinculado a ningún docente del censo |
| `otro_centro` | Docente con POD en un despacho de un centro distinto de su centro de adscripción |
| `varios_puestos` | El mismo docente ocupa más de un puesto (se marca en cada uno) |
| `sin_despacho` | Docente con POD sin ningún puesto. Se cuenta en su centro de adscripción |

### Vínculo puesto–docente

Desde la E3, un puesto puede llevar `docente_id`. Con él, el nombre del ocupante se toma del censo, y el tipo también, salvo que se indique. El vínculo se crea de tres formas:
- **a mano**, en el formulario del puesto (desplegable «Docente del censo»);
- con **«Vincular ocupantes»** (`ocupacion/VINCULAR`), que une los puestos cuyo ocupante coincide con el nombre o el identificador de **un único** docente. La comparación ignora tildes, mayúsculas y signos. Los casos ambiguos se devuelven sin tocar;
- automáticamente, al actualizar desde la E2 (migración `003`) y al cargar los datos demo.

Si se cambia el texto del ocupante sin indicar el docente, el vínculo se pierde. Al liberar el puesto, se borra.

### Coherencia de totales

El resumen, las listas de despachos, puestos y desajustes, y los repartos por centro y por edificio salen de **la misma lista de puestos filtrada**. Así, para cualquier combinación de filtros:
- la suma de las clases es el total de puestos;
- la suma por centro y la suma por edificio dan los totales;
- el número de desajustes del resumen es la longitud de la lista de desajustes.

Las pruebas lo comprueban con tolerancia cero para once combinaciones de filtros, en la API (`InformeOcupacionTest`) y en el modo demo (`ocupacion_mock.test.js`).

## 3. Casos de referencia (pruebas)

`backend/tests/MayoriaTest.php` y `frontend/tests/mayoria.test.js` comprueban los mismos casos:

| Caso | Esperado |
|---|---|
| Una sola titulación | Esa titulación y su centro, al 100 %, sin empate |
| 60 h frente a 60,01 h | Gana la de 60,01 h; no hay empate |
| Varias titulaciones en varios centros | El centro se decide por la suma de horas; se marca «titulación de otro centro» |
| Empate con despacho en uno de los centros | Decide `centro_despacho` (titulación y centro) |
| Empate sin despacho, un centro con más horas | Decide `centro_mayoritario` |
| Empate en el mismo centro | Decide `mas_asignaturas` |
| Empate total (tres centros) | Decide `codigo`; el centro sale por `centro_titulacion`; el orden de las filas no cambia nada |
| Reglas en otro orden, desconocidas o sin `codigo` | Se respeta el orden; se ignoran las desconocidas; `codigo` cierra la lista |
| Titulación sin centro | Cuenta para la titulación, no para el centro; si solo hay esa, queda «sin centro» |
| Docente sin horas | No aparece |
| Totales | La suma por titulación y por centro es exactamente el total, en céntimos |
