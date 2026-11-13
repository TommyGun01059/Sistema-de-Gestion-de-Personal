/* PODSpace · Inicio: resumen del inventario */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  PS.vistas = PS.vistas || {};
  PS.vistas.inicio = {
    titulo: 'Inicio',
    render: function (cont) {
      cont.innerHTML = ui.cargando('Cargando resumen…');
      function cargar() {
        return PS.api.llamar('inventario', 'RESUMEN').then(function (r) { pintar(r.datos); }, function (e) { cont.innerHTML = ui.error(e, cargar); });
      }
      function pintar(s) {
        var u = PS.sesion.usuario() || {};
        var porCentro = s.por_centro.map(function (c) {
          return '<tr><th scope="row"><a href="#/despachos?centro_id=' + c.id + '">' + ui.esc(c.codigo) + '</a><div class="small fw-normal text-body-secondary">' + ui.esc(c.nombre) + '</div></th>' +
            '<td class="text-end">' + c.despachos + '</td><td class="col-ocupacion">' + ui.barraOcupacion(c.ocupados, 0, c.puestos) + '</td></tr>';
        }).join('');
        var porTipo = s.por_tipologia.map(function (t) {
          return '<tr><th scope="row" class="fw-normal">' + ui.esc(t.etiqueta) + '</th><td class="text-end">' + t.despachos + '</td><td class="text-end">' + t.capacidad + '</td></tr>';
        }).join('');
        cont.innerHTML =
          '<div class="cabecera-vista"><div><h1 class="h3 mb-1">Hola, ' + ui.esc(u.nombre || 'responsable de espacios') + '</h1>' +
          '<p class="text-body-secondary mb-0">Situación actual del inventario de despachos.</p></div>' +
          '<a class="btn btn-primary" href="#/despachos"><i class="bi bi-door-open me-1" aria-hidden="true"></i>Ir a despachos</a></div>' +
          '<div class="row g-3 mb-4">' +
          kpi(s.centros, 'Centros', '#/centros') + kpi(s.edificios, 'Edificios', '#/edificios') + kpi(s.despachos, 'Despachos', '#/despachos') +
          kpi(s.capacidad_total, 'Puestos (capacidad)') + kpi(s.puestos_libres, 'Puestos libres') +
          kpi(String(s.porcentaje_ocupacion).replace('.', ',') + ' %', 'Ocupación') + '</div>' +
          '<div class="row g-3">' +
          '<div class="col-lg-7"><div class="card shadow-sm h-100"><div class="card-header bg-body"><h2 class="h6 mb-0">Ocupación por centro</h2></div><div class="card-body">' +
          (s.por_centro.length ? '<table class="table align-middle mb-0"><thead class="table-light"><tr><th scope="col">Centro</th><th scope="col" class="text-end">Despachos</th><th scope="col">Puestos ocupados</th></tr></thead><tbody>' + porCentro + '</tbody></table>'
            : ui.vacio('bi-bank', 'Todavía no hay centros. Empiece por «Centros».')) +
          '</div></div></div>' +
          '<div class="col-lg-5">' +
          '<div class="card shadow-sm h-100"><div class="card-header bg-body"><h2 class="h6 mb-0">Despachos por tipología</h2></div><div class="card-body">' +
          (s.por_tipologia.length ? '<table class="table table-sm mb-0"><thead class="table-light"><tr><th scope="col">Tipología</th><th scope="col" class="text-end">Despachos</th><th scope="col" class="text-end">Puestos</th></tr></thead><tbody>' + porTipo + '</tbody></table>'
            : '<p class="text-body-secondary mb-0">Sin despachos.</p>') + '</div></div>' +
          '</div></div>';
      }
      function kpi(valor, etiqueta, enlace) {
        var dentro = '<span class="kpi-valor">' + valor + '</span><span class="kpi-etiqueta">' + etiqueta + '</span>';
        return '<div class="col-6 col-md-4 col-xl-2">' + (enlace ? '<a class="kpi kpi-enlace" href="' + enlace + '">' + dentro + '</a>' : '<div class="kpi">' + dentro + '</div>') + '</div>';
      }
      return cargar();
    }
  };
})(window.PS = window.PS || {});
