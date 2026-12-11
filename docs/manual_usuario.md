# PODSpace · Manual de usuario (E1 a E5)

Destinatario: **responsable de espacios** del centro. La aplicación mantiene:

- **E1:** el inventario físico (centros, edificios, plantas y despachos) y la ocupación de cada despacho puesto a puesto.
- **E2:** el **POD**, que se carga desde un CSV, y el **censo docente** que sale de él: profesorado, categorías, departamentos, titulaciones, asignaturas y horas lectivas.
- **E3:** la **mayoría docente** (titulación y centro en los que cada docente imparte más horas), la **población docente por centro** y el **informe de ocupación actual** de los despachos.
- **E4:** la **asignación de despachos** según la política de reparto (por titulación o por departamento), con escenarios que se pueden recuperar y conservar.
- **E5:** las **tablas de despachos necesarios frente a disponibles**, el **comparador de escenarios** y la **exportación en CSV y PDF**.

## 1. Acceso

![Pantalla de acceso](img/01-acceso.png)

Entre con el usuario y la contraseña que le dio el administrador. La sesión dura 8 horas; al caducar, la aplicación vuelve a esta pantalla con un aviso. **Cerrar sesión** está en el menú con su nombre (arriba a la derecha).

En el **modo demo** la pantalla muestra las credenciales (`demo` / `demo1234`) y una franja amarilla avisa de que los datos son ficticios y solo se guardan en su navegador. *Reiniciar datos demo*, en el menú de usuario, vuelve a los datos iniciales.

## 2. Inicio

![Inicio](img/02-inicio.png)

- **Indicadores**: centros, edificios, despachos, puestos (capacidad total), puestos libres y porcentaje de ocupación.
- **Ocupación por centro**: puestos ocupados sobre capacidad en cada centro. Pulse el código del centro para ver sus despachos.
- **Despachos por tipología**: número de despachos y puestos de cada tipología.
- **Ocupación actual** (E3): reparto de los puestos por clase (docente con POD, investigador/a, sin POD, reservado, libre) y número de desajustes. Cada cifra abre el informe ya filtrado.
- **Censo docente** del último curso con POD:
  - docentes en el censo, con y sin POD;
  - horas lectivas, total y media por docente;
  - horas por titulación (pulse una para ver sus docentes);
  - docentes por categoría;
  - enlace a la última carga del POD.

## 3. Centros, edificios y plantas

Las tres pantallas funcionan igual:

- **Nuevo …** abre el formulario. Los campos con `*` son obligatorios. Los errores se muestran debajo de cada campo, tanto los que detecta el navegador como los que devuelve el servidor (por ejemplo, «Ya existe un centro con ese código»).
- **Filtros** encima de la tabla: se aplican al momento. *Limpiar filtros* los quita. En el móvil se despliegan con el botón **Filtros**.
- **Ordenar**: pulse el título de una columna; si lo pulsa otra vez, invierte el orden.
- **Acciones** de cada fila: ver, editar y borrar (pide confirmación).
- **Borrar** solo funciona si no hay nada dentro: un centro con edificios, un edificio con plantas o una planta con despachos no se pueden borrar. El mensaje dice cuántos hay.

Las **plantas** se gestionan dentro de cada edificio (botón ver ⟶ *Nueva planta*):

![Detalle de edificio](img/06-edificio.png)

## 4. Despachos

![Listado de despachos](img/03-despachos.png)

- **Filtros**: centro → edificio → planta (cada uno limita las opciones del siguiente), tipología, **ocupación** (libres, parcialmente ocupados, completos) y código.
- La columna **Ocupación** muestra `ocupados/capacidad`, con una barra azul para los ocupados y ámbar para los reservados (`+1 res.`).

### Crear o editar un despacho

![Nuevo despacho](img/04-nuevo-despacho.png)

Elija centro, edificio y planta (en cascada), el código (único en la planta), la **capacidad** (número de puestos, de 1 a 12) y la tipología. La superficie y las observaciones son opcionales.

Al **cambiar la capacidad**:
- Si sube, se añaden puestos libres.
- Si baja, se quitan los puestos libres de número más alto.
- No se puede bajar por debajo de los puestos ocupados o reservados. Libere antes alguno.

## 5. Ocupación física de un despacho

![Ocupación de un despacho](img/05-ocupacion.png)

Pulse el código de un despacho (o el icono del ojo). Verá su ubicación, sus indicadores y una tarjeta por puesto. El estado se indica siempre **con texto e icono**, no solo con color:

| Estado | Significado |
|---|---|
| **Ocupado** | Tiene ocupante y tipo (docente, investigador, PAS, otro) |
| **Reservado** | Bloqueado para alguien (el ocupante es opcional) |
| **Libre** | Disponible |

Pulse un puesto para cambiar su estado o su ocupante. Un puesto ocupado necesita ocupante y tipo. Al marcarlo libre, esos datos se borran.

**Desde la E3**, el formulario del puesto tiene un desplegable **Docente del censo**. Si elige un docente, el nombre y el tipo se toman del censo, y el puesto cuenta como «Docente con POD» en el informe de ocupación. Cada tarjeta muestra también la **clase** del ocupante, su titulación y centro de mayoría y los **desajustes** (por ejemplo «Fuera de su centro»).

Un despacho con puestos ocupados o reservados **no se puede borrar**.

## 6. Carga del POD (E2)

El menú **Carga del POD** abre un asistente de cuatro pasos. Lo que se vaya a cargar **no toca el censo hasta el último paso**. Una carga validada que no se termina queda pendiente en el historial, y se puede retomar o descartar.

### Paso 1 · Fichero y columnas

![Elegir el fichero y las columnas](img/10-carga-fichero.png)

1. Escriba el **curso académico** (`2026/27`). Si el fichero trae la columna de curso, se propone sola.
2. Arrastre el CSV a la zona punteada o púlsela para elegirlo. La aplicación detecta la codificación (también la de Excel) y el separador.
3. Revise **Columnas del fichero**. Cada dato del POD se ha emparejado con una columna por el nombre de la cabecera. Si alguno no cuadra, elíjalo en el desplegable; debajo se ve un ejemplo del valor. Las obligatorias están marcadas con un asterisco.
4. Compruebe la **vista previa** y pulse **Validar el fichero**.

*Descargar plantilla* baja un CSV con las columnas esperadas. *Probar con el POD de ejemplo* y *Probar con un POD con errores* cargan ficheros de demostración. El formato completo está en [formato_pod.md](formato_pod.md).

### Paso 2 · Validación e informe de inconsistencias

![Informe de inconsistencias](img/11-carga-validacion.png)

- Los **indicadores** dan las filas leídas, válidas, rechazadas y con aviso, y los docentes y horas que se van a cargar.
- El **informe** muestra, por cada problema, la **fila** del fichero (la misma que en Excel), el **campo**, el **valor** y el **motivo**.
  - **Error:** la fila no se carga.
  - **Aviso:** la fila se carga, pero conviene revisarla.
  - Se puede filtrar y descargar en CSV para corregir el fichero.
- *Vista previa del censo* enseña los primeros docentes con sus horas.

Si hay filas rechazadas, puede corregir el fichero y **subir otro**, o **continuar** sin ellas.

### Paso 3 · Conciliación

![Conciliación](img/12-carga-conciliacion.png)

La aplicación compara el POD con lo que ya hay y **ya trae elegida la opción más probable**. Solo hay que cambiar lo que no sea correcto:

- **Valores que no están en el censo:** categoría, departamento o titulación.
  - Si es el mismo con otro nombre (p. ej. «Dpto. de Informática»), elija el existente (*Es INFORMATICA…*). Se ordenan por parecido.
  - Si es nuevo, se crea con el código propuesto, que se puede cambiar después en *Catálogos*.
- **Centros que no están en el inventario:** elija el equivalente o deje la titulación sin centro. Los centros se crean en *Centros* (E1), no desde el POD.
- **Datos distintos de los del censo:** un docente con otro nombre, correo, categoría o departamento. *Actualizar con el POD* o *Conservar lo del censo*, uno a uno o todos a la vez.
- **Qué hacer con el POD que ya hay del curso:**
  - *Sustituir todo el POD del curso* es lo normal con el POD completo. Si algún docente se fuera a quedar sin horas, se avisa y se puede ver la lista.
  - *Actualizar solo los docentes del fichero* es para un POD parcial, por ejemplo el de un departamento.

Pulse **Cargar el POD** y confirme. La carga es **todo o nada**: si algo falla, no se guarda ningún cambio.

### Paso 4 · Resultado

![Resultado de la carga](img/13-carga-resultado.png)

Resume lo que se ha hecho:

- filas cargadas y rechazadas;
- docentes nuevos, actualizados y conservados;
- categorías, departamentos, titulaciones y asignaturas creadas;
- valores asignados a registros existentes.

Desde aquí se va al censo o al informe.

### Historial de cargas

![Historial](img/14-historial.png)

*Catálogos → Historial de cargas del POD* lista cada fichero con su fecha, usuario, curso, estado (pendiente, aplicada o descartada), filas y horas. El ojo abre el **informe completo**. Si la carga está pendiente, abre el asistente en el paso 2 para terminarla o descartarla.

## 7. Censo docente (E2)

![Censo docente](img/08-docentes.png)

**Docentes** muestra el profesorado con su categoría, departamento, titulaciones en las que imparte y horas del curso.

- **Filtros:**
  - **curso** (por defecto, el último con POD);
  - departamento, categoría y titulación;
  - **POD**: *Con POD* o *Sin POD*, para los docentes del censo sin horas en el curso;
  - **Tutorías** (E4): *Con tutorías* o *Sin tutorías*;
  - búsqueda por nombre, identificador o correo.
- **Ordenar** por cualquier columna, por ejemplo por horas.
- **Nuevo docente**, **editar** y **borrar**. Un docente con horas en el POD no se puede borrar: quite antes su docencia.
- **Tutorías** (E4): en el formulario del docente. Por defecto, «Sí». Un **invitado** (categoría *Profesor/a Visitante*) **sin tutorías** no recibe despacho en la asignación. En la lista y en la ficha aparece la marca «sin tutorías».

### Ficha del docente

![Ficha del docente](img/09-docente.png)

- Datos del docente y **selector de curso**.
- **Horas por titulación**, con el peso de cada una sobre su total.
- **Docencia del POD**: asignaturas, grupos y horas. Se puede **añadir**, **editar** o **quitar** a mano, por ejemplo para corregir un error del POD sin volver a cargarlo. Las horas admiten coma (`22,5`).

### Catálogos

En el menú **Catálogos**:

- **Departamentos** y **Categorías**: el ojo lleva a sus docentes.
- **Titulaciones**: con el centro que las imparte. Se puede corregir el centro si quedó sin asignar.
- **Asignaturas**: filtrables por centro y titulación.

Se crean solos al cargar el POD, pero se pueden ajustar: renombrar, corregir códigos o asignar el centro de una titulación. No se puede borrar lo que tiene dependencias (un departamento con docentes, una titulación con asignaturas…). Tampoco un **centro** que imparte titulaciones.

## 8. Mayoría docente (E3)

![Mayoría docente](img/16-mayoria.png)

*Informes → Mayoría docente y población por centro.*

- **Población docente por centro**: una tarjeta por centro con:
  - docentes adscritos y horas impartidas en el centro;
  - docentes que imparten allí aunque estén adscritos a otro centro;
  - empates resueltos y reparto por categoría y titulación;
  - puestos del centro y **balance** (puestos − docentes adscritos; negativo = faltan puestos).

  *Ver docentes* filtra la lista por ese centro.
- **Reglas de cálculo y desempate**: despliegue el recuadro para ver las reglas en vigor. Se configuran en `config.php` y se explican en [mayoria_docente.md](mayoria_docente.md).
- **Lista de docentes**: titulación mayoritaria (horas y %), centro de adscripción y columna **Decisión**. Esa columna indica si hubo empate y qué regla lo resolvió, o si la titulación mayoritaria es de otro centro.
- **Filtros**: curso, centro de adscripción (o *Sin centro*), titulación mayoritaria, departamento, categoría, *Solo con empate*, *Titulación de otro centro* y búsqueda.

La **ficha del docente** tiene un recuadro **Mayoría docente** con:
- la titulación y el centro, con la explicación de cómo se decidió;
- las horas por centro (el centro de adscripción va resaltado);
- su **despacho actual**, con aviso si está fuera de su centro, si ocupa varios puestos o si no tiene despacho.

![Ficha con la mayoría docente](img/17-docente-mayoria.png)

## 9. Informe de ocupación de despachos (E3)

![Ocupación de despachos](img/15-informe-ocupacion.png)

*Informes → Ocupación de despachos* responde a: ¿quién ocupa hoy cada puesto y qué queda libre?

**Filtros:**
- **curso**, que decide quién tiene POD;
- **centro** y **edificio**;
- **titulación** (mayoritaria del ocupante);
- **estado del despacho**: libre, parcialmente ocupado o completo;
- **clase de puesto**;
- *Solo con desajustes*;
- búsqueda por ocupante, identificador, despacho o edificio.

**Indicadores**: puestos y una cifra por clase. Cada clase tiene un **icono, un texto y una trama propios**, no solo un color:

| Clase | Significa |
|---|---|
| Docente con POD | Docente del censo vinculado al puesto y con horas en el curso |
| Investigador/a | Personal investigador sin POD (tipo «investigador» o categoría investigadora) |
| Sin POD | PAS, docente sin horas en el curso u ocupante que no está en el censo |
| Reservado / Libre | Según el estado del puesto |

Pulse un indicador para ver solo esos puestos.

**Por centro**: despachos, puestos, cifra por clase, barra de reparto y, por mayoría docente, los docentes con POD adscritos, los que no tienen despacho y el **balance**. La fila *Total* coincide siempre con los indicadores. *Por edificio* (desplegable) da el mismo reparto por edificio.

**Desajustes**:
- ocupante no vinculado al censo;
- docente fuera de su centro de adscripción;
- docente con varios puestos;
- docente con POD sin despacho.

Pulse uno para ver la lista.

**Pestañas de detalle**:
- *Despachos*: estado, reparto y ocupantes;
- *Puestos*: ocupante, clase, mayoría docente, horas y desajustes;
- *Desajustes*: cada incidencia con una frase que la explica y el enlace al despacho o al docente.

**Botones**:
- **Exportar CSV** descarga el detalle de puestos con los filtros activos (separador `;`, abre en Excel).
- **Vincular ocupantes** une con el censo los puestos cuyo ocupante coincide con el nombre o el identificador de un único docente. Ignora tildes y mayúsculas, y no cambia los vínculos que ya existen.

## 10. Asignación de despachos (E4)

![Asignación de despachos](img/18-asignacion.png)

*Asignación* propone un despacho para cada profesor según la política elegida. El flujo es **elegir la política → calcular → revisar**. Cada cálculo se guarda como **escenario**. Es una propuesta: **no cambia la ocupación real** de los puestos.

### Elegir la política

- **Por titulación:** cada docente va al **centro de su mayoría docente** y se agrupa con su titulación.
- **Por departamento:** cada docente va al **centro de su departamento** y se agrupa con su departamento.
- **Departamentos que se reparten aparte** (solo por titulación): los marcados, por ejemplo **Matemáticas**, se reparten por departamento. Junto a cada uno se ve el centro al que irían.
- **Mantener puestos:** si un docente ya está en un puesto del centro que le corresponde, se queda en él.
- **Nombre del escenario** (opcional) y **Calcular asignación**.

*Reglas del motor* resume las reglas en vigor:
- el orden de prioridad: Catedráticos > Titulares > resto del profesorado > Investigadores; a igual nivel, más horas primero;
- la exclusión de invitados sin tutorías;
- qué puestos se reparten;
- que nunca se supera la capacidad.

El detalle está en [asignacion_despachos.md](asignacion_despachos.md).

### Revisar el resultado

- **Indicadores:**
  - asignados y docentes que mantienen su puesto;
  - docentes que cambian de puesto o reciben uno nuevo;
  - docentes **sin plaza** (no quedan puestos libres en su centro) y **excluidos**;
  - **desajuste con la mayoría docente** antes → después: cuántos docentes con POD quedan fuera del centro de su mayoría o sin despacho.

  Pulse un indicador para ver esos docentes.
- **Por centro:**
  - demanda (docentes que le corresponden) y puestos que se reparten;
  - asignados, sin plaza y libres;
  - **balance**: puestos − demanda; negativo = faltan puestos;
  - puestos **fijos**: reservados u ocupados por personas a las que no afecta el reparto.
- **Por prioridad:** el resultado de cada nivel.
- **Por profesor** (en el orden en que se reparten):
  - prioridad y horas;
  - centro y grupo;
  - puesto actual → puesto propuesto;
  - resultado: *Asignado*, *Sin plaza* o *Excluido*, con el cambio y el motivo.

  Filtros por centro, resultado, cambio, prioridad, departamento y búsqueda.
- **Por despacho:** cada despacho con sus puestos. Asignado, fijo (*no se reparte*) y libre se distinguen por icono y texto. Cuando cambia el ocupante se indica quién está ahora.

![Resultado por despacho](img/19-asignacion-despachos.png)

### Cambiar de política y volver al anterior

- Cambie la política y vuelva a **Calcular**: el nuevo escenario aparece sin recargar la página.
- **Volver al anterior** recupera el escenario que estaba viendo antes, exactamente igual, y pone el formulario con su política.
- Si los datos han cambiado desde que se calculó (POD, censo, puestos o reglas), el escenario lo indica con «desactualizado». Se sigue viendo tal como se calculó.

### Escenarios

- La lista **Escenarios** guarda los cálculos, los más recientes primero. Pulse uno para verlo.
- **Conservar** (chincheta): se guardan los últimos 20 escenarios sin conservar y los más antiguos se borran solos. Los conservados se guardan siempre.
- **Más:**
  - *Renombrar y notas*, por ejemplo para indicar para qué reunión es;
  - *Exportar informe (CSV)* y *Exportar informe (PDF)*: despachos necesarios frente a disponibles, resumen por edificio y la asignación de cada docente (ver el apartado 11);
  - *Borrar escenario*.
- **Comparar** abre el comparador con este escenario (y el anterior, si lo hay) ya marcados.

### Necesarios / disponibles (E5)

![Despachos necesarios frente a disponibles](img/20-necesarios-disponibles.png)

La tercera pestaña del escenario resume los despachos:
- **Por centro:**
  - *Puestos*: demanda, puestos disponibles para el reparto y **balance** (negativo = faltan puestos, en rojo y con el texto «faltan N puestos» para lectores de pantalla);
  - *Despachos*: **necesarios** (los mínimos del centro que dan puesto a toda su demanda, empezando por los que más puestos tienen para repartir), disponibles, ocupados y vacíos;
  - **ocupación** de los puestos que se reparten.

  Si un centro tiene déficit, los despachos necesarios son todos los disponibles.
- **Por edificio:** despachos, ocupados, vacíos, puestos, asignados, libres, fijos y ocupación.

## 11. Comparar escenarios y exportar (E5)

![Comparador de escenarios](img/21-comparador.png)

*Comparar* (en el menú, o el botón **Comparar** de un escenario) pone de 2 a 4 escenarios lado a lado.

1. **Marque los escenarios** en la lista de la izquierda. El orden en que los marca les da las letras **A, B, C, D**; **A es la base** y las diferencias se cuentan respecto a ella. Con 4 marcados no se pueden marcar más.
2. Pulse **Comparar**. La dirección de la página guarda la selección: puede recargar o guardarla como favorito.

Se ven:
- **Indicadores** de cada escenario: con puesto, sin plaza, excluidos, mantienen, cambian, nuevos, pierden, fuera del centro de su mayoría, puestos libres, despachos necesarios, despachos ocupados y déficit de puestos. Debajo de cada valor de B, C y D, la **diferencia con A**: flecha, número y «mejor» o «peor» cuando el indicador tiene un sentido claro (más asignados es mejor; más docentes sin plaza es peor). «=» significa igual que A.
- **Necesarios frente a disponibles por centro** en cada escenario: demanda / puestos y balance, y debajo «N de M despachos» y los docentes sin plaza.
- **Docentes** cuyo resultado o puesto cambia de un escenario a otro, con su puesto actual y el resultado en cada escenario. Las celdas que difieren de A van resaltadas y con la marca «distinto de A». Puede buscar por nombre, identificador o departamento y marcar *Mostrar también los que no cambian*.

![Docentes en el comparador](img/22-comparador-docentes.png)

Si compara escenarios de cursos distintos, o alguno está desactualizado, aparece un aviso encima.

**Exportar:** los botones **CSV** y **PDF** descargan la comparación (indicadores con sus diferencias, tabla por centro y docentes distintos). El informe de un solo escenario se exporta desde *Asignación → Más*.
- El **CSV** usa `;` y se abre directamente en Excel.
- El **PDF** es A4 apaisado, con la fecha y el número de página al pie.
- En el **modo demo** el PDF se sustituye por el mismo informe, que se abre en una ventana nueva para imprimirlo o «Guardar como PDF». Si el navegador bloquea la ventana, se descarga como HTML.

## 12. En el móvil

![Vista móvil](img/07-movil.png)

El menú se recoge en el botón ☰ (en pantallas de menos de 1200 px), los filtros en el botón **Filtros** y las tablas se desplazan en horizontal. El asistente de carga también funciona en el móvil.

## 13. Mensajes de error frecuentes

| Mensaje | Qué hacer |
|---|---|
| «Su sesión ha caducado» | Vuelva a entrar |
| «Ya existe … con ese código» | Use otro código o edite el existente |
| «No se puede borrar … porque tiene …» | Borre o mueva antes lo que contiene |
| «No se puede bajar la capacidad a …» | Libere puestos antes de reducirla |
| «No se puede contactar con la API» | El servidor no responde: avise al administrador |
| «Faltan columnas obligatorias…» (carga del POD) | Asigne la columna a mano en el paso 1 o revise la cabecera del CSV |
| «El fichero ocupa … y el máximo es …» | Divida el POD o pida al administrador que suba `pod.max_bytes` |
| «El valor de «Docente del censo» no existe» | El docente se borró mientras editaba: vuelva a abrir el puesto |
| «Elija entre 2 y 4 escenarios distintos» (comparador) | Marque al menos dos escenarios y como máximo cuatro |
| «El navegador ha bloqueado la ventana del informe» (modo demo) | Permita las ventanas emergentes de la página o abra el HTML descargado |
| «No existe el departamento…» al calcular | Un departamento marcado «aparte» se ha borrado: recargue la página |
| Muchos docentes «sin plaza» | Faltan puestos en su centro: mire el balance por centro. Pruebe la otra política o revise los puestos reservados |
| «Esta carga ya está aplicada» | La carga ya se hizo: si quiere repetirla, vuelva a subir el fichero |
