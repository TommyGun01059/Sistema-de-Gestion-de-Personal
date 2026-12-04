/*
 * PODSpace · Cliente de la API REST
 *
 *   PS.api.llamar('despacho', 'SEARCH_BY', { centro_id: 1, pagina: 2 })
 *     → Promise con el cuerpo de la respuesta ({ ok, codigo, datos, paginacion? })
 *     → o rechaza con PS.ErrorApi { estado, codigo, mensaje, errores }
 *
 * Las consultas van por GET y las modificaciones por POST con JSON. El token
 * se envía en la cabecera Authorization con el esquema Bearer. En modo demo
 * las llamadas las atiende el servidor simulado (js/mock/servidor_mock.js).
 */
(function (PS) {
  'use strict';
  var CONFIG = window.PODSPACE_CONFIG || {};
  var ESCRITURA = ['ADD', 'EDIT', 'DELETE', 'LOGIN', 'LOGOUT', 'VALIDAR', 'APLICAR', 'DESCARTAR', 'VINCULAR', 'CALCULAR'];

  function ErrorApi(estado, codigo, mensaje, errores) {
    this.name = 'ErrorApi';
    this.estado = estado;
    this.codigo = codigo;
    this.message = mensaje;
    this.mensaje = mensaje;
    this.errores = errores || null;
  }
  ErrorApi.prototype = Object.create(Error.prototype);
  PS.ErrorApi = ErrorApi;

  var alCaducarSesion = function () {};

  function tratar(estado, cuerpo, controlador, accion) {
    if (cuerpo && cuerpo.ok) { return cuerpo; }
    var e = new ErrorApi(estado, (cuerpo && cuerpo.codigo) || 'ERROR', (cuerpo && cuerpo.mensaje) || 'Error ' + estado + ' en la API.', cuerpo && cuerpo.errores);
    if (estado === 401 && !(controlador === 'auth' && accion === 'LOGIN')) {
      PS.sesion.cerrar();
      alCaducarSesion(e);
    }
    throw e;
  }

  function llamarDemo(controlador, accion, params) {
    return new Promise(function (resolver) {
      // Pequeño retardo para que el modo demo se comporte como una red real
      setTimeout(function () {
        resolver(PS.servidorMock.atender(controlador, accion, params, PS.sesion.token()));
      }, 120);
    }).then(function (r) { return tratar(r.estado, r.cuerpo, controlador, accion); });
  }

  function llamarReal(controlador, accion, params, opcionesLlamada) {
    var base = CONFIG.API_URL || '../backend/index.php';
    var esEscritura = ESCRITURA.indexOf(accion) !== -1;
    var url = new URL(base, window.location.href);
    url.searchParams.set('controlador', controlador);
    url.searchParams.set('action', accion);

    var opciones = { method: esEscritura ? 'POST' : 'GET', headers: { Accept: 'application/json' } };
    if (esEscritura) {
      opciones.headers['Content-Type'] = 'application/json';
      opciones.body = JSON.stringify(params || {});
    } else {
      Object.keys(params || {}).forEach(function (k) {
        var v = params[k];
        if (v !== undefined && v !== null && v !== '') { url.searchParams.set(k, v); }
      });
    }
    var token = PS.sesion.token();
    if (token) { opciones.headers.Authorization = 'Bearer ' + token; }

    var controladorAbort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    if (controladorAbort) {
      opciones.signal = controladorAbort.signal;
      setTimeout(function () { controladorAbort.abort(); }, (opcionesLlamada && opcionesLlamada.tiempoEspera) || CONFIG.TIEMPO_ESPERA_MS || 15000);
    }

    return fetch(url.toString(), opciones).then(function (res) {
      return res.text().then(function (texto) {
        var cuerpo = null;
        try { cuerpo = texto ? JSON.parse(texto) : null; } catch (e) {
          throw new ErrorApi(res.status, 'RESPUESTA_NO_JSON',
            'La API no ha devuelto JSON (HTTP ' + res.status + '). Revise API_URL en config.js y que PHP esté activo.');
        }
        return tratar(res.status, cuerpo, controlador, accion);
      });
    }, function (e) {
      if (e && e.name === 'AbortError') {
        throw new ErrorApi(0, 'TIEMPO_AGOTADO', 'La API no ha respondido a tiempo. Inténtelo de nuevo.');
      }
      throw new ErrorApi(0, 'SIN_CONEXION', 'No se puede contactar con la API (' + base + '). Revise la conexión y API_URL en config.js.');
    });
  }

  PS.api = {
    modoDemo: function () { return !!CONFIG.MODO_DEMO; },
    /** opcionesLlamada (opcional): { tiempoEspera: ms } para operaciones largas como la carga del POD */
    llamar: function (controlador, accion, params, opcionesLlamada) {
      return CONFIG.MODO_DEMO ? llamarDemo(controlador, accion, params) : llamarReal(controlador, accion, params, opcionesLlamada);
    },
    alCaducarSesion: function (fn) { alCaducarSesion = fn; },

    // Catálogos (tipologías, tipos de ocupante…): se piden una vez por sesión
    _catalogos: null,
    catalogos: function () {
      if (!PS.api._catalogos) {
        PS.api._catalogos = PS.api.llamar('inventario', 'CATALOGOS').then(function (r) { return r.datos; }, function (e) {
          PS.api._catalogos = null;
          throw e;
        });
      }
      return PS.api._catalogos;
    },

    /** Trae todas las filas de un listado (para desplegables), página a página. */
    todos: function (controlador, filtros) {
      var acumulado = [];
      function pagina(n) {
        var p = Object.assign({ pagina: n, tam_pagina: 100 }, filtros || {});
        var accion = filtros && Object.keys(filtros).length ? 'SEARCH_BY' : 'SEARCH';
        return PS.api.llamar(controlador, accion, p).then(function (r) {
          acumulado = acumulado.concat(r.datos);
          return r.paginacion.pagina < r.paginacion.paginas ? pagina(n + 1) : acumulado;
        });
      }
      return pagina(1);
    }
  };
})(window.PS = window.PS || {});
