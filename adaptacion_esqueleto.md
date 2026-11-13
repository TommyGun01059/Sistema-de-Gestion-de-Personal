# Adaptar PODSpace E1 al esqueleto del cliente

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

## 4. Frontend y prototipo

- Las pantallas siguen la navegación del prototipo (Inicio · Centros · Edificios · Despachos).
- **Revisar** contra los mockups aprobados: textos, orden de columnas y colores (definidos como variables en `css/app.css`).
- El **modo demo** (`MODO_DEMO: true`) sirve para enseñar el prototipo funcionando sin servidor; el servidor simulado (`js/mock/servidor_mock.js`) reproduce las reglas de la API y sus códigos de error.

## 5. Checklist antes de entregar

- [ ] Cambiar el nombre de los parámetros o del formato si el esqueleto lo exige, en PHP y en `api.js` a la vez.
- [ ] Pasar las pruebas: `vendor/bin/phpunit` (API) y `npm test` (frontend).
- [ ] Instalar en una Debian 11 limpia con `sudo ./instalar.sh --demo` y hacer el recorrido del manual de usuario.
- [ ] Comprobar que `config.php` de desarrollo **no** va en el zip (`empaquetar.sh` lo excluye).
- [ ] Revisar los datos demo: están anonimizados («Docente 001»…), sin nombres reales.
