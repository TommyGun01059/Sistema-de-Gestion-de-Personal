# PODSpace · Manual de usuario (E1)

Destinatario: **responsable de espacios** del centro. En la E1 la aplicación mantiene el inventario físico (centros, edificios, plantas, despachos) y la ocupación de cada despacho puesto a puesto.

## 1. Acceso

![Pantalla de acceso](img/01-acceso.png)

Entre con el usuario y la contraseña que le dio el administrador. La sesión dura 8 horas; al caducar, la aplicación vuelve a esta pantalla con un aviso. **Cerrar sesión** está en el menú con su nombre (arriba a la derecha).

En el **modo demo** la pantalla muestra las credenciales (`demo` / `demo1234`) y una franja amarilla avisa de que los datos son ficticios y solo se guardan en su navegador. *Reiniciar datos demo*, en el menú de usuario, vuelve a los datos iniciales.

## 2. Inicio

![Inicio](img/02-inicio.png)

- **Indicadores**: centros, edificios, despachos, puestos (capacidad total), puestos libres y porcentaje de ocupación.
- **Ocupación por centro**: puestos ocupados sobre capacidad en cada centro. Pulse el código del centro para ver sus despachos.
- **Despachos por tipología**: número de despachos y puestos de cada tipología.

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

Un despacho con puestos ocupados o reservados **no se puede borrar**.

## 6. En el móvil

![Vista móvil](img/07-movil.png)

El menú se recoge en el botón ☰, los filtros en el botón **Filtros** y las tablas se desplazan en horizontal.

## 7. Mensajes de error frecuentes

| Mensaje | Qué hacer |
|---|---|
| «Su sesión ha caducado» | Vuelva a entrar |
| «Ya existe … con ese código» | Use otro código o edite el existente |
| «No se puede borrar … porque tiene …» | Borre o mueva antes lo que contiene |
| «No se puede bajar la capacidad a …» | Libere puestos antes de reducirla |
| «No se puede contactar con la API» | El servidor no responde: avise al administrador |
