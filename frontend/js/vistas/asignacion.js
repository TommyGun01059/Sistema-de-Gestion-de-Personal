/*
 * PODSpace · Asignación de despachos por políticas (RF-06 y RF-07, E4)
 *
 * Flujo: elegir política → calcular → revisar el resultado por profesor y por
 * despacho. Cada cálculo es un escenario que queda en el historial: se puede
 * cambiar de política sin recargar, volver exactamente al resultado anterior
 * y conservar los escenarios que interesen. Los escenarios son propuestas: no
 * cambian la ocupación real de los puestos.
 *
 * E5: pestaña «Necesarios / disponibles» (despachos necesarios frente a
 * disponibles por centro y resumen por edificio), exportación del informe en
 * CSV y PDF y acceso al comparador de escenarios.
 */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  var ESTADO = {
    asignado: { etiqueta: 'Asignado', icono: 'bi-check-circle-fill', clase: 'res-asignado' },
    sin_plaza: { etiqueta: 'Sin plaza', icono: 'bi-x-octagon-fill', clase: 'res-sin_plaza' },
    excluido: { etiqueta: 'Excluido', icono: 'bi-slash-circle', clase: 'res-excluido' }
  };
  var CAMBIO = {
    mantiene: { etiqueta: 'Mantiene', icono: 'bi-pin-angle' },
    cambia: { etiqueta: 'Cambia', icono: 'bi-arrow-left-right' },
    nuevo: { etiqueta: 'Nuevo puesto', icono: 'bi-plus-circle' },
    pierde: { etiqueta: 'Pierde su puesto', icono: 'bi-dash-circle' },
    sin_cambio: { etiqueta: 'Sigue sin puesto', icono: 'bi-dash' }
  };
  var TIPO_PUESTO = {
    asignado: { etiqueta: 'Asignado', icono: 'bi-person-check' },
    fijo: { etiqueta: 'No se reparte', icono: 'bi-lock' },
    libre: { etiqueta: 'Libre', icono: 'bi-circle' },
    fuera: { etiqueta: 'Por encima de la capacidad', icono: 'bi-exclamation-triangle' }
  };

  function insigniaEstado(k) {
    var e = ESTADO[k];
    return '<span class="resultado ' + e.clase + '"><i class="bi ' + e.icono + '" aria-hidden="true"></i>' + e.etiqueta + '</span>';
  }
  function insigniaCambio(k) {
    var c = CAMBIO[k];
    return c ? '<span class="cambio cambio-' + k + '"><i class="bi ' + c.icono + '" aria-hidden="true"></i>' + c.etiqueta + '</span>' : '';
  }
  function ubic(u) {
    if (!u) { return '<span class="text-body-tertiary">—</span>'; }
    return '<span class="text-nowrap"><a href="#/despachos/' + u.despacho_id + '" title="' + ui.esc(u.centro_codigo + ' · ' + u.edificio_codigo + ' · despacho ' + u.despacho_codigo) + '">' +
      ui.esc(u.edificio_codigo + ' ' + u.despacho_codigo) + '</a> <span class="text-body-secondary">p. ' + u.numero + '</span></span>' +
      '<div class="text-body-secondary">' + ui.esc(u.centro_codigo) + '</div>';
  }
  function textoPolitica(c) {
    var p = c.parametros;
    var t = p.politica === 'departamento' ? 'Por departamento' : 'Por titulación';
    if (p.departamentos_aparte.length) { t += ' · aparte: ' + p.departamentos_aparte.join(', '); }
    if (!p.mantener) { t += ' · sin mantener puestos'; }
    return t;
  }

  // Estado de la página: se conserva al navegar por la aplicación (no al recargar)
  var est = {
    actual: null,      // cabecera del escenario mostrado
    pila: [],          // escenarios vistos en esta sesión, para «volver al anterior»
    pestana: 'docentes',
    filtros: { docentes: {}, despachos: {}, necesarios: {} },
    pagina: { docentes: 1, despachos: 1, necesarios: 1 },
    reglas: null
  };

  PS.vistas = PS.vistas || {};
  PS.vistas.asignacion = {
    titulo: 'Asignación de despachos',
    render: function (cont, ruta) {
      var q = ruta.query || {};
      cont.innerHTML =
        '<div class="cabecera-vista"><div><h1 class="h3 mb-1"><i class="bi bi-diagram-3 me-2" aria-hidden="true"></i>Asignación de despachos</h1>' +
        '<p class="text-body-secondary mb-0">Elija la política, calcule y revise la propuesta. Cada cálculo queda como escenario: puede cambiar de política y volver al anterior.</p></div></div>' +
        '<div class="row g-3">' +
        '<div class="col-xl-3"><div class="card shadow-sm mb-3"><div class="card-header bg-body"><h2 class="h6 mb-0"><i class="bi bi-sliders me-1" aria-hidden="true"></i>Política de reparto</h2></div>' +
        '<div class="card-body"><form data-zona="politica" novalidate></form></div></div>' +
        '<div class="card shadow-sm"><div class="card-header bg-body d-flex justify-content-between align-items-center"><h2 class="h6 mb-0"><i class="bi bi-clock-history me-1" aria-hidden="true"></i>Escenarios</h2>' +
        '<span class="small text-body-secondary" data-zona="cuenta-esc"></span></div><div class="list-group list-group-flush lista-escenarios" data-zona="historial" aria-live="polite"></div></div></div>' +
        '<div class="col-xl-9"><div data-zona="escenario" aria-live="polite"></div></div></div>';

      var zForm = cont.querySelector('[data-zona="politica"]');
      var zEsc = cont.querySelector('[data-zona="escenario"]');
      var zHist = cont.querySelector('[data-zona="historial"]');

      // ---------------------------------------------------------------- formulario de política
      function pintarFormulario(r, cursos) {
        est.reglas = r;
        var deps = r.departamentos.map(function (d) {
          return '<div class="form-check"><input class="form-check-input" type="checkbox" name="aparte" value="' + d.id + '" id="ap-' + d.id + '" data-codigo="' + ui.esc(d.codigo) + '">' +
            '<label class="form-check-label small" for="ap-' + d.id + '">' + ui.esc(d.nombre) +
            ' <span class="text-body-secondary">→ ' + ui.esc(d.centro_codigo || 'sin centro') + (d.centro_fijado ? ' (fijado)' : '') + '</span></label></div>';
        }).join('');
        var niveles = r.prioridad.map(function (n) {
          return '<li><strong>' + ui.esc(n.nombre) + '</strong> <span class="text-body-secondary">' + ui.esc(n.categorias.join(', ')) + '</span></li>';
        }).join('');
        zForm.innerHTML =
          '<div class="mb-3"><label class="form-label small mb-1" for="as-curso">Curso del POD</label><select class="form-select form-select-sm" id="as-curso" name="curso_academico">' +
          cursos.map(function (c) { return '<option value="' + ui.esc(c.valor) + '"' + (c.valor === r.curso_academico ? ' selected' : '') + '>' + ui.esc(c.etiqueta) + '</option>'; }).join('') + '</select></div>' +
          '<fieldset class="mb-3"><legend class="form-label small mb-1">Política</legend>' +
          '<div class="selector-politica" role="radiogroup">' +
          opcionPolitica('titulacion', 'Por titulación', 'bi-mortarboard', 'Cada docente va al centro de su mayoría docente y se agrupa con su titulación.') +
          opcionPolitica('departamento', 'Por departamento', 'bi-people', 'Cada docente va al centro de su departamento y se agrupa con su departamento.') +
          '</div></fieldset>' +
          '<fieldset class="mb-3" data-zona="aparte"><legend class="form-label small mb-1">Departamentos que se reparten aparte</legend>' +
          '<p class="form-text mt-0 mb-2">Con la política por titulación, los departamentos marcados (p. ej. Matemáticas) se reparten por departamento, en el centro indicado.</p>' +
          '<div class="lista-aparte">' + deps + '</div></fieldset>' +
          '<div class="form-check mb-3"><input class="form-check-input" type="checkbox" id="as-mantener" name="mantener"' + (r.mantener_defecto ? ' checked' : '') + '>' +
          '<label class="form-check-label small" for="as-mantener">Mantener a cada docente en su puesto actual si ya está en el centro que le corresponde</label></div>' +
          '<div class="mb-3"><label class="form-label small mb-1" for="as-nombre">Nombre del escenario <span class="text-body-secondary">(opcional)</span></label>' +
          '<input class="form-control form-control-sm" id="as-nombre" name="nombre" maxlength="120" autocomplete="off" placeholder="Se genera a partir de la política"></div>' +
          '<button type="submit" class="btn btn-primary w-100"><span class="spinner-border spinner-border-sm me-2 d-none" aria-hidden="true"></span><i class="bi bi-play-fill me-1" aria-hidden="true"></i>Calcular asignación</button>' +
          '<details class="mt-3 small reglas-asignacion"><summary>Reglas del motor</summary><ol class="mt-2 ps-3 mb-2">' +
          '<li>Orden de prioridad (en <code>config.php</code>):<ol class="ps-3">' + niveles + '<li class="text-body-secondary">Resto de categorías, al final</li></ol>A igual nivel, más horas en el POD primero.</li>' +
          '<li>Los invitados (' + ui.esc(r.categorias_invitado.join(', ')) + ') <strong>sin tutorías</strong> no reciben despacho.</li>' +
          '<li>Solo se reparten los puestos libres y los de docentes con POD. Los reservados y los ocupados por otras personas no se tocan.</li>' +
          '<li>Nunca se supera la capacidad de un despacho. Si no quedan puestos en su centro, el docente queda «sin plaza».</li></ol>' +
          '<a href="#/mayoria">Ver la mayoría docente</a></details>';
        function opcionPolitica(valor, titulo, icono, texto) {
          return '<input class="btn-check" type="radio" name="politica" id="pol-' + valor + '" value="' + valor + '"' + (r.politica_defecto === valor ? ' checked' : '') + '>' +
            '<label class="opcion-politica" for="pol-' + valor + '"><i class="bi ' + icono + '" aria-hidden="true"></i><span><strong>' + titulo + '</strong>' +
            '<span class="d-block small text-body-secondary">' + texto + '</span></span></label>';
        }
        (r.departamentos_aparte_defecto || []).forEach(function (cod) {
          var cb = zForm.querySelector('[data-codigo="' + cod + '"]'); if (cb) { cb.checked = true; }
        });
        zForm.addEventListener('change', function (ev) {
          if (ev.target.name === 'politica') { verAparte(); }
          if (ev.target.name === 'curso_academico') { cargarReglas(ev.target.value); }
        });
        zForm.addEventListener('submit', function (ev) { ev.preventDefault(); calcular(); });
        verAparte();
      }
      function verAparte() {
        var porTit = zForm.querySelector('[name="politica"]:checked').value === 'titulacion';
        var z = zForm.querySelector('[data-zona="aparte"]');
        z.disabled = !porTit;
        z.classList.toggle('opacity-50', !porTit);
      }
      /** Al ver un escenario, el formulario muestra su política (para recalcular con cambios). */
      function sincronizarFormulario(c) {
        if (!zForm.elements.politica) { return; }
        var p = c.parametros;
        zForm.querySelector('#pol-' + p.politica).checked = true;
        zForm.querySelectorAll('[name="aparte"]').forEach(function (cb) { cb.checked = p.departamentos_aparte.indexOf(cb.getAttribute('data-codigo')) !== -1; });
        zForm.elements.mantener.checked = !!p.mantener;
        verAparte();
      }
      function cargarReglas(curso) {
        return Promise.all([PS.api.llamar('asignacion', 'REGLAS', curso ? { curso_academico: curso } : {}), PS.opciones.cursos()]).then(function (rs) {
          pintarFormulario(rs[0].datos, rs[1]);
          if (est.actual) { sincronizarFormulario(est.actual); }
        }, function (e) { zForm.innerHTML = ui.error(e, function () { cargarReglas(curso); }); });
      }

      function calcular() {
        var boton = zForm.querySelector('button[type="submit"]');
        var datos = {
          curso_academico: zForm.elements.curso_academico.value,
          politica: zForm.querySelector('[name="politica"]:checked').value,
          departamentos_aparte: Array.prototype.map.call(zForm.querySelectorAll('[name="aparte"]:checked'), function (cb) { return cb.value; }),
          mantener: zForm.elements.mantener.checked ? 'si' : 'no'
        };
        if (datos.politica === 'departamento') { datos.departamentos_aparte = []; }
        var nombre = zForm.elements.nombre.value.trim();
        if (nombre) { datos.nombre = nombre; }
        boton.disabled = true; boton.querySelector('.spinner-border').classList.remove('d-none');
        return PS.api.llamar('asignacion', 'CALCULAR', datos).then(function (r) {
          zForm.elements.nombre.value = '';
          ui.toast('Escenario «' + r.datos.nombre + '» calculado: ' + r.datos.resumen.totales.asignados + ' asignados, ' + r.datos.resumen.totales.sin_plaza + ' sin plaza.');
          mostrar(r.datos, true);
          cargarHistorial();
        }, function (e) { ui.toast(e.mensaje || 'No se ha podido calcular.', 'danger'); })
          .then(function () { boton.disabled = false; boton.querySelector('.spinner-border').classList.add('d-none'); });
      }

      // ---------------------------------------------------------------- historial
      function cargarHistorial() {
        return PS.api.llamar('escenario', 'SEARCH', { tam_pagina: 50 }).then(function (r) {
          cont.querySelector('[data-zona="cuenta-esc"]').textContent = r.paginacion.total + ' guardado' + (r.paginacion.total === 1 ? '' : 's');
          if (!r.datos.length) {
            zHist.innerHTML = '<div class="list-group-item small text-body-secondary">Todavía no hay escenarios. Calcule el primero con la política elegida.</div>';
            return r.datos;
          }
          zHist.innerHTML = r.datos.map(function (c) {
            var t = c.resumen.totales;
            var act = est.actual && est.actual.id === c.id;
            return '<button type="button" class="list-group-item list-group-item-action escenario-item' + (act ? ' active' : '') + '" data-id="' + c.id + '"' + (act ? ' aria-current="true"' : '') + '>' +
              '<div class="d-flex justify-content-between gap-2"><span class="fw-semibold text-truncate">' + (c.conservado ? '<i class="bi bi-pin-fill me-1" aria-hidden="true"></i><span class="visually-hidden">Conservado: </span>' : '') + ui.esc(c.nombre) + '</span>' +
              '<span class="small text-nowrap">#' + c.id + '</span></div>' +
              '<div class="small">' + ui.esc(textoPolitica(c)) + '</div>' +
              '<div class="small"><span>' + t.asignados + ' asignados · ' + t.sin_plaza + ' sin plaza</span> · <span>' + ui.fecha(c.creado) + '</span>' +
              (c.desactualizado ? ' · <span class="text-warning-emphasis' + (act ? ' text-white' : '') + '"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i> desactualizado</span>' : '') + '</div></button>';
          }).join('');
          zHist.querySelectorAll('[data-id]').forEach(function (b) {
            b.addEventListener('click', function () { abrir(parseInt(b.getAttribute('data-id'), 10), true); });
          });
          return r.datos;
        }, function (e) { zHist.innerHTML = '<div class="list-group-item">' + ui.error(e, cargarHistorial) + '</div>'; return []; });
      }

      function abrir(id, apilar) {
        zEsc.innerHTML = ui.cargando('Cargando el escenario…');
        return PS.api.llamar('escenario', 'SHOWCURRENT', { id: id }).then(function (r) { mostrar(r.datos, apilar); marcarHistorial(); }, function (e) {
          est.pila = est.pila.filter(function (x) { return x !== id; });
          zEsc.innerHTML = ui.error(e);
        });
      }
      function marcarHistorial() {
        zHist.querySelectorAll('[data-id]').forEach(function (b) {
          var act = est.actual && parseInt(b.getAttribute('data-id'), 10) === est.actual.id;
          b.classList.toggle('active', act);
          if (act) { b.setAttribute('aria-current', 'true'); } else { b.removeAttribute('aria-current'); }
        });
      }

      // ---------------------------------------------------------------- escenario
      function mostrar(c, apilar) {
        if (apilar && est.pila[est.pila.length - 1] !== c.id) { est.pila.push(c.id); }
        if (!est.actual || est.actual.id !== c.id) {
          est.pagina = { docentes: 1, despachos: 1, necesarios: 1 };
        }
        est.actual = c;
        sincronizarFormulario(c);
        marcarHistorial();
        var t = c.resumen.totales;
        var anterior = est.pila.length > 1 ? est.pila[est.pila.length - 2] : null;
        var difDes = t.desajuste_escenario - t.desajuste_actual;
        var kpi = function (v, etiqueta, icono, clase, filtro) {
          return '<div class="col-6 col-md-4 col-lg-2"><button type="button" class="kpi kpi-boton ' + (clase || '') + '" data-filtro="' + filtro + '">' +
            '<span class="kpi-valor">' + v + '</span><span class="kpi-etiqueta"><i class="bi ' + icono + ' me-1" aria-hidden="true"></i>' + etiqueta + '</span></button></div>';
        };
        var filasCentro = c.resumen.por_centro.map(function (x) {
          return '<tr><th scope="row"><abbr title="' + ui.esc(x.nombre) + '" class="text-decoration-none">' + ui.esc(x.codigo) + '</abbr></th>' +
            '<td class="text-end">' + x.demanda + '</td><td class="text-end">' + x.puestos_bolsa + '</td><td class="text-end">' + x.asignados + '</td>' +
            '<td class="text-end">' + (x.sin_plaza ? '<strong>' + x.sin_plaza + '</strong>' : 0) + '</td><td class="text-end">' + x.puestos_libres + '</td>' +
            '<td class="text-end"><span class="balance' + (x.balance < 0 ? ' balance-falta' : '') + '">' + (x.balance > 0 ? '+' : '') + x.balance +
            '<span class="visually-hidden">' + (x.balance < 0 ? ' (faltan ' + (-x.balance) + ' puestos)' : ' (sobran ' + x.balance + ' puestos)') + '</span></span></td>' +
            '<td class="text-end">' + x.puestos_fijos + '</td></tr>';
        }).join('');
        var filasNivel = c.resumen.por_nivel.map(function (n) {
          return '<tr><th scope="row" class="fw-normal">' + (n.nivel + 1) + '. ' + ui.esc(n.nombre) + '</th><td class="text-end">' + n.docentes + '</td><td class="text-end">' + n.asignados + '</td>' +
            '<td class="text-end">' + n.sin_plaza + '</td><td class="text-end">' + n.excluidos + '</td></tr>';
        }).join('');

        zEsc.innerHTML =
          '<div class="card shadow-sm mb-3"><div class="card-body">' +
          '<div class="d-flex flex-wrap justify-content-between gap-2 align-items-start">' +
          '<div><h2 class="h5 mb-1">' + (c.conservado ? '<i class="bi bi-pin-fill me-1 text-primary" aria-hidden="true"></i>' : '') + ui.esc(c.nombre) + ' <span class="text-body-secondary fw-normal small">#' + c.id + '</span></h2>' +
          '<div class="small text-body-secondary">' + ui.esc(textoPolitica(c)) + ' · curso ' + ui.esc(c.curso_academico) + ' · ' + ui.fecha(c.creado) + (c.usuario ? ' · ' + ui.esc(c.usuario) : '') + '</div>' +
          (c.notas ? '<div class="small mt-1"><i class="bi bi-chat-left-text me-1" aria-hidden="true"></i>' + ui.esc(c.notas) + '</div>' : '') + '</div>' +
          '<div class="d-flex flex-wrap gap-2">' +
          '<button type="button" class="btn btn-sm btn-outline-primary" data-accion="anterior"' + (anterior ? '' : ' disabled') + ' title="' + (anterior ? 'Volver al escenario #' + anterior : 'No hay un escenario anterior en esta sesión') + '">' +
          '<i class="bi bi-arrow-counterclockwise me-1" aria-hidden="true"></i>Volver al anterior</button>' +
          '<button type="button" class="btn btn-sm ' + (c.conservado ? 'btn-primary' : 'btn-outline-secondary') + '" data-accion="conservar" aria-pressed="' + c.conservado + '">' +
          '<i class="bi ' + (c.conservado ? 'bi-pin-fill' : 'bi-pin') + ' me-1" aria-hidden="true"></i>' + (c.conservado ? 'Conservado' : 'Conservar') + '</button>' +
          '<a class="btn btn-sm btn-outline-secondary" href="#/comparador?ids=' + c.id + (anterior ? ',' + anterior : '') + '"><i class="bi bi-layout-three-columns me-1" aria-hidden="true"></i>Comparar</a>' +
          '<div class="btn-group btn-group-sm"><button type="button" class="btn btn-outline-secondary dropdown-toggle" data-bs-toggle="dropdown" aria-expanded="false">Más</button><ul class="dropdown-menu dropdown-menu-end">' +
          '<li><button type="button" class="dropdown-item" data-accion="renombrar"><i class="bi bi-pencil me-2" aria-hidden="true"></i>Renombrar y notas</button></li>' +
          '<li><button type="button" class="dropdown-item" data-exportar="csv"><i class="bi bi-filetype-csv me-2" aria-hidden="true"></i>Exportar informe (CSV)</button></li>' +
          '<li><button type="button" class="dropdown-item" data-exportar="pdf"><i class="bi bi-filetype-pdf me-2" aria-hidden="true"></i>Exportar informe (PDF)</button></li>' +
          '<li><hr class="dropdown-divider"></li><li><button type="button" class="dropdown-item text-danger" data-accion="borrar"><i class="bi bi-trash me-2" aria-hidden="true"></i>Borrar escenario</button></li></ul></div>' +
          '</div></div>' +
          (c.desactualizado ? '<div class="alert alert-warning small mt-3 mb-0 py-2" role="status"><i class="bi bi-exclamation-triangle me-1" aria-hidden="true"></i>' +
            'Los datos (POD, censo, puestos o reglas) han cambiado desde este cálculo. El escenario se muestra tal como se calculó; vuelva a calcular para ver la propuesta con los datos de hoy.</div>' : '') +
          '<p class="small text-body-secondary mt-3 mb-0"><i class="bi bi-info-circle me-1" aria-hidden="true"></i>Es una propuesta: no cambia la ocupación real de los puestos.</p>' +
          '</div></div>' +
          '<div class="row g-3 mb-3">' +
          kpi(t.asignados, 'Asignados', 'bi-check-circle-fill', 'kpi-res-asignado', 'estado:asignado') +
          kpi(t.mantienen, 'Mantienen puesto', 'bi-pin-angle', '', 'cambio:mantiene') +
          kpi(t.cambian + t.nuevos, 'Cambian o nuevo', 'bi-arrow-left-right', '', 'cambio:cambia') +
          kpi(t.sin_plaza, 'Sin plaza', 'bi-x-octagon-fill', 'kpi-res-sin_plaza', 'estado:sin_plaza') +
          kpi(t.excluidos, 'Excluidos', 'bi-slash-circle', 'kpi-res-excluido', 'estado:excluido') +
          '<div class="col-6 col-md-4 col-lg-2"><div class="kpi"><span class="kpi-valor">' + t.desajuste_actual + ' <i class="bi bi-arrow-right fs-6" aria-hidden="true"></i><span class="visually-hidden"> pasa a </span> ' + t.desajuste_escenario + '</span>' +
          '<span class="kpi-etiqueta">Desajuste con la mayoría <span class="' + (difDes <= 0 ? 'text-success-emphasis' : 'text-danger-emphasis') + ' fw-semibold">(' +
          (difDes < 0 ? 'mejora ' + (-difDes) : difDes > 0 ? 'empeora ' + difDes : 'igual') + ')</span></span></div></div>' +
          '</div>' +
          '<div class="row g-3 mb-3"><div class="col-xxl-8"><div class="card shadow-sm h-100"><div class="card-header bg-body"><h3 class="h6 mb-0">Por centro</h3></div><div class="card-body">' +
          '<div class="table-responsive"><table class="table table-sm align-middle mb-0 tabla-ocupacion"><caption class="visually-hidden">Demanda y puestos por centro</caption><thead class="table-light"><tr>' +
          '<th scope="col">Centro</th><th scope="col" class="text-end" title="Docentes que corresponden al centro (sin excluidos)">Demanda</th><th scope="col" class="text-end" title="Puestos que se reparten">Puestos</th>' +
          '<th scope="col" class="text-end">Asign.</th><th scope="col" class="text-end">Sin plaza</th><th scope="col" class="text-end">Libres</th><th scope="col" class="text-end" title="Puestos − demanda">Balance</th>' +
          '<th scope="col" class="text-end" title="Puestos que no se reparten: reservados u ocupados por personas a las que no afecta el reparto">Fijos</th></tr></thead><tbody>' + filasCentro + '</tbody>' +
          '<tfoot><tr><th scope="row">Total</th><td class="text-end">' + (t.alcance - t.excluidos) + '</td><td class="text-end">' + t.puestos_bolsa + '</td><td class="text-end">' + t.asignados + '</td><td class="text-end">' + t.sin_plaza +
          '</td><td class="text-end">' + t.puestos_libres + '</td><td class="text-end">' + (t.puestos_bolsa - (t.alcance - t.excluidos)) + '</td><td class="text-end">' + t.puestos_fijos + '</td></tr></tfoot></table></div>' +
          '</div></div></div>' +
          '<div class="col-xxl-4"><div class="card shadow-sm h-100"><div class="card-header bg-body"><h3 class="h6 mb-0">Por prioridad</h3></div><div class="card-body">' +
          '<div class="table-responsive"><table class="table table-sm align-middle mb-0"><caption class="visually-hidden">Resultado por nivel de prioridad</caption><thead class="table-light"><tr><th scope="col">Nivel</th>' +
          '<th scope="col" class="text-end">Doc.</th><th scope="col" class="text-end">Asign.</th><th scope="col" class="text-end">Sin plaza</th><th scope="col" class="text-end">Excl.</th></tr></thead><tbody>' + filasNivel + '</tbody></table></div>' +
          '</div></div></div></div>' +
          '<div class="card shadow-sm"><div class="card-header bg-body pb-0"><ul class="nav nav-tabs card-header-tabs" role="tablist">' +
          pestana('docentes', 'Por profesor', 'bi-person-lines-fill') + pestana('despachos', 'Por despacho', 'bi-door-open') +
          pestana('necesarios', 'Necesarios / disponibles', 'bi-table') + '</ul></div>' +
          '<div class="card-body"><div data-zona="filtros-detalle"></div><div data-zona="detalle" role="tabpanel"></div><div data-zona="paginador"></div></div></div>';

        function pestana(k, txt, icono) {
          var a = est.pestana === k;
          return '<li class="nav-item" role="presentation"><button type="button" class="nav-link' + (a ? ' active' : '') + '" role="tab" aria-selected="' + a + '" data-pestana="' + k + '">' +
            '<i class="bi ' + icono + ' me-1" aria-hidden="true"></i>' + txt + '</button></li>';
        }
        zEsc.querySelectorAll('[data-pestana]').forEach(function (b) {
          b.addEventListener('click', function () {
            est.pestana = b.getAttribute('data-pestana');
            zEsc.querySelectorAll('[data-pestana]').forEach(function (x) { var a = x === b; x.classList.toggle('active', a); x.setAttribute('aria-selected', String(a)); });
            pintarFiltros(); cargarDetalle();
          });
        });
        zEsc.querySelectorAll('[data-filtro]').forEach(function (b) {
          b.addEventListener('click', function () {
            var par = b.getAttribute('data-filtro').split(':');
            var f = { estado: '', cambio: '' }; f[par[0]] = par[1];
            est.filtros.docentes = Object.assign({}, est.filtros.docentes, f);
            est.pestana = 'docentes'; est.pagina.docentes = 1;
            zEsc.querySelectorAll('[data-pestana]').forEach(function (x) { var a = x.getAttribute('data-pestana') === 'docentes'; x.classList.toggle('active', a); x.setAttribute('aria-selected', String(a)); });
            pintarFiltros(); cargarDetalle();
            zEsc.querySelector('[data-zona="detalle"]').scrollIntoView({ behavior: 'smooth', block: 'start' });
          });
        });
        zEsc.querySelector('[data-accion="anterior"]').addEventListener('click', volverAnterior);
        zEsc.querySelector('[data-accion="conservar"]').addEventListener('click', function () {
          PS.api.llamar('escenario', 'EDIT', { id: c.id, conservado: c.conservado ? 'no' : 'si' }).then(function (r) {
            ui.toast(r.datos.conservado ? 'Escenario conservado: no se borrará automáticamente.' : 'El escenario ya no está conservado.');
            mostrar(r.datos, false); cargarHistorial();
          }, function (e) { ui.toast(e.mensaje, 'danger'); });
        });
        zEsc.querySelector('[data-accion="renombrar"]').addEventListener('click', renombrar);
        zEsc.querySelector('[data-accion="borrar"]').addEventListener('click', borrar);
        zEsc.querySelectorAll('[data-exportar]').forEach(function (b) {
          b.addEventListener('click', function () { exportar(b.getAttribute('data-exportar')); });
        });
        pintarFiltros();
        cargarDetalle();
        try { history.replaceState(null, '', '#/asignacion?escenario=' + c.id); } catch (e) { /* sin historial */ }
      }

      function volverAnterior() {
        if (est.pila.length < 2) { return; }
        est.pila.pop();
        abrir(est.pila[est.pila.length - 1], false).then(function () { ui.toast('Ha vuelto al escenario anterior (#' + est.actual.id + ').'); });
      }

      // ---------------------------------------------------------------- detalle
      function pintarFiltros() {
        var z = zEsc.querySelector('[data-zona="filtros-detalle"]');
        if (est.pestana === 'necesarios') {
          z.innerHTML = '<p class="small text-body-secondary mb-3"><i class="bi bi-info-circle me-1" aria-hidden="true"></i>' +
            '<strong>Despachos necesarios</strong>: los mínimos del centro que dan puesto a toda su demanda, empezando por los que más puestos tienen para repartir. ' +
            'Si los disponibles no llegan, hay déficit de puestos.</p>';
          return;
        }
        var f = est.filtros[est.pestana];
        var centros = (est.actual.resumen.por_centro || []).map(function (c) { return '<option value="' + c.centro_id + '">' + ui.esc(c.codigo) + '</option>'; }).join('');
        var html = '<form class="row g-2 align-items-end mb-3" role="search" aria-label="Filtrar el resultado">' +
          '<div class="col-6 col-md-3"><label class="form-label small mb-1" for="fd-centro">Centro</label><select class="form-select form-select-sm" id="fd-centro" name="centro_id"><option value="">Todos</option>' + centros + '</select></div>';
        if (est.pestana === 'docentes') {
          html += sel('estado', 'Resultado', Object.keys(ESTADO).map(function (k) { return [k, ESTADO[k].etiqueta]; })) +
            sel('cambio', 'Cambio', Object.keys(CAMBIO).map(function (k) { return [k, CAMBIO[k].etiqueta]; })) +
            sel('nivel', 'Prioridad', est.actual.resumen.por_nivel.map(function (n) { return [n.nivel, (n.nivel + 1) + '. ' + n.nombre]; })) +
            sel('departamento_id', 'Departamento', (est.reglas ? est.reglas.departamentos : []).map(function (d) { return [d.id, d.nombre]; }), 'col-md-6') +
            '<div class="col-md-6"><label class="form-label small mb-1" for="fd-q">Buscar</label><input type="search" class="form-control form-control-sm" id="fd-q" name="q" placeholder="Nombre, identificador o departamento"></div>';
        } else {
          html += '<div class="col-md-6"><label class="form-label small mb-1" for="fd-q">Buscar</label><input type="search" class="form-control form-control-sm" id="fd-q" name="q" placeholder="Despacho, edificio u ocupante"></div>' +
            '<div class="col-auto"><div class="form-check mb-1"><input class="form-check-input" type="checkbox" id="fd-libres" name="con_libres" value="si"><label class="form-check-label small" for="fd-libres">Solo con puestos libres</label></div></div>';
        }
        html += '<div class="col-auto"><button type="button" class="btn btn-sm btn-outline-secondary" data-accion="limpiar-detalle">Limpiar</button></div></form>';
        z.innerHTML = html;
        function sel(n, et, ops, ancho) {
          return '<div class="' + (ancho || 'col-6 col-md-3') + '"><label class="form-label small mb-1" for="fd-' + n + '">' + et + '</label><select class="form-select form-select-sm" id="fd-' + n + '" name="' + n + '"><option value="">Todos</option>' +
            ops.map(function (o) { return '<option value="' + ui.esc(o[0]) + '">' + ui.esc(o[1]) + '</option>'; }).join('') + '</select></div>';
        }
        var form = z.querySelector('form');
        Array.prototype.forEach.call(form.elements, function (el) {
          if (!el.name) { return; }
          if (el.type === 'checkbox') { el.checked = f[el.name] === 'si'; } else { el.value = f[el.name] === undefined ? '' : f[el.name]; }
        });
        var recargar = ui.debounce(function () { est.pagina[est.pestana] = 1; cargarDetalle(); }, 300);
        form.addEventListener('submit', function (ev) { ev.preventDefault(); });
        form.addEventListener('input', function (ev) { if (ev.target.name === 'q') { f.q = ev.target.value; recargar(); } });
        form.addEventListener('change', function (ev) {
          if (ev.target.name === 'q') { return; }
          f[ev.target.name] = ev.target.type === 'checkbox' ? (ev.target.checked ? 'si' : '') : ev.target.value;
          est.pagina[est.pestana] = 1; cargarDetalle();
        });
        z.querySelector('[data-accion="limpiar-detalle"]').addEventListener('click', function () {
          est.filtros[est.pestana] = {}; est.pagina[est.pestana] = 1; pintarFiltros(); cargarDetalle();
        });
      }

      function cargarDetalle() {
        var zD = zEsc.querySelector('[data-zona="detalle"]'), zP = zEsc.querySelector('[data-zona="paginador"]');
        if (!zD) { return; }
        var pest = est.pestana;
        var p = { id: est.actual.id, pagina: est.pagina[pest], tam_pagina: pest === 'despachos' ? 12 : ((window.PODSPACE_CONFIG || {}).TAM_PAGINA || 10) };
        Object.keys(est.filtros[pest]).forEach(function (k) { if (est.filtros[pest][k] !== '' && est.filtros[pest][k] !== undefined) { p[k] = est.filtros[pest][k]; } });
        zD.innerHTML = ui.cargando(); zP.innerHTML = '';
        if (pest === 'necesarios') {
          PS.api.llamar('escenario', 'TABLAS', { id: est.actual.id }).then(function (r) {
            if (est.pestana === pest) { pintarNecesarios(zD, r.datos); }
          }, function (e) { zD.innerHTML = ui.error(e, cargarDetalle); });
          return;
        }
        PS.api.llamar('escenario', pest === 'docentes' ? 'DOCENTES' : 'DESPACHOS', p).then(function (r) {
          if (est.pestana !== pest) { return; }
          if (pest === 'docentes') { pintarDocentes(zD, r.datos); } else { pintarDespachos(zD, r.datos); }
          zP.appendChild(ui.paginador(r.paginacion, function (n) { est.pagina[pest] = n; cargarDetalle(); }));
        }, function (e) { zD.innerHTML = ui.error(e, cargarDetalle); });
      }

      function pintarDocentes(z, l) {
        if (!l.length) { z.innerHTML = ui.vacio('bi-funnel', 'Ningún docente con estos filtros.'); return; }
        z.innerHTML = '<div class="table-responsive"><table class="table table-hover align-middle mb-0 tabla-asignacion"><caption class="visually-hidden">Resultado por profesor, en orden de prioridad</caption>' +
          '<thead class="table-light"><tr><th scope="col" class="text-end" title="Orden en el que el motor reparte">#</th><th scope="col">Docente</th><th scope="col">Prioridad</th><th scope="col">Centro</th>' +
          '<th scope="col">Puesto actual</th><th scope="col">Propuesto</th><th scope="col">Resultado</th></tr></thead><tbody>' +
          l.map(function (d) {
            return '<tr><td class="text-end text-body-secondary">' + d.orden + '</td>' +
              '<td><a class="fw-semibold" href="#/docentes/' + d.docente_id + '">' + ui.esc(d.nombre) + '</a><div class="small text-body-secondary">' + ui.esc(d.identificador) + ' · ' +
              ui.esc(d.categoria_codigo) + ' · ' + ui.esc(d.departamento_nombre) + (d.tutorias ? '' : ' · <span class="text-danger-emphasis">sin tutorías</span>') + '</div></td>' +
              '<td class="small">' + ui.esc(d.nivel_nombre) + '<div class="text-body-secondary">' + ui.numero(d.horas) + ' h</div></td>' +
              '<td>' + (d.zona_centro_codigo ? '<span class="fw-semibold">' + ui.esc(d.zona_centro_codigo) + '</span>' : '<span class="text-body-tertiary">—</span>') +
              '<div class="small text-body-secondary text-nowrap">' + (d.reparto === 'departamento' ? '<i class="bi bi-people me-1" aria-hidden="true"></i>por departamento'
                : '<i class="bi bi-mortarboard me-1" aria-hidden="true"></i>' + ui.esc(d.grupo)) + '</div></td>' +
              '<td class="small">' + ubic(d.actual) + '</td><td class="small">' + ubic(d.propuesto) + '</td>' +
              '<td>' + insigniaEstado(d.estado) + '<div class="mt-1">' + insigniaCambio(d.cambio) + '</div>' +
              (d.motivo ? '<div class="small text-body-secondary">' + ui.esc(d.motivo) + '</div>' : '') + '</td></tr>';
          }).join('') + '</tbody></table></div>';
      }

      function pintarNecesarios(z, t) {
        z.innerHTML = PS.vistas.comparador.tablaNecesarios(t) + PS.vistas.comparador.tablaEdificios(t);
      }

      function pintarDespachos(z, l) {
        if (!l.length) { z.innerHTML = ui.vacio('bi-funnel', 'Ningún despacho con estos filtros.'); return; }
        z.innerHTML = '<div class="leyenda small mb-3" aria-hidden="true">' + Object.keys(TIPO_PUESTO).map(function (k) {
          return '<span class="me-3"><span class="muestra-puesto pu-' + k + '"><i class="bi ' + TIPO_PUESTO[k].icono + '"></i></span> ' + TIPO_PUESTO[k].etiqueta + '</span>';
        }).join('') + '</div><div class="row g-3">' + l.map(function (d) {
          return '<div class="col-md-6 col-xxl-4"><div class="card h-100 tarjeta-desp-esc"><div class="card-body p-3">' +
            '<div class="d-flex justify-content-between gap-2"><h4 class="h6 mb-0"><a href="#/despachos/' + d.despacho_id + '">' + ui.esc(d.centro_codigo + ' · ' + d.edificio_codigo + ' · ' + d.codigo) + '</a></h4>' +
            '<span class="small text-body-secondary text-nowrap">planta ' + d.planta_numero + ' · cap. ' + d.capacidad + '</span></div>' +
            '<ul class="list-unstyled small mb-0 mt-2">' + d.puestos.map(function (p) {
              var tp = TIPO_PUESTO[p.tipo];
              return '<li class="puesto-esc pu-' + p.tipo + '"><span class="muestra-puesto pu-' + p.tipo + '"><i class="bi ' + tp.icono + '" aria-hidden="true"></i></span>' +
                '<span class="visually-hidden">' + tp.etiqueta + ': </span><span class="text-body-secondary me-1">' + p.numero + '.</span>' +
                (p.ocupante ? ui.esc(p.ocupante) : '<span class="text-body-secondary">' + (p.tipo === 'fuera' ? 'fuera de capacidad' : 'libre') + '</span>') +
                (p.tipo === 'asignado' && p.cambio !== 'mantiene' && p.ocupante_actual ? ' <span class="text-body-secondary">(ahora: ' + ui.esc(p.ocupante_actual) + ')</span>' : '') +
                (p.tipo === 'asignado' ? ' ' + insigniaCambio(p.cambio) : '') + '</li>';
            }).join('') + '</ul></div></div></div>';
        }).join('') + '</div>';
      }

      // ---------------------------------------------------------------- acciones
      function renombrar() {
        var c = est.actual;
        ui.formulario({
          titulo: 'Escenario #' + c.id,
          campos: [
            { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, atributos: { maxlength: 120 } },
            { nombre: 'notas', etiqueta: 'Notas', tipo: 'textarea', atributos: { maxlength: 500 }, ayuda: 'Por ejemplo, para qué reunión es o qué se acordó.' }
          ],
          valores: { nombre: c.nombre, notas: c.notas || '' },
          enviar: function (datos) { return PS.api.llamar('escenario', 'EDIT', { id: c.id, nombre: datos.nombre, notas: datos.notas || '' }); }
        }).then(function (r) { if (r) { mostrar(r.datos, false); cargarHistorial(); ui.toast('Escenario actualizado.'); } });
      }
      function borrar() {
        var c = est.actual;
        ui.confirmar({
          titulo: 'Borrar escenario', peligro: true, aceptar: 'Borrar',
          html: '<p>¿Borrar el escenario <strong>' + ui.esc(c.nombre) + '</strong> (#' + c.id + ')?</p><p class="small text-body-secondary mb-0">Solo se borra la propuesta: la ocupación real no cambia.</p>'
        }).then(function (si) {
          if (!si) { return; }
          PS.api.llamar('escenario', 'DELETE', { id: c.id }).then(function () {
            ui.toast('Escenario borrado.');
            est.pila = est.pila.filter(function (x) { return x !== c.id; });
            est.actual = null;
            cargarHistorial().then(function (lista) {
              var sig = est.pila.length ? est.pila[est.pila.length - 1] : (lista[0] && lista[0].id);
              if (sig) { abrir(sig, false); } else { sinEscenario(); }
            });
          }, function (e) { ui.toast(e.mensaje, 'danger'); });
        });
      }
      function exportar(formato) {
        PS.vistas.comparador.exportar({ id: est.actual.id, formato: formato });
      }
      function sinEscenario() {
        zEsc.innerHTML = '<div class="card shadow-sm"><div class="card-body">' + ui.vacio('bi-diagram-3', 'Elija una política y pulse «Calcular asignación» para ver la primera propuesta.') + '</div></div>';
      }

      // ---------------------------------------------------------------- arranque
      sinEscenario();
      var idUrl = q.escenario && /^\d+$/.test(q.escenario) ? parseInt(q.escenario, 10) : null;
      return Promise.all([cargarReglas(), cargarHistorial()]).then(function (rs) {
        var lista = rs[1];
        var id = idUrl || (est.actual && est.actual.id) || (lista[0] && lista[0].id);
        if (id) { return abrir(id, !est.pila.length || est.pila[est.pila.length - 1] !== id); }
      });
    }
  };
})(window.PS = window.PS || {});
