/* PODSpace · Acceso (obtiene el token Bearer) */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  PS.vistas = PS.vistas || {};
  PS.vistas.login = {
    titulo: 'Acceso',
    publica: true,
    render: function (cont, ruta) {
      var demo = PS.api.modoDemo();
      var motivo = ruta.query && ruta.query.motivo === 'caducada'
        ? '<div class="alert alert-warning small" role="alert">Su sesión ha caducado. Vuelva a entrar.</div>' : '';
      cont.innerHTML =
        '<div class="acceso"><div class="card shadow-sm acceso-tarjeta"><div class="card-body p-4">' +
        '<div class="text-center mb-4"><img src="img/logo.svg" alt="" width="56" height="56"><h1 class="h4 mt-2 mb-1">PODSpace</h1>' +
        '<p class="text-body-secondary small mb-0">Despachos del profesorado según el POD</p></div>' + motivo +
        (demo ? '<div class="alert alert-info small" role="note"><i class="bi bi-info-circle me-1" aria-hidden="true"></i>Modo demo: use <strong>' +
          ui.esc(PS.servidorMock.credenciales.login) + '</strong> / <strong>' + ui.esc(PS.servidorMock.credenciales.clave) + '</strong>. Los datos son ficticios.</div>' : '') +
        '<div class="alert alert-danger d-none" role="alert" data-error></div>' +
        '<form novalidate><div class="mb-3"><label class="form-label" for="login">Usuario</label>' +
        '<input class="form-control" id="login" name="login" autocomplete="username" required></div>' +
        '<div class="mb-4"><label class="form-label" for="clave">Contraseña</label>' +
        '<input class="form-control" type="password" id="clave" name="clave" autocomplete="current-password" required></div>' +
        '<button class="btn btn-primary w-100" type="submit"><span class="spinner-border spinner-border-sm me-2 d-none" aria-hidden="true"></span>Entrar</button></form>' +
        '</div></div><p class="small text-body-secondary text-center mt-3">JAST Software<span data-version></span></p></div>';

      // La versión sale de la API (sistema/PING): así el pie no se queda desfasado de una entrega a otra
      PS.api.llamar('sistema', 'PING').then(function (r) {
        var v = cont.querySelector('[data-version]');
        if (v && r.datos && r.datos.version) { v.textContent = ' · PODSpace ' + r.datos.version; }
      }, function () { /* sin API: solo «JAST Software» */ });

      var form = cont.querySelector('form');
      var error = cont.querySelector('[data-error]');
      var boton = form.querySelector('button');
      if (demo) { form.login.value = PS.servidorMock.credenciales.login; }
      setTimeout(function () { (demo ? form.clave : form.login).focus(); }, 0);

      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        error.classList.add('d-none');
        ['login', 'clave'].forEach(function (n) { form[n].classList.remove('is-invalid'); });
        boton.disabled = true;
        boton.querySelector('.spinner-border').classList.remove('d-none');
        PS.api.llamar('auth', 'LOGIN', { login: form.login.value.trim(), clave: form.clave.value }).then(function (r) {
          PS.sesion.guardar(r.datos);
          PS.api._catalogos = null;
          window.location.hash = '#/inicio';
        }, function (e) {
          error.textContent = e.mensaje;
          error.classList.remove('d-none');
          Object.keys(e.errores || {}).forEach(function (n) { if (form[n]) { form[n].classList.add('is-invalid'); } });
          form.clave.select();
        }).then(function () {
          boton.disabled = false;
          boton.querySelector('.spinner-border').classList.add('d-none');
        });
      });
    }
  };
})(window.PS = window.PS || {});
