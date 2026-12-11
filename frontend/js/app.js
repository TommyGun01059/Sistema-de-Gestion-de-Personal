/*
 * PODSpace · Arranque y enrutado por hash (#/despachos/12?…)
 *
 * El enrutado por hash no necesita reglas en Apache, por eso el frontend
 * funciona en cualquier carpeta del DocumentRoot sin tocar el servidor.
 */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  var RUTAS = [
    { patron: /^\/?$/, vista: 'inicio', menu: 'inicio' },
    { patron: /^\/inicio$/, vista: 'inicio', menu: 'inicio' },
    { patron: /^\/login$/, vista: 'login' },
    { patron: /^\/centros$/, vista: 'centros', menu: 'centros' },
    { patron: /^\/edificios$/, vista: 'edificios', menu: 'edificios' },
    { patron: /^\/edificios\/(\d+)$/, vista: 'edificio', menu: 'edificios', params: ['id'] },
    { patron: /^\/despachos$/, vista: 'despachos', menu: 'despachos' },
    { patron: /^\/despachos\/(\d+)$/, vista: 'despacho', menu: 'despachos', params: ['id'] },
    // E2: POD y censo docente
    { patron: /^\/docentes$/, vista: 'docentes', menu: 'docentes' },
    { patron: /^\/docentes\/(\d+)$/, vista: 'docente', menu: 'docentes', params: ['id'] },
    { patron: /^\/pod$/, vista: 'cargaPod', menu: 'pod' },
    { patron: /^\/cargas$/, vista: 'cargas', menu: 'pod' },
    { patron: /^\/cargas\/(\d+)$/, vista: 'carga', menu: 'pod', params: ['id'] },
    { patron: /^\/departamentos$/, vista: 'departamentos', menu: 'catalogos' },
    { patron: /^\/categorias$/, vista: 'categorias', menu: 'catalogos' },
    { patron: /^\/titulaciones$/, vista: 'titulaciones', menu: 'catalogos' },
    { patron: /^\/asignaturas$/, vista: 'asignaturas', menu: 'catalogos' },
    // E3: mayoría docente y ocupación
    { patron: /^\/ocupacion$/, vista: 'ocupacion', menu: 'informes' },
    { patron: /^\/mayoria$/, vista: 'mayoria', menu: 'informes' },
    // E4: asignación de despachos por políticas
    { patron: /^\/asignacion$/, vista: 'asignacion', menu: 'asignacion' },
    // E5: tablas resumen y comparador de escenarios
    { patron: /^\/comparador$/, vista: 'comparador', menu: 'comparador' }
  ];

  function analizarHash() {
    var h = window.location.hash.replace(/^#/, '') || '/';
    var partes = h.split('?');
    var query = {};
    if (partes[1]) {
      partes[1].split('&').forEach(function (par) {
        var kv = par.split('=');
        if (kv[0]) { query[decodeURIComponent(kv[0])] = decodeURIComponent(kv[1] || ''); }
      });
    }
    for (var i = 0; i < RUTAS.length; i++) {
      var m = partes[0].match(RUTAS[i].patron);
      if (m) {
        var params = {};
        (RUTAS[i].params || []).forEach(function (n, j) { params[n] = m[j + 1]; });
        return { def: RUTAS[i], params: params, query: query };
      }
    }
    return null;
  }

  function pintarMenu(ruta) {
    var conSesion = PS.sesion.activa() && ruta && ruta.def.vista !== 'login';
    document.getElementById('barra').classList.toggle('d-none', !conSesion);
    document.querySelectorAll('[data-menu]').forEach(function (a) {
      var activo = ruta && a.getAttribute('data-menu') === ruta.def.menu;
      a.classList.toggle('active', activo);
      if (activo) { a.setAttribute('aria-current', 'page'); } else { a.removeAttribute('aria-current'); }
    });
    var u = PS.sesion.usuario();
    document.getElementById('nombre-usuario').textContent = u ? u.nombre : '';
  }

  function mostrar() {
    var ruta = analizarHash();
    var cont = document.getElementById('vista');
    if (!ruta) {
      pintarMenu(null);
      cont.innerHTML = ui.vacio('bi-signpost-split', 'Esta página no existe.') + '<p class="text-center"><a href="#/inicio">Volver al inicio</a></p>';
      return;
    }
    var vista = PS.vistas[ruta.def.vista];
    if (!vista.publica && !PS.sesion.activa()) {
      window.location.hash = '#/login';
      return;
    }
    if (ruta.def.vista === 'login' && PS.sesion.activa()) {
      window.location.hash = '#/inicio';
      return;
    }
    document.title = vista.titulo + ' · PODSpace';
    pintarMenu(ruta);
    // Cada vista pinta en un contenedor nuevo: si una vista anterior termina de
    // cargar después de cambiar de página, escribe en un nodo ya retirado y no
    // pisa la vista actual.
    cont.innerHTML = '';
    var lienzo = document.createElement('div');
    cont.appendChild(lienzo);
    cont.focus({ preventScroll: true });
    window.scrollTo(0, 0);
    vista.render(lienzo, ruta);
  }

  PS.app = { recargarVista: mostrar };

  document.addEventListener('DOMContentLoaded', function () {
    if (PS.api.modoDemo()) { document.getElementById('aviso-demo').classList.remove('d-none'); }
    PS.api.alCaducarSesion(function () { window.location.hash = '#/login?motivo=caducada'; });

    document.getElementById('salir').addEventListener('click', function () {
      var cerrar = function () { PS.sesion.cerrar(); window.location.hash = '#/login'; };
      PS.api.llamar('auth', 'LOGOUT').then(cerrar, cerrar);
    });
    var reiniciar = document.getElementById('reiniciar-demo');
    if (PS.api.modoDemo()) {
      reiniciar.parentElement.classList.remove('d-none');
      reiniciar.addEventListener('click', function () {
        ui.confirmar({ titulo: 'Reiniciar los datos de demostración', mensaje: 'Se perderán los cambios hechos en el modo demo y se recargarán los datos iniciales.', aceptar: 'Reiniciar', peligro: true })
          .then(function (si) { if (si) { PS.servidorMock.reiniciar(); ui.toast('Datos de demostración reiniciados.'); mostrar(); } });
      });
    }
    window.addEventListener('hashchange', mostrar);
    mostrar();
  });
})(window.PS = window.PS || {});
