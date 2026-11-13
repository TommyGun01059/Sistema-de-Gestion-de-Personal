/*
 * PODSpace · Sesión: guarda el token Bearer mientras la pestaña está abierta
 * (sessionStorage). Si el navegador no permite almacenamiento, se guarda en
 * memoria y la sesión dura hasta recargar.
 */
(function (PS) {
  'use strict';
  var CLAVE = 'podspace-sesion';
  var enMemoria = null;

  function leer() {
    try {
      var s = window.sessionStorage.getItem(CLAVE);
      return s ? JSON.parse(s) : enMemoria;
    } catch (e) {
      return enMemoria;
    }
  }

  PS.sesion = {
    guardar: function (datos) {
      enMemoria = datos;
      try { window.sessionStorage.setItem(CLAVE, JSON.stringify(datos)); } catch (e) { /* solo en memoria */ }
    },
    token: function () {
      var s = leer();
      return s ? s.token : null;
    },
    usuario: function () {
      var s = leer();
      return s ? s.usuario : null;
    },
    activa: function () {
      var s = leer();
      if (!s || !s.token) { return false; }
      return !s.expira || new Date(s.expira).getTime() > Date.now();
    },
    cerrar: function () {
      enMemoria = null;
      try { window.sessionStorage.removeItem(CLAVE); } catch (e) { /* nada */ }
    }
  };
})(window.PS = window.PS || {});
