# PODSpace · Asignación de despachos por políticas (E4)

Este documento fija cómo propone PODSpace un despacho para cada profesor (RF-06) y cómo se guardan, se comparan y se recuperan los escenarios (RF-07). El motor está en `backend/nucleo/Asignacion.php`; los escenarios, en `backend/nucleo/Escenarios.php`. El modo demo usa una réplica exacta en `frontend/js/asignacion.js`, comprobada con las mismas pruebas de referencia y comparando la API con el modo demo petición a petición.

El motor **funciona por reglas, sin optimización**, y es **determinista**: los mismos datos y los mismos parámetros dan siempre el mismo resultado. Un escenario es una **propuesta**: no cambia la ocupación real de los puestos.

## 1. Quién entra en el reparto

- **Alcance:** los docentes del censo con horas en el POD del curso y, aunque no tengan POD, los de las categorías de investigador (`ocupacion.categorias_investigador`, por defecto `INV`).
- **Exclusión:** los **invitados** (`asignacion.categorias_invitado`, por defecto `VIS`) **sin tutorías** no reciben despacho. Aparecen como «Excluido» y, si ocupaban un puesto, ese puesto entra en el reparto.
- **Tutorías:** se marcan en la ficha del docente (campo «Tutorías», por defecto «Sí»). El POD no trae este dato.
  - Al actualizar desde la E3 todos quedan con «Sí», así que nadie se excluye hasta que se indique.
  - En los datos demo hay cuatro invitados sin tutorías: D0002, D0060, D0090 y D0095.

## 2. Orden de prioridad

Los docentes se reparten de uno en uno, en este orden:

1. **Nivel de prioridad** (`asignacion.prioridad`). Por defecto:

   | Nivel | Categorías |
   |---|---|
   | 1. Catedráticos | CU, CEU |
   | 2. Titulares | TU, TEU |
   | 3. Resto del profesorado | PCD, PAD, PI, PAS, VIS |
   | 4. Investigadores | INV |
   | (al final) | cualquier categoría no listada |

2. A igual nivel, **más horas en el POD** primero (comparadas al céntimo).
3. A igualdad de horas, **identificador** en orden alfabético. Este último criterio siempre decide, así que el orden es único.

El plan pide «Catedráticos > Titulares > Investigadores». El resto del profesorado (contratados, ayudantes, asociados, interinos y visitantes con tutorías) va entre titulares e investigadores. Es una propuesta: el orden y los grupos se cambian en `config.php` sin tocar código.

## 3. Políticas: a qué centro va cada docente

| Política | Centro (zona) | Se agrupa con |
|---|---|---|
| `titulacion` | El **centro de su mayoría docente** (E3, [mayoria_docente.md](mayoria_docente.md)) | su titulación mayoritaria |
| `departamento` | El **centro de su departamento** | su departamento |

**Departamentos aparte.** Con la política por titulación se pueden marcar departamentos, por ejemplo Matemáticas, que se reparten por departamento: sus docentes van al centro del departamento y se agrupan entre ellos. Se eligen en la pantalla; los que se marquen por defecto van en `asignacion.departamentos_aparte` (códigos).

**Centro del departamento.**
- Se puede fijar en `asignacion.centro_departamento` (código de departamento ⇒ código de centro).
- Si no se fija, es el centro al que están adscritos más docentes del departamento por mayoría docente. A igualdad, el de más horas; después, el de código menor.
- Un docente sin mayoría (investigador sin POD) va al centro de su departamento. Si tampoco hay centro, queda «sin plaza» con el motivo «No se puede determinar su centro».

## 4. Qué puestos se reparten

| Puesto | En el reparto |
|---|---|
| Libre | Sí |
| Ocupado por un docente del alcance (vinculado al censo, E3) | Sí: se libera y se vuelve a repartir |
| Ocupado por un invitado excluido | Sí |
| Reservado | No (fijo) |
| Ocupado por alguien que no está en el alcance: no vinculado al censo, PAS, docente sin POD… | No (fijo) |

**Capacidad.** En cada despacho nunca hay más puestos ocupados que su capacidad: fijos más asignados ≤ capacidad. Si un despacho tuviera más puestos que capacidad, los sobrantes no se usan y se muestran como «por encima de la capacidad».

## 5. Cómo se elige el puesto

Para cada docente, en el orden del apartado 2, entre los puestos libres de su centro:

1. Si «Mantener puestos» está activado (por defecto, `asignacion.mantener_puestos`) y uno de sus puestos actuales está en su centro y sigue libre, **se queda en él**.
2. Si no, el puesto del despacho con **más compañeros de su grupo** ya asignados (titulación o departamento).
3. A igualdad, el despacho **más pequeño** (menor capacidad): los primeros en el orden reciben antes los despachos individuales.
4. A igualdad, por edificio, planta, código de despacho y número de puesto.

Si no queda ningún puesto libre en su centro, queda **sin plaza** («No quedan puestos libres en su centro»). Nunca se le manda a otro centro.

**Consecuencias que se comprueban en las pruebas:**
- **Prioridad respetada:** en un centro, nadie de menor prioridad tiene plaza si alguien de mayor prioridad se ha quedado sin ella.
- Con «mantener», un docente de mayor prioridad sin puesto puede quedarse con el de otro de menor prioridad. El primero aparece como «nuevo» y el segundo como «pierde».

## 6. Resultado

Por docente:
- **estado:** asignado, sin_plaza o excluido;
- **cambio:** mantiene, cambia, nuevo, pierde o sin_cambio;
- orden y nivel, centro, reparto y grupo;
- puesto actual y puesto propuesto;
- motivo, si no tiene plaza.

**Resumen:**
- totales;
- **por centro:** demanda, puestos que se reparten, asignados, sin plaza, libres, fijos y **balance** (puestos − demanda);
- **por nivel de prioridad;**
- **desajuste con la mayoría docente** antes y después. Cuenta los docentes con mayoría (sin excluidos) que no tienen ningún puesto en el centro de su mayoría o que no tienen puesto.

Criterio de éxito del plan: con la política por titulación el desajuste **no empeora**. Los asignados siempre quedan en el centro de su mayoría, así que solo cuentan los que se quedan sin plaza. En los datos demo pasa de 52 a 23.

## 7. Escenarios (RF-07)

- Cada cálculo (`asignacion/CALCULAR`) se guarda como **escenario**: nombre, curso, política y parámetros, y una **fotografía completa** del resultado (docentes y despachos, con sus códigos).
- **Vuelta exacta al anterior.** Un escenario se ve siempre tal como se calculó, aunque después cambien el POD, el censo o los puestos.
  - Si los datos cambian, se marca **desactualizado**: se compara una huella de los datos de entrada y de las reglas.
  - En la pantalla, *Volver al anterior* recorre los escenarios vistos en la sesión, sin recargar la página.
- **Conservar:** se guardan los últimos `asignacion.max_escenarios` (20) sin conservar; los más antiguos se borran solos. Los escenarios **conservados** no se borran nunca automáticamente.
- Se pueden renombrar, anotar, borrar y exportar a CSV (por profesor).

## 8. Configuración (`config.php` → `asignacion`)

```php
'asignacion' => [
    'prioridad' => [
        ['nombre' => 'Catedráticos', 'categorias' => ['CU', 'CEU']],
        ['nombre' => 'Titulares', 'categorias' => ['TU', 'TEU']],
        ['nombre' => 'Resto del profesorado', 'categorias' => ['PCD', 'PAD', 'PI', 'PAS', 'VIS']],
        ['nombre' => 'Investigadores', 'categorias' => ['INV']],
    ],
    'categorias_invitado' => ['VIS'],
    'politica' => 'titulacion',
    'departamentos_aparte' => [],          // p. ej. ['MATEMATICAS']
    'centro_departamento' => [],           // p. ej. ['MATEMATICAS' => 'FCIEN']
    'mantener_puestos' => true,
    'max_escenarios' => 20,
],
```

Si `config.php` no tiene la sección (instalación anterior), se usan estos valores de `config.ejemplo.php`.

## 9. Casos de referencia (pruebas)

`backend/tests/AsignacionTest.php` y `frontend/tests/asignacion.test.js` comprueban los mismos casos:

| Caso | Esperado |
|---|---|
| Un puesto, tres docentes (INV con 300 h, TU 250 h, CU 10 h) | Gana el catedrático; los demás sin plaza |
| Empate de categoría | Más horas primero; a igualdad, identificador menor |
| Invitado sin tutorías que ocupa un puesto | Excluido («pierde»); su puesto pasa a otro. Con tutorías lo mantiene |
| Despacho con reservado, ocupado no vinculado y un puesto por encima de la capacidad | Solo se reparte el puesto que cabe |
| Docente de FCIEN sin plazas en FCIEN | Sin plaza; no se le manda a ESEI |
| Matemáticas por departamento, aparte y con centro fijado | Zona, reparto y desajuste esperados en cada caso |
| Agrupación | El catedrático, al individual; los de la misma titulación, juntos |
| Mantener o no mantener | Se queda en su puesto o se reasigna; la prioridad puede quitar un puesto |
| Investigador sin POD | Va al centro de su departamento; sin centro, sin plaza |
| Determinismo | Entrada en otro orden ⇒ mismo resultado; categorías no listadas, al final |
| Escasez: 60 docentes, 25 puestos, 4 variantes | Un puesto por docente, solo puestos de la bolsa, siempre en su centro, capacidad y prioridad |

`backend/tests/EscenarioTest.php` comprueba lo mismo sobre los datos demo y por la API, en las cuatro variantes de política:
- reglas: exclusión, capacidad, centro, prioridad y orden;
- criterio de éxito: el desajuste no empeora;
- determinismo, y que la ocupación real no cambia;
- vuelta exacta al anterior y aviso de desactualizado;
- historial: conservar, podar y borrar;
- validaciones y tutorías.
