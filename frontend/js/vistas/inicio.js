/* PODSpace · Inicio: resumen del inventario (E1), del censo docente (E2) y de la ocupación actual (E3) */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  PS.vistas = PS.vistas || {};
  PS.vistas.inicio = {
    titulo: 'Inicio',
    render: function (cont) {
      cont.innerHTML = ui.cargando('Cargando resumen…');
      function cargar() {
        return Promise.all([
          PS.api.llamar('inventario', 'RESUMEN'),
          PS.api.llamar('censo', 'RESUMEN').then(function (r) { return r; }, function () { return null; }),
          PS.api.llamar('ocupacion', 'RESUMEN').then(function (r) { return r; }, function () { return null; })
        ]).then(function (rs) { pintar(rs[0].datos, rs[1] && rs[1].datos, rs[2] && rs[2].datos); }, function (e) { cont.innerHTML = ui.error(e, cargar); });
      }
      function bloqueCenso(c) {
        if (!c) { return ''; }
        var cab = '<div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mt-4 mb-3"><h2 class="h5 mb-0">Censo docente · curso ' + ui.esc(c.curso_academico) + '</h2>' +
          '<div class="d-flex gap-2"><a class="btn btn-sm btn-outline-primary" href="#/docentes">Ver docentes</a><a class="btn btn-sm btn-primary" href="#/pod"><i class="bi bi-cloud-upload me-1" aria-hidden="true"></i>Cargar POD</a></div></div>';
        if (!c.docentes) {
          return cab + '<div class="card shadow-sm"><div class="card-body">' + ui.vacio('bi-cloud-upload', 'Todavía no hay censo docente. Cargue el POD para crearlo.') + '</div></div>';
        }
        var max = c.por_titulacion.reduce(function (m, t) { return Math.max(m, t.horas); }, 0) || 1;
        var tits = c.por_titulacion.map(function (t) {
          return '<tr><th scope="row" class="fw-normal"><a href="#/docentes?titulacion_id=' + t.id + '&curso_academico=' + encodeURIComponent(c.curso_academico) + '">' + ui.esc(t.codigo) + '</a>' +
            ' <span class="small text-body-secondary">' + ui.esc(t.centro_codigo || 'sin centro') + '</span><div class="small text-body-secondary">' + ui.esc(t.nombre) + '</div></th>' +
            '<td class="text-end">' + t.docentes + '</td><td class="col-ocupacion"><div class="ocupacion"><div class="progress" role="img" aria-label="' + ui.numero(t.horas) + ' horas">' +
            '<div class="progress-bar bg-ocupado" style="width:' + Math.round(100 * t.horas / max) + '%"></div></div><span class="ocupacion-texto">' + ui.numero(t.horas) + ' h</span></div></td></tr>';
        }).join('');
        var cats = c.por_categoria.map(function (x) {
          return '<tr><th scope="row" class="fw-normal"><span class="badge text-bg-light border me-1">' + ui.esc(x.codigo) + '</span>' + ui.esc(x.nombre) + '</th><td class="text-end">' + x.docentes + '</td><td class="text-end">' + ui.numero(x.horas) + '</td></tr>';
        }).join('');
        return cab + '<div class="row g-3 mb-3">' +
          kpi(c.docentes, 'Docentes en el censo', '#/docentes') + kpi(c.docentes_con_pod, 'Con POD en el curso', '#/docentes?con_pod=si') +
          kpi(c.docentes_sin_pod, 'Sin POD en el curso', '#/docentes?con_pod=no') + kpi(ui.numero(c.horas_totales), 'Horas lectivas') +
          kpi(ui.numero(c.horas_media, 1), 'Horas por docente') + kpi(c.asignaturas, 'Asignaturas con POD', '#/asignaturas') + '</div>' +
          '<div class="row g-3"><div class="col-lg-7"><div class="card shadow-sm h-100"><div class="card-header bg-body"><h3 class="h6 mb-0">Horas por titulación</h3></div><div class="card-body">' +
          '<table class="table align-middle mb-0"><thead class="table-light"><tr><th scope="col">Titulación</th><th scope="col" class="text-end">Docentes</th><th scope="col">Horas</th></tr></thead><tbody>' + tits + '</tbody></table></div></div></div>' +
          '<div class="col-lg-5"><div class="card shadow-sm h-100"><div class="card-header bg-body"><h3 class="h6 mb-0">Docentes por categoría</h3></div><div class="card-body">' +
          '<table class="table table-sm mb-0"><thead class="table-light"><tr><th scope="col">Categoría</th><th scope="col" class="text-end">Docentes</th><th scope="col" class="text-end">Horas</th></tr></thead><tbody>' + cats + '</tbody></table>' +
          (c.ultima_importacion ? '<p class="small text-body-secondary mt-3 mb-0">Última carga: <a href="#/cargas/' + c.ultima_importacion.id + '">' + ui.esc(c.ultima_importacion.fichero) + '</a> · ' + ui.esc(ui.fecha(c.ultima_importacion.creada)) + '</p>' : '') +
          '</div></div></div></div>';
      }

      function bloqueOcupacion(o) {
        if (!o || !o.totales.puestos) { return ''; }
        var t = o.totales; var u = PS.ocupacionUI;
        var nDes = 0; Object.keys(o.desajustes).forEach(function (k) { nDes += o.desajustes[k]; });
        return '<div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mt-4 mb-3"><h2 class="h5 mb-0">Ocupación actual · curso ' + ui.esc(o.curso_academico) + '</h2>' +
          '<div class="d-flex gap-2"><a class="btn btn-sm btn-outline-primary" href="#/mayoria">Mayoría docente</a><a class="btn btn-sm btn-primary" href="#/ocupacion"><i class="bi bi-pie-chart me-1" aria-hidden="true"></i>Ver informe</a></div></div>' +
          '<div class="card shadow-sm"><div class="card-body"><div class="d-flex flex-wrap justify-content-between gap-2 mb-2">' + u.leyenda() + '</div>' + u.barraClases(t) +
          '<div class="row g-3 mt-1">' + u.CLASES.map(function (c) {
            return '<div class="col-6 col-md-4 col-xl"><a class="kpi kpi-enlace kpi-' + c.clave + '" href="#/ocupacion?clase=' + c.clave + '&pestana=puestos"><span class="kpi-valor">' + t[c.clave] + '</span><span class="kpi-etiqueta"><i class="bi ' + c.icono + ' me-1" aria-hidden="true"></i>' + ui.esc(c.etiqueta) + '</span></a></div>';
          }).join('') +
          '<div class="col-6 col-md-4 col-xl"><a class="kpi kpi-enlace kpi-error" href="#/ocupacion?pestana=desajustes"><span class="kpi-valor">' + nDes + '</span><span class="kpi-etiqueta"><i class="bi bi-exclamation-triangle me-1" aria-hidden="true"></i>Desajustes</span></a></div>' +
          '</div></div></div>';
      }

      function pintar(s, censo, ocupacion) {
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
          '<p class="text-body-secondary mb-0">Situación actual del inventario de despachos y del censo docente.</p></div>' +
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
          '</div></div>' + bloqueOcupacion(ocupacion) + bloqueCenso(censo);
      }
      function kpi(valor, etiqueta, enlace) {
        var dentro = '<span class="kpi-valor">' + valor + '</span><span class="kpi-etiqueta">' + etiqueta + '</span>';
        return '<div class="col-6 col-md-4 col-xl-2">' + (enlace ? '<a class="kpi kpi-enlace" href="' + enlace + '">' + dentro + '</a>' : '<div class="kpi">' + dentro + '</div>') + '</div>';
      }
      return cargar();
    }
  };
})(window.PS = window.PS || {});
