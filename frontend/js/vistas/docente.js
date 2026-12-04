/* PODSpace · Ficha de un docente: datos del censo y desglose de su POD por titulación y asignatura */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  function formularioDocencia(docente, curso, fila) {
    return {
      valores: fila ? { asignatura_id: fila.asignatura_id, grupo: fila.grupo, horas: fila.horas } : {},
      fijos: { docente_id: docente.id, curso_academico: curso },
      campos: [
        { nombre: 'asignatura_id', etiqueta: 'Asignatura', tipo: 'select', requerido: true, ancho: 'col-12', cargarOpciones: function () { return PS.opciones.asignaturas(); } },
        { nombre: 'grupo', etiqueta: 'Grupo', ancho: 'col-md-6', atributos: { maxlength: 20, autocomplete: 'off' }, ayuda: 'Opcional, p. ej. T1 o P2.' },
        { nombre: 'horas', etiqueta: 'Horas', requerido: true, ancho: 'col-md-6', atributos: { inputmode: 'decimal', autocomplete: 'off' }, ayuda: 'Admite decimales con coma, p. ej. 22,5.' }
      ]
    };
  }

  /** E3: mayoría docente (titulación y centro) y despacho actual. */
  function bloqueMayoria(d) {
    var m = d.mayoria;
    var puestos = d.puestos || [];
    var despacho = puestos.length ? puestos.map(function (p) {
      var fuera = m && m.centro_id !== null && p.centro_id !== m.centro_id;
      return '<li><a href="#/despachos/' + p.despacho_id + '">' + ui.esc(p.centro_codigo + ' · ' + p.edificio_codigo + ' · ' + p.despacho_codigo) + '</a> · puesto ' + p.numero +
        (p.estado === 'reservado' ? ' <span class="badge text-bg-light border">reservado</span>' : '') +
        (fuera ? ' <span class="desajuste"><i class="bi bi-signpost-split" aria-hidden="true"></i>Fuera de su centro</span>' : '') + '</li>';
    }).join('') : '';
    var despachoHtml = '<h3 class="h6 mt-3">Despacho actual</h3>' + (despacho ? '<ul class="mb-0 small">' + despacho + '</ul>' + (puestos.length > 1 ? '<p class="small mb-0 mt-1"><span class="desajuste"><i class="bi bi-files" aria-hidden="true"></i>Varios puestos</span></p>' : '')
      : '<p class="small mb-0">' + (m ? '<span class="desajuste"><i class="bi bi-house-x" aria-hidden="true"></i>Sin despacho</span> Tiene POD pero no ocupa ningún puesto.' : 'No ocupa ningún puesto vinculado al censo.') + '</p>');
    if (!m) {
      return '<div class="card shadow-sm mb-3"><div class="card-header bg-body"><h2 class="h6 mb-0"><i class="bi bi-diagram-2 me-1" aria-hidden="true"></i>Mayoría docente</h2></div><div class="card-body">' +
        '<p class="small text-body-secondary mb-0">Sin horas en este curso: no se calcula titulación ni centro de adscripción.</p>' + despachoHtml + '</div></div>';
    }
    var exp = PS.mayoria.explicar(m);
    var centros = m.por_centro.map(function (c) {
      return '<tr' + (c.centro_id === m.centro_id ? ' class="fila-elegida"' : '') + '><th scope="row" class="fw-normal">' + ui.esc(c.codigo) +
        (c.centro_id === m.centro_id ? ' <span class="badge text-bg-primary">Adscripción</span>' : '') + '</th><td class="text-end">' + c.titulaciones + '</td>' +
        '<td class="text-end">' + ui.numero(c.horas) + '</td><td class="text-end">' + ui.numero(c.porcentaje, 1) + ' %</td></tr>';
    }).join('');
    return '<div class="card shadow-sm mb-3"><div class="card-header bg-body d-flex flex-wrap justify-content-between gap-2 align-items-center">' +
      '<h2 class="h6 mb-0"><i class="bi bi-diagram-2 me-1" aria-hidden="true"></i>Mayoría docente · ' + ui.esc(d.curso_academico) + '</h2><div>' + PS.decisionMayoria(m) + '</div></div><div class="card-body"><div class="row g-3">' +
      '<div class="col-md-6"><dl class="mb-0"><dt class="small text-body-secondary">Titulación mayoritaria</dt><dd class="mb-2"><span class="badge text-bg-light border me-1">' + ui.esc(m.titulacion_codigo) + '</span>' +
      ui.numero(m.titulacion_horas) + ' h · ' + ui.numero(m.titulacion_porcentaje, 1) + ' %<div class="small text-body-secondary">' + ui.esc(exp.titulacion) + '</div></dd>' +
      '<dt class="small text-body-secondary">Centro de adscripción</dt><dd class="mb-0">' + (m.centro_codigo ? '<span class="fw-semibold">' + ui.esc(m.centro_codigo) + '</span> · ' + ui.numero(m.centro_horas) + ' h · ' + ui.numero(m.centro_porcentaje, 1) + ' %' +
        '<div class="small text-body-secondary">' + ui.esc(exp.centro) + '</div>' : 'Sin centro (solo titulaciones sin centro)') + '</dd></dl>' + despachoHtml + '</div>' +
      '<div class="col-md-6">' + (centros ? '<div class="table-responsive"><table class="table table-sm align-middle mb-0"><caption class="visually-hidden">Horas por centro</caption><thead class="table-light"><tr><th scope="col">Centro</th><th scope="col" class="text-end">Tit.</th><th scope="col" class="text-end">Horas</th><th scope="col" class="text-end">%</th></tr></thead><tbody>' + centros + '</tbody></table></div>' : '') +
      '</div></div></div></div>';
  }

  PS.vistas = PS.vistas || {};
  PS.vistas.docente = {
    titulo: 'Docente',
    render: function (cont, ruta) {
      var id = parseInt(ruta.params.id, 10);
      var curso = (ruta.query && ruta.query.curso_academico) || '';
      cont.innerHTML = ui.cargando('Cargando docente…');

      function cargar() {
        return Promise.all([
          PS.api.llamar('docente', 'SHOWCURRENT', { id: id, curso_academico: curso }),
          PS.api.llamar('censo', 'CURSOS')
        ]).then(function (rs) { pintar(rs[0].datos, rs[1].datos.cursos); }, function (e) { cont.innerHTML = ui.error(e, cargar); });
      }

      function pintar(d, cursos) {
        curso = d.curso_academico;
        document.title = d.nombre + ' · PODSpace';
        var total = d.horas || 0;
        var opcionesCurso = cursos.slice();
        (d.cursos || []).forEach(function (c) { if (opcionesCurso.indexOf(c) === -1) { opcionesCurso.push(c); } });
        opcionesCurso.sort().reverse();

        var porTit = (d.por_titulacion || []).map(function (t) {
          var pct = total ? Math.round(1000 * t.horas / total) / 10 : 0;
          return '<tr><th scope="row" class="fw-normal"><span class="badge text-bg-light border me-1">' + ui.esc(t.codigo) + '</span>' +
            '<span class="small text-body-secondary">' + ui.esc(t.centro_codigo || 'sin centro') + '</span><div class="small">' + ui.esc(t.nombre) + '</div></th>' +
            '<td class="text-end">' + t.asignaturas + '</td><td class="text-end fw-semibold">' + ui.numero(t.horas) + '</td>' +
            '<td class="col-peso"><div class="ocupacion" title="' + ui.numero(pct, 1) + ' % de sus horas"><div class="progress" role="img" aria-label="' + ui.numero(pct, 1) + ' % de sus horas">' +
            '<div class="progress-bar bg-ocupado" style="width:' + pct + '%"></div></div><span class="ocupacion-texto">' + ui.numero(pct, 1) + ' %</span></div></td></tr>';
        }).join('');

        var filas = (d.desglose || []).map(function (x) {
          return '<tr><td><span class="badge text-bg-light border">' + ui.esc(x.titulacion_codigo) + '</span></td>' +
            '<td><span class="fw-semibold">' + ui.esc(x.asignatura_codigo) + '</span> ' + ui.esc(x.asignatura_nombre) + '</td>' +
            '<td>' + (x.grupo ? ui.esc(x.grupo) : '<span class="text-body-tertiary">—</span>') + '</td>' +
            '<td class="text-end">' + ui.numero(x.horas) + '</td>' +
            '<td class="text-end text-nowrap"><div class="btn-group" role="group">' +
            '<button type="button" class="btn btn-sm btn-outline-secondary" data-editar="' + x.id + '" aria-label="Editar ' + ui.esc(x.asignatura_codigo) + '" title="Editar"><i class="bi bi-pencil" aria-hidden="true"></i></button>' +
            '<button type="button" class="btn btn-sm btn-outline-danger" data-borrar="' + x.id + '" aria-label="Quitar ' + ui.esc(x.asignatura_codigo) + '" title="Quitar"><i class="bi bi-trash" aria-hidden="true"></i></button>' +
            '</div></td></tr>';
        }).join('');

        cont.innerHTML =
          '<nav aria-label="Ruta"><ol class="breadcrumb small"><li class="breadcrumb-item"><a href="#/docentes">Censo docente</a></li>' +
          '<li class="breadcrumb-item active" aria-current="page">' + ui.esc(d.identificador) + '</li></ol></nav>' +
          '<div class="cabecera-vista"><div><h1 class="h3 mb-1"><i class="bi bi-person-badge me-2" aria-hidden="true"></i>' + ui.esc(d.nombre) + '</h1>' +
          '<p class="text-body-secondary mb-0"><span class="badge text-bg-light border me-1">' + ui.esc(d.identificador) + '</span>' +
          ui.esc(d.categoria_nombre) + (d.tutorias === 0 ? ' · <span class="text-danger-emphasis"><i class="bi bi-slash-circle me-1" aria-hidden="true"></i>sin tutorías</span>' : '') + ' · ' + ui.esc(d.departamento_nombre) + (d.email ? ' · <a href="mailto:' + ui.esc(d.email) + '">' + ui.esc(d.email) + '</a>' : '') + '</p></div>' +
          '<div class="d-flex flex-wrap gap-2 align-items-end"><div><label class="form-label small mb-1" for="sel-curso">Curso</label>' +
          '<select class="form-select form-select-sm" id="sel-curso">' + opcionesCurso.map(function (c) {
            return '<option value="' + ui.esc(c) + '"' + (c === curso ? ' selected' : '') + '>' + ui.esc(c) + ((d.cursos || []).indexOf(c) === -1 ? ' (sin POD)' : '') + '</option>';
          }).join('') + '</select></div>' +
          '<button type="button" class="btn btn-sm btn-outline-secondary" data-accion="editar"><i class="bi bi-pencil me-1" aria-hidden="true"></i>Editar</button>' +
          '<button type="button" class="btn btn-sm btn-outline-danger" data-accion="borrar"><i class="bi bi-trash me-1" aria-hidden="true"></i>Borrar</button></div></div>' +

          '<div class="row g-3 mb-4">' +
          '<div class="col-6 col-md-3"><div class="kpi"><span class="kpi-valor">' + ui.numero(total) + '</span><span class="kpi-etiqueta">Horas en ' + ui.esc(curso) + '</span></div></div>' +
          '<div class="col-6 col-md-3"><div class="kpi"><span class="kpi-valor">' + d.num_asignaturas + '</span><span class="kpi-etiqueta">Asignaturas</span></div></div>' +
          '<div class="col-6 col-md-3"><div class="kpi"><span class="kpi-valor">' + (d.por_titulacion || []).length + '</span><span class="kpi-etiqueta">Titulaciones</span></div></div>' +
          '<div class="col-6 col-md-3"><div class="kpi"><span class="kpi-valor">' + (d.desglose || []).length + '</span><span class="kpi-etiqueta">Filas del POD</span></div></div></div>' +

          (total ? '' : '<div class="alert alert-info" role="note"><i class="bi bi-info-circle me-1" aria-hidden="true"></i>Este docente no tiene horas en el POD de ' + ui.esc(curso) + '.</div>') +
          bloqueMayoria(d) +

          '<div class="row g-3">' +
          '<div class="col-xl-5"><div class="card shadow-sm h-100"><div class="card-header bg-body"><h2 class="h6 mb-0">Horas por titulación</h2></div><div class="card-body">' +
          (porTit ? '<div class="table-responsive"><table class="table align-middle mb-0"><thead class="table-light"><tr><th scope="col">Titulación</th><th scope="col" class="text-end">Asig.</th><th scope="col" class="text-end">Horas</th><th scope="col">Peso</th></tr></thead><tbody>' + porTit + '</tbody></table></div>'
            : '<p class="text-body-secondary mb-0">Sin docencia en este curso.</p>') +
          '</div></div></div>' +
          '<div class="col-xl-7"><div class="card shadow-sm h-100"><div class="card-header bg-body d-flex justify-content-between align-items-center"><h2 class="h6 mb-0">Docencia del POD</h2>' +
          '<button type="button" class="btn btn-sm btn-primary" data-accion="nueva-docencia"><i class="bi bi-plus-lg me-1" aria-hidden="true"></i>Añadir</button></div><div class="card-body">' +
          (filas ? '<div class="table-responsive"><table class="table table-hover align-middle mb-0"><thead class="table-light"><tr><th scope="col">Tit.</th><th scope="col">Asignatura</th><th scope="col">Grupo</th><th scope="col" class="text-end">Horas</th><th scope="col" class="text-end">Acciones</th></tr></thead><tbody>' + filas +
            '</tbody><tfoot><tr><th scope="row" colspan="3">Total</th><td class="text-end fw-semibold">' + ui.numero(total) + '</td><td></td></tr></tfoot></table></div>'
            : ui.vacio('bi-journal-x', 'No hay asignaturas en este curso.')) +
          '</div></div></div></div>';

        cont.querySelector('#sel-curso').addEventListener('change', function (ev) {
          window.location.hash = '#/docentes/' + id + '?curso_academico=' + encodeURIComponent(ev.target.value);
        });
        cont.querySelector('[data-accion="editar"]').addEventListener('click', function () {
          PS.formularioDocente(d).then(function (f) {
            return ui.formulario({
              titulo: 'Editar ' + d.nombre, entidad: 'docente', campos: f.campos, valores: f.valores, textoGuardar: 'Guardar cambios',
              enviar: function (datos) { datos.id = d.id; return PS.api.llamar('docente', 'EDIT', datos); }
            });
          }).then(function (r) { if (r) { ui.toast('Cambios guardados.'); cargar(); } });
        });
        cont.querySelector('[data-accion="borrar"]').addEventListener('click', function () {
          PS.borrarConConfirmacion('docente', d.id, 'el docente ' + d.identificador).then(function (b) { if (b) { window.location.hash = '#/docentes'; } });
        });
        function abrirDocencia(fila) {
          var f = formularioDocencia(d, curso, fila);
          ui.formulario({
            titulo: (fila ? 'Editar ' + fila.asignatura_codigo : 'Añadir asignatura') + ' · ' + curso, entidad: 'docencia',
            campos: f.campos, valores: f.valores, fijos: f.fijos, textoGuardar: fila ? 'Guardar cambios' : 'Añadir',
            enviar: function (datos) { if (fila) { datos.id = fila.id; } return PS.api.llamar('docencia', fila ? 'EDIT' : 'ADD', datos); }
          }).then(function (r) { if (r) { ui.toast(fila ? 'Cambios guardados.' : 'Asignatura añadida.'); cargar(); } });
        }
        cont.querySelector('[data-accion="nueva-docencia"]').addEventListener('click', function () { abrirDocencia(null); });
        cont.querySelectorAll('[data-editar]').forEach(function (b) {
          b.addEventListener('click', function () {
            abrirDocencia(d.desglose.filter(function (x) { return String(x.id) === b.getAttribute('data-editar'); })[0]);
          });
        });
        cont.querySelectorAll('[data-borrar]').forEach(function (b) {
          b.addEventListener('click', function () {
            var x = d.desglose.filter(function (y) { return String(y.id) === b.getAttribute('data-borrar'); })[0];
            PS.borrarConConfirmacion('docencia', x.id, x.asignatura_codigo + (x.grupo ? ' (' + x.grupo + ')' : '') + ' de este docente')
              .then(function (ok) { if (ok) { cargar(); } });
          });
        });
      }
      return cargar();
    }
  };
})(window.PS = window.PS || {});
