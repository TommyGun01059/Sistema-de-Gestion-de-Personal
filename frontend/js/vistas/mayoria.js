/*
 * PODSpace · Mayoría docente (RF-04, E3)
 *
 * Titulación y centro en los que cada docente imparte más horas, con la regla
 * que deshizo los empates, y censo de población docente por centro.
 */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  var TEXTO_REGLA = {
    horas: 'Más horas', centro_despacho: 'Centro del despacho', centro_mayoritario: 'Centro con más horas',
    mas_asignaturas: 'Más asignaturas', codigo: 'Orden de código', centro_titulacion: 'Centro de la titulación', titulacion: 'Centro de la titulación'
  };
  PS.textoRegla = function (r) { return TEXTO_REGLA[r] || r || ''; };

  /** Explicación corta de cómo se decidió (para tablas y ficha). */
  PS.decisionMayoria = function (m) {
    var partes = [];
    if (m.empate_titulacion) { partes.push('<span class="badge text-bg-warning-subtle border border-warning-subtle text-warning-emphasis"><i class="bi bi-intersect me-1" aria-hidden="true"></i>Empate de titulación · ' + ui.esc(PS.textoRegla(m.regla_titulacion)) + '</span>'); }
    if (m.empate_centro) { partes.push('<span class="badge text-bg-warning-subtle border border-warning-subtle text-warning-emphasis"><i class="bi bi-intersect me-1" aria-hidden="true"></i>Empate de centro · ' + ui.esc(PS.textoRegla(m.regla_centro)) + '</span>'); }
    if (m.titulacion_en_otro_centro) { partes.push('<span class="badge text-bg-light border"><i class="bi bi-signpost-split me-1" aria-hidden="true"></i>Titulación de otro centro</span>'); }
    return partes.join(' ') || '<span class="text-body-tertiary small">Sin empate</span>';
  };

  var cursoPoblacion = null;

  function pintarPoblacion(zona, d) {
    var tarjetas = d.centros.map(function (c) {
      var cats = c.por_categoria.slice(0, 4).map(function (x) { return '<span class="badge text-bg-light border me-1">' + ui.esc(x.codigo) + ' ' + x.docentes + '</span>'; }).join('');
      var tits = c.por_titulacion.slice(0, 4).map(function (x) { return '<span class="badge rounded-pill text-bg-light border me-1">' + ui.esc(x.codigo) + ' ' + x.docentes + '</span>'; }).join('');
      return '<div class="col-md-6 col-xl-4"><div class="card shadow-sm h-100 tarjeta-centro"><div class="card-body">' +
        '<div class="d-flex justify-content-between align-items-start gap-2 mb-2"><div><h3 class="h6 mb-0">' + ui.esc(c.codigo) + '</h3><div class="small text-body-secondary">' + ui.esc(c.nombre) + '</div></div>' +
        '<a class="btn btn-sm btn-outline-primary text-nowrap" href="#/mayoria?centro_id=' + c.centro_id + (d.curso_academico ? '&curso_academico=' + encodeURIComponent(d.curso_academico) : '') + '" aria-label="Ver los docentes adscritos a ' + ui.esc(c.codigo) + '">Ver docentes</a></div>' +
        '<dl class="row small mb-2 datos-centro">' +
        '<dt class="col-8">Docentes adscritos</dt><dd class="col-4 text-end fw-semibold">' + c.docentes_adscritos + '</dd>' +
        '<dt class="col-8">Horas en el centro</dt><dd class="col-4 text-end">' + ui.numero(c.horas_en_el_centro) + '</dd>' +
        '<dt class="col-8">Docentes que imparten aquí</dt><dd class="col-4 text-end">' + c.docentes_que_imparten + '</dd>' +
        '<dt class="col-8">Empates resueltos</dt><dd class="col-4 text-end">' + c.empates + '</dd>' +
        '<dt class="col-8">Puestos en despachos</dt><dd class="col-4 text-end">' + c.puestos + '</dd>' +
        '<dt class="col-8">Balance puestos − adscritos</dt><dd class="col-4 text-end"><span class="balance' + (c.balance < 0 ? ' balance-falta' : '') + '">' + (c.balance > 0 ? '+' : '') + c.balance + '</span></dd></dl>' +
        (cats ? '<div class="small mb-1"><span class="text-body-secondary">Categorías:</span> ' + cats + '</div>' : '') +
        (tits ? '<div class="small"><span class="text-body-secondary">Titulaciones:</span> ' + tits + '</div>' : '') +
        '</div></div></div>';
    }).join('');
    var r = d.reglas;
    zona.innerHTML =
      '<div class="d-flex flex-wrap justify-content-between align-items-baseline gap-2 mb-2"><h2 class="h5 mb-0">Población docente por centro · ' + ui.esc(d.curso_academico) + '</h2>' +
      '<span class="small text-body-secondary">' + d.docentes_con_pod + ' docentes con POD' + (d.docentes_sin_centro ? ' · ' + d.docentes_sin_centro + ' sin centro' : '') + '</span></div>' +
      '<div class="row g-3 mb-3">' + tarjetas + '</div>' +
      '<details class="card shadow-sm mb-3"><summary class="card-header bg-body"><h2 class="h6 mb-0 d-inline"><i class="bi bi-sliders me-1" aria-hidden="true"></i>Reglas de cálculo y desempate</h2></summary><div class="card-body small">' +
      '<p class="mb-2"><strong>Titulación mayoritaria:</strong> la titulación en la que imparte más horas (al céntimo de hora). Si hay empate se aplican, en orden:</p><ol class="mb-3">' +
      r.desempate_titulacion.map(function (x) { return '<li>' + ui.esc(x.descripcion) + '</li>'; }).join('') + '</ol>' +
      '<p class="mb-2"><strong>Centro de adscripción:</strong> ' + ui.esc(r.centro_descripcion).toLowerCase() + '.' + (r.desempate_centro.length ? ' Si hay empate:' : '') + '</p>' +
      (r.desempate_centro.length ? '<ol class="mb-3">' + r.desempate_centro.map(function (x) { return '<li>' + ui.esc(x.descripcion) + '</li>'; }).join('') + '</ol>' : '') +
      '<p class="mb-0 text-body-secondary">Las reglas se configuran en <code>config/config.php</code> → <code>mayoria</code>. La última («código») siempre decide, así que el resultado es único y reproducible.</p>' +
      '</div></details>';
  }

  PS.vistas = PS.vistas || {};
  PS.vistas.mayoria = PS.crud.crearVista({
    controlador: 'mayoria', entidad: 'docente', titulo: 'Mayoría docente', icono: 'bi-diagram-2', soloLectura: true, clave: 'mayoria',
    descripcion: 'Titulación y centro en los que cada docente imparte más horas, y población docente por centro.', ordenDefecto: 'nombre',
    textoVacio: 'No hay POD en este curso. Cargue el POD para calcular la mayoría docente.',
    antesDeTabla: '<div data-zona="poblacion" aria-live="polite"></div><h2 class="h5 mb-2">Docentes</h2>',
    nombreFila: function (f) { return f.nombre + ' (' + f.identificador + ')'; },
    enlaceFila: function (f) { return '#/docentes/' + f.id + '?curso_academico=' + encodeURIComponent(f.curso_academico); },
    filtros: [
      { nombre: 'curso_academico', etiqueta: 'Curso', tipo: 'select', ancho: 'col-6 col-md-4 col-lg-2', todos: 'Último con POD', cargarOpciones: function () { return PS.opciones.cursos(); } },
      { nombre: 'centro_id', etiqueta: 'Centro de adscripción', tipo: 'select', ancho: 'col-6 col-md-4 col-lg-2', cargarOpciones: function () {
        return PS.opciones.centros().then(function (l) { return l.concat([{ valor: 0, etiqueta: 'Sin centro' }]); });
      } },
      { nombre: 'titulacion_id', etiqueta: 'Titulación mayoritaria', tipo: 'select', ancho: 'col-6 col-md-4 col-lg-2', todos: 'Todas', cargarOpciones: function () { return PS.opciones.titulaciones(); } },
      { nombre: 'departamento_id', etiqueta: 'Departamento', tipo: 'select', ancho: 'col-6 col-md-4 col-lg-2', cargarOpciones: function () { return PS.opciones.departamentos(); } },
      { nombre: 'categoria_id', etiqueta: 'Categoría', tipo: 'select', ancho: 'col-6 col-md-4 col-lg-2', todos: 'Todas', cargarOpciones: function () { return PS.opciones.categorias(); } },
      { nombre: 'empate', etiqueta: 'Empates', tipo: 'select', ancho: 'col-6 col-md-4 col-lg-2', opciones: [{ valor: 'si', etiqueta: 'Solo con empate' }] },
      { nombre: 'otro_centro', etiqueta: 'Titulación', tipo: 'select', ancho: 'col-6 col-md-4 col-lg-2', todos: 'Cualquiera', opciones: [{ valor: 'si', etiqueta: 'De otro centro' }] },
      { nombre: 'q', etiqueta: 'Buscar', tipo: 'texto', marcador: 'Nombre o identificador', ancho: 'col-md-6 col-lg-4' }
    ],
    columnas: [
      { etiqueta: 'Docente', orden: 'nombre', render: function (f) {
        return '<a class="fw-semibold text-nowrap" href="#/docentes/' + f.id + '?curso_academico=' + encodeURIComponent(f.curso_academico) + '">' + ui.esc(f.nombre) + '</a>' +
          '<div class="small text-body-secondary text-nowrap">' + ui.esc(f.identificador) + ' · <span title="' + ui.esc(f.categoria_nombre) + '">' + ui.esc(f.categoria_codigo) + '</span></div>';
      } },
      { etiqueta: 'Horas', orden: 'horas', clase: 'text-end', render: function (f) { return '<span class="fw-semibold">' + ui.numero(f.horas) + '</span>'; } },
      { etiqueta: 'Titulación mayoritaria', orden: 'titulacion', render: function (f) {
        return '<span class="badge text-bg-light border me-1">' + ui.esc(f.titulacion_codigo) + '</span><span class="small">' + ui.esc(f.titulacion_nombre || '') + '</span>' +
          '<div class="small text-body-secondary">' + ui.numero(f.titulacion_horas) + ' h</div>';
      } },
      { etiqueta: '% horas', orden: 'porcentaje', clase: 'text-end col-peso', render: function (f) {
        return '<div class="ocupacion"><div class="progress" role="img" aria-label="' + ui.numero(f.titulacion_porcentaje, 1) + ' % de sus horas"><div class="progress-bar bg-ocupado" style="width:' + f.titulacion_porcentaje + '%"></div></div>' +
          '<span class="ocupacion-texto">' + ui.numero(f.titulacion_porcentaje, 1) + ' %</span></div>';
      } },
      { etiqueta: 'Centro', orden: 'centro', render: function (f) {
        return f.centro_codigo ? '<span class="fw-semibold">' + ui.esc(f.centro_codigo) + '</span><div class="small text-body-secondary">' + ui.numero(f.centro_porcentaje, 1) + ' % de sus horas</div>'
          : '<span class="badge text-bg-light border">Sin centro</span>';
      } },
      { etiqueta: 'Decisión', render: function (f) { return PS.decisionMayoria(f); } }
    ],
    alCargar: function (r, filtros, cont) {
      var zona = cont.querySelector('[data-zona="poblacion"]');
      var curso = filtros.curso_academico || '';
      if (cursoPoblacion === curso && zona.innerHTML) { return; }
      cursoPoblacion = curso;
      zona.innerHTML = ui.cargando('Calculando la población por centro…');
      PS.api.llamar('mayoria', 'CENTROS', curso ? { curso_academico: curso } : {}).then(function (x) { pintarPoblacion(zona, x.datos); }, function (e) { zona.innerHTML = ui.error(e); });
    }
  });
})(window.PS = window.PS || {});
