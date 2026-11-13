/*
 * PODSpace · Configuración del frontend
 *
 * Es el ÚNICO fichero del frontend que se edita en la instalación (el
 * instalador lo rellena). Las rutas relativas se resuelven desde index.html,
 * así que el frontend funciona en cualquier nivel del DocumentRoot.
 */
window.PODSPACE_CONFIG = {
  // URL de la API: relativa a index.html (p. ej. '../api/index.php') o absoluta.
  API_URL: '../backend/index.php',

  // true = funciona sin backend, con datos de demostración simulados en el navegador.
  MODO_DEMO: false,

  // Filas por página en los listados (la API admite como máximo 100).
  TAM_PAGINA: 10,

  // Tiempo máximo de espera de cada llamada a la API, en milisegundos.
  TIEMPO_ESPERA_MS: 15000
};
