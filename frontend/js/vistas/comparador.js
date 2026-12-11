/*
 * PODSpace · Comparador de escenarios y tablas resumen (E5)
 *
 * Se eligen de 2 a 4 escenarios del historial (el primero, «A», es la base) y
 * se ven lado a lado: indicadores con la diferencia respecto a A (con flecha y
 * texto, no solo color), despachos necesarios frente a disponibles por centro y
 * los docentes cuyo resultado cambia de un escenario a otro (paginado, se carga
 * al abrirlo). La comparación y cada escenario se exportan en CSV y PDF.
 *
 * También expone tablaNecesarios/tablaEdificios/exportar, que usa la vista de
 * asignación para la pestaña «Necesarios / disponibles».
 */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  var ESTADO = {
    asignado: { etiqueta: 'Asignado', icono: 'bi-check-circle-fill', clase: 'res-asignado' },
    sin_plaza: { etiqueta: 'Sin plaza', icono: 'bi-x-octagon-fill', clase: 'res-sin_plaza' },
    excluido: { etiqueta: 'Excluido', icono: 'bi-slash-circle', clase: 'res-excluido' }
  };
  var POLITICA = { titulacion: 'Por titulación', departamento: 'Por departamento' };

  function letra(i) { return String.fromCharCode(65 + i); }
  function insigniaLetra(i, nombre) {
    return '<span class="letra-esc letra-' + i + '" title="' + ui.esc(nombre || '') + '">' + letra(i) + '</span>';
  }
  function puesto(u) {
    if (!u) { return '<span class="text-body-tertiary">—</span>'; }
    return '<span class="text-nowrap" title="' + ui.esc(u.centro_codigo + ' · ' + u.edificio_codigo + ' · despacho ' + u.despacho_codigo) + '">' +
      ui.esc(u.edificio_codigo + ' ' + u.despacho_codigo) + ' <span class="text-body-secondary">p. ' + u.numero + '</span></span>';
  }
  function insigniaEstado(k) {
    var e = ESTADO[k];
    return '<span class="resultado ' + e.clase + '"><i class="bi ' + e.icono + '" aria-hidden="true"></i>' + e.etiqueta + '</span>';
  }
  /** Diferencia respecto a A con flecha y texto: «+3 (peor)». sentido: 1 más es mejor, -1 menos es mejor, 0 neutro. */
  function diferencia(d, sentido) {
    if (d === null || d === undefined) { return ''; }
    if (d === 0) { return '<span class="dif dif-igual">= <span class="visually-hidden">igual que A</span></span>'; }
    var bueno = sentido === 0 ? null : (d > 0) === (sentido > 0);
    var clase = bueno === null ? 'dif-neutra' : bueno ? 'dif-mejor' : 'dif-peor';
    var txt = bueno === null ? '' : bueno ? 'mejor' : 'peor';
    return '<span class="dif ' + clase + '"><i class="bi ' + (d > 0 ? 'bi-arrow-up' : 'bi-arrow-down') + '" aria-hidden="true"></i>' + (d > 0 ? '+' : '') + d +
      (txt ? ' <span class="dif-texto">' + txt + '</span>' : '') + '<span class="visually-hidden"> respecto a A</span></span>';
  }
  function balance(b) {
    return '<span class="balance' + (b < 0 ? ' balance-falta' : '') + '">' + (b > 0 ? '+' : '') + b +
      '<span class="visually-hidden">' + (b < 0 ? ' (faltan ' + (-b) + ' puestos)' : ' (sobran ' + b + ' puestos)') + '</span></span>';
  }

  // ------------------------------------------------------------------ tablas resumen (también en la vista de asignación)

  function tablaNecesarios(t) {
    var fila = function (c, total) {
      var cel = total ? 'th' : 'td';
      var cab = total ? '<th scope="row">Total</th>'
        : '<th scope="row"><abbr title="' + ui.esc(c.nombre) + '" class="text-decoration-none">' + ui.esc(c.codigo) + '</abbr></th>';
      return '<tr' + (total ? ' class="table-light"' : '') + '>' + cab +
        '<' + cel + ' class="text-end">' + c.demanda + '</' + cel + '><' + cel + ' class="text-end">' + c.puestos_disponibles + '</' + cel + '>' +
        '<' + cel + ' class="text-end">' + balance(c.balance) + '</' + cel + '>' +
        '<' + cel + ' class="text-end">' + c.despachos_necesarios + '</' + cel + '><' + cel + ' class="text-end">' + c.despachos_disponibles + '</' + cel + '>' +
        '<' + cel + ' class="text-end">' + c.despachos_usados + '</' + cel + '><' + cel + ' class="text-end">' + c.despachos_vacios + '</' + cel + '>' +
        '<' + cel + ' class="text-end">' + ui.numero(c.ocupacion) + ' %</' + cel + '>' +
        '</tr>';
    };
    return '<h3 class="h6">Despachos necesarios frente a disponibles por centro</h3>' +
      '<div class="table-responsive mb-4"><table class="table table-sm align-middle tabla-necesarios"><caption class="visually-hidden">Despachos necesarios frente a disponibles por centro</caption>' +
      '<thead class="table-light"><tr><th scope="col" rowspan="2" class="align-bottom">Centro</th><th scope="colgroup" colspan="3" class="text-center border-start">Puestos</th>' +
      '<th scope="colgroup" colspan="4" class="text-center border-start">Despachos</th><th scope="col" rowspan="2" class="text-end align-bottom border-start">Ocupación</th></tr><tr>' +
      '<th scope="col" class="text-end border-start" title="Docentes que corresponden al centro (sin excluidos)">Demanda</th><th scope="col" class="text-end" title="Puestos que se reparten">Disponibles</th>' +
      '<th scope="col" class="text-end" title="Puestos − demanda">Balance</th><th scope="col" class="text-end border-start">Necesarios</th><th scope="col" class="text-end" title="Despachos con algún puesto para repartir">Disponibles</th>' +
      '<th scope="col" class="text-end">Ocupados</th><th scope="col" class="text-end" title="Disponibles que se quedan sin asignar">Vacíos</th></tr></thead><tbody>' +
      t.por_centro.map(function (c) { return fila(c, false); }).join('') + '</tbody><tfoot>' + fila(t.total, true) + '</tfoot></table></div>' +
      (t.sin_centro ? '<p class="small text-warning-emphasis"><i class="bi bi-exclamation-triangle me-1" aria-hidden="true"></i>' + t.sin_centro +
        ' docente(s) sin centro asignable no cuentan en la demanda de ningún centro.</p>' : '');
  }

  function tablaEdificios(t) {
    return '<h3 class="h6">Resumen por edificio</h3>' +
      '<div class="table-responsive"><table class="table table-sm align-middle mb-0"><caption class="visually-hidden">Resumen de despachos por edificio</caption>' +
      '<thead class="table-light"><tr><th scope="col">Centro</th><th scope="col">Edificio</th><th scope="col" class="text-end">Despachos</th><th scope="col" class="text-end">Ocupados</th>' +
      '<th scope="col" class="text-end">Vacíos</th><th scope="col" class="text-end">Puestos</th><th scope="col" class="text-end">Asignados</th><th scope="col" class="text-end">Libres</th>' +
      '<th scope="col" class="text-end" title="Puestos que no se reparten">Fijos</th><th scope="col" class="text-end">Ocupación</th></tr></thead><tbody>' +
      t.por_edificio.map(function (e) {
        return '<tr><td>' + ui.esc(e.centro_codigo) + '</td><th scope="row">' + ui.esc(e.codigo) + '</th><td class="text-end">' + e.despachos + '</td>' +
          '<td class="text-end">' + e.despachos_usados + '</td><td class="text-end">' + e.despachos_vacios + '</td><td class="text-end">' + e.puestos_disponibles + '</td>' +
          '<td class="text-end">' + e.asignados + '</td><td class="text-end">' + e.puestos_libres + '</td><td class="text-end">' + e.puestos_fijos + '</td>' +
          '<td class="text-end">' + ui.numero(e.ocupacion) + ' %</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  /** params: { id } o { ids }, más formato (csv|pdf). */
  function exportar(params) {
    var pdf = params.formato === 'pdf';
    ui.toast(pdf ? 'Preparando el PDF…' : 'Preparando el CSV…');
    return PS.api.descargar('escenario', 'EXPORTAR', params).then(function (r) {
      if (pdf && PS.api.modoDemo()) {
        ui.toast(r.imprimir ? 'Modo demo: el informe se ha abierto para imprimirlo o guardarlo como PDF.'
          : 'Modo demo: se ha descargado el informe en HTML; ábralo e imprímalo como PDF.');
      } else {
        ui.toast('Descargado: ' + r.nombre);
      }
    }, function (e) { ui.toast(e.mensaje || 'No se ha podido exportar.', 'danger'); });
  }

  // ------------------------------------------------------------------ vista

  PS.vistas = PS.vistas || {};
  PS.vistas.comparador = {
    titulo: 'Comparar escenarios',
    tablaNecesarios: tablaNecesarios,
    tablaEdificios: tablaEdificios,
    exportar: exportar,
    render: function (cont, ruta) {
      var q = ruta.query || {};
      var est = {
        lista: [],
        seleccion: String(q.ids || '').split(',').filter(function (x) { return /^\d+$/.test(x); }).map(Number)
          .filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, PS.comparador.MAX_ESCENARIOS),
        cmp: null, docentes: { pagina: 1, q: '', todos: false }
      };

      cont.innerHTML =
        '<div class="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3"><div><h1 class="h3 mb-1">Comparar escenarios</h1>' +
        '<p class="text-body-secondary mb-0">Elija de 2 a 4 escenarios. El primero (A) es la base: las diferencias se cuentan respecto a él.</p></div>' +
        '<a class="btn btn-outline-secondary btn-sm" href="#/asignacion"><i class="bi bi-diagram-3 me-1" aria-hidden="true"></i>Ir a asignación</a></div>' +
        '<div class="row g-3"><div class="col-xl-3"><div class="card shadow-sm"><div class="card-header bg-body d-flex justify-content-between align-items-center">' +
        '<h2 class="h6 mb-0">Escenarios</h2><span class="small text-body-secondary" data-zona="cuenta"></span></div>' +
        '<div class="list-group list-group-flush lista-comparar" data-zona="lista" role="group" aria-label="Escenarios para comparar">' + ui.cargando() + '</div>' +
        '<div class="card-footer bg-body"><button type="button" class="btn btn-primary w-100" data-accion="comparar" disabled>' +
        '<i class="bi bi-layout-three-columns me-1" aria-hidden="true"></i>Comparar</button>' +
        '<div class="form-text" data-zona="ayuda-sel"></div></div></div></div>' +
        '<div class="col-xl-9" data-zona="resultado"></div></div>';

      var zLista = cont.querySelector('[data-zona="lista"]');
      var zRes = cont.querySelector('[data-zona="resultado"]');
      var botonComparar = cont.querySelector('[data-accion="comparar"]');
      botonComparar.addEventListener('click', comparar);
      sinComparacion();

      // ------------------------------------------------------------ selección
      function pintarLista() {
        cont.querySelector('[data-zona="cuenta"]').textContent = est.lista.length + ' guardado' + (est.lista.length === 1 ? '' : 's');
        if (!est.lista.length) {
          zLista.innerHTML = '<div class="list-group-item small text-body-secondary">No hay escenarios. Calcule al menos dos en <a href="#/asignacion">Asignación</a>.</div>';
          actualizarBoton();
          return;
        }
        var lleno = est.seleccion.length >= PS.comparador.MAX_ESCENARIOS;
        zLista.innerHTML = est.lista.map(function (c) {
          var pos = est.seleccion.indexOf(c.id), sel = pos !== -1, t = c.resumen.totales;
          return '<label class="list-group-item list-group-item-action d-flex gap-2 align-items-start item-comparar' + (sel ? ' seleccionado' : '') + '">' +
            '<input class="form-check-input mt-1 flex-shrink-0" type="checkbox" value="' + c.id + '"' + (sel ? ' checked' : '') + (!sel && lleno ? ' disabled' : '') + '>' +
            '<span class="flex-grow-1 min-w-0"><span class="d-flex justify-content-between gap-2"><span class="fw-semibold text-truncate">' + ui.esc(c.nombre) + '</span>' +
            '<span class="small text-nowrap">' + (sel ? insigniaLetra(pos, c.nombre) + '<span class="visually-hidden"> (escenario ' + letra(pos) + ')</span>' : '#' + c.id) + '</span></span>' +
            '<span class="d-block small text-body-secondary">' + ui.esc(POLITICA[c.politica] || c.politica) + ' · ' + ui.esc(c.curso_academico) + '</span>' +
            '<span class="d-block small text-body-secondary">' + t.asignados + ' asignados · ' + t.sin_plaza + ' sin plaza' +
            (c.desactualizado ? ' · <span class="text-warning-emphasis"><i class="bi bi-exclamation-triangle" aria-hidden="true"></i> desactualizado</span>' : '') + '</span></span></label>';
        }).join('');
        zLista.querySelectorAll('input[type="checkbox"]').forEach(function (cb) {
          cb.addEventListener('change', function () {
            var id = parseInt(cb.value, 10);
            if (cb.checked) { if (est.seleccion.indexOf(id) === -1) { est.seleccion.push(id); } } else { est.seleccion = est.seleccion.filter(function (x) { return x !== id; }); }
            pintarLista();
            var foco = zLista.querySelector('input[value="' + id + '"]');
            if (foco) { foco.focus(); }
          });
        });
        actualizarBoton();
      }
      function actualizarBoton() {
        var n = est.seleccion.length, min = PS.comparador.MIN_ESCENARIOS, max = PS.comparador.MAX_ESCENARIOS;
        botonComparar.disabled = n < min || n > max;
        botonComparar.innerHTML = '<i class="bi bi-layout-three-columns me-1" aria-hidden="true"></i>Comparar' + (n ? ' (' + n + ')' : '');
        cont.querySelector('[data-zona="ayuda-sel"]').textContent = n < min ? 'Marque al menos ' + min + ' escenarios.' :
          n >= max ? 'Máximo ' + max + ' escenarios.' : 'El orden en que los marca da las letras A, B, C…';
      }

      function cargarLista() {
        return PS.api.llamar('escenario', 'SEARCH', { tam_pagina: 50 }).then(function (r) {
          est.lista = r.datos;
          var ids = est.lista.map(function (c) { return c.id; });
          est.seleccion = est.seleccion.filter(function (x) { return ids.indexOf(x) !== -1; });
          pintarLista();
        }, function (e) { zLista.innerHTML = '<div class="list-group-item">' + ui.error(e, cargarLista) + '</div>'; });
      }

      // ------------------------------------------------------------ comparación
      function sinComparacion() {
        zRes.innerHTML = '<div class="card shadow-sm"><div class="card-body">' +
          ui.vacio('bi-layout-three-columns', 'Marque de 2 a 4 escenarios a la izquierda y pulse «Comparar».') + '</div></div>';
      }

      function comparar() {
        if (est.seleccion.length < PS.comparador.MIN_ESCENARIOS) { return; }
        var ids = est.seleccion.join(',');
        zRes.innerHTML = ui.cargando('Comparando escenarios…');
        try { history.replaceState(null, '', '#/comparador?ids=' + ids); } catch (e) { /* sin historial */ }
        return PS.api.llamar('escenario', 'COMPARAR', { ids: ids }).then(function (r) {
          est.cmp = r.datos; est.docentes.pagina = 1;
          pintarComparacion();
        }, function (e) { zRes.innerHTML = ui.error(e, comparar); });
      }

      function pintarComparacion() {
        var c = est.cmp, n = c.escenarios.length;
        var cabEsc = c.escenarios.map(function (e, i) {
          return '<li class="d-flex gap-2 align-items-baseline">' + insigniaLetra(i, e.nombre) + '<span><a href="#/asignacion?escenario=' + e.id + '" class="fw-semibold">' + ui.esc(e.nombre) + '</a> ' +
            '<span class="small text-body-secondary">#' + e.id + ' · ' + ui.esc(POLITICA[e.politica] || e.politica) + ' · ' + ui.esc(e.curso_academico) +
            (e.parametros.departamentos_aparte.length ? ' · aparte: ' + ui.esc(e.parametros.departamentos_aparte.join(', ')) : '') +
            (e.parametros.mantener ? '' : ' · sin mantener puestos') + '</span></span></li>';
        }).join('');
        var avisos = c.avisos.map(function (a) {
          return '<div class="alert alert-warning small py-2 mb-2" role="status"><i class="bi bi-exclamation-triangle me-1" aria-hidden="true"></i>' + ui.esc(a) + '</div>';
        }).join('');

        var cabInd = '<th scope="col">Indicador</th>' + c.escenarios.map(function (e, i) {
          return '<th scope="col" class="text-end">' + insigniaLetra(i, e.nombre) + '<span class="visually-hidden">' + ui.esc(e.nombre) + '</span></th>';
        }).join('');
        var filasInd = c.indicadores.map(function (x) {
          return '<tr><th scope="row" class="fw-normal">' + ui.esc(x.nombre) + '</th>' + x.valores.map(function (v, i) {
            return '<td class="text-end"><span class="fw-semibold">' + v + '</span>' + (i > 0 ? '<div class="small">' + diferencia(x.diferencias[i], x.sentido) + '</div>' : '') + '</td>';
          }).join('') + '</tr>';
        }).join('');

        var filasCen = c.por_centro.map(function (cen) {
          var total = cen.codigo === 'TOTAL';
          return '<tr' + (total ? ' class="table-light"' : '') + '><th scope="row">' + (total ? 'Total' : '<abbr title="' + ui.esc(cen.nombre) + '" class="text-decoration-none">' + ui.esc(cen.codigo) + '</abbr>') + '</th>' +
            cen.valores.map(function (v) {
              if (!v) { return '<td class="text-body-tertiary">—</td>'; }
              return '<td><div class="celda-centro"><span title="Demanda / puestos que se reparten">' + v.demanda + ' / ' + v.puestos_disponibles + '</span> ' + balance(v.balance) +
                '<div class="small text-body-secondary">' + v.despachos_necesarios + ' de ' + v.despachos_disponibles + ' despachos' +
                (v.sin_plaza ? ' · <span class="text-danger-emphasis">' + v.sin_plaza + ' sin plaza</span>' : '') + '</div></div></td>';
            }).join('') + '</tr>';
        }).join('');

        zRes.innerHTML =
          '<div class="card shadow-sm mb-3"><div class="card-body"><div class="d-flex flex-wrap justify-content-between gap-2 align-items-start">' +
          '<div><h2 class="h5 mb-2">Comparación de ' + n + ' escenarios</h2><ul class="list-unstyled mb-0 d-grid gap-1">' + cabEsc + '</ul></div>' +
          '<div class="d-flex flex-wrap gap-2"><button type="button" class="btn btn-sm btn-outline-secondary" data-exportar="csv"><i class="bi bi-filetype-csv me-1" aria-hidden="true"></i>CSV</button>' +
          '<button type="button" class="btn btn-sm btn-outline-secondary" data-exportar="pdf"><i class="bi bi-filetype-pdf me-1" aria-hidden="true"></i>PDF</button></div></div>' +
          (avisos ? '<div class="mt-3">' + avisos + '</div>' : '') + '</div></div>' +
          '<div class="row g-3 mb-3"><div class="col-xxl-6"><div class="card shadow-sm h-100"><div class="card-header bg-body"><h3 class="h6 mb-0">Indicadores</h3></div><div class="card-body">' +
          '<div class="table-responsive"><table class="table table-sm align-middle mb-0 tabla-indicadores"><caption class="visually-hidden">Indicadores de cada escenario y diferencia respecto a A</caption>' +
          '<thead class="table-light"><tr>' + cabInd + '</tr></thead><tbody>' + filasInd + '</tbody></table></div>' +
          '<p class="small text-body-secondary mt-2 mb-0"><i class="bi bi-arrow-up" aria-hidden="true"></i><i class="bi bi-arrow-down me-1" aria-hidden="true"></i>diferencia respecto a A; «mejor» o «peor» según el indicador.</p>' +
          '</div></div></div>' +
          '<div class="col-xxl-6"><div class="card shadow-sm h-100"><div class="card-header bg-body"><h3 class="h6 mb-0">Necesarios frente a disponibles por centro</h3></div><div class="card-body">' +
          '<div class="table-responsive"><table class="table table-sm align-middle mb-0"><caption class="visually-hidden">Demanda, puestos, balance y despachos necesarios de cada centro en cada escenario</caption>' +
          '<thead class="table-light"><tr><th scope="col">Centro</th>' + c.escenarios.map(function (e, i) { return '<th scope="col">' + insigniaLetra(i, e.nombre) + '<span class="visually-hidden">' + ui.esc(e.nombre) + '</span></th>'; }).join('') +
          '</tr></thead><tbody>' + filasCen + '</tbody></table></div>' +
          '<p class="small text-body-secondary mt-2 mb-0">Demanda / puestos y balance; debajo, despachos necesarios de los disponibles.</p></div></div></div></div>' +
          '<div class="card shadow-sm"><div class="card-header bg-body d-flex flex-wrap justify-content-between gap-2 align-items-center">' +
          '<h3 class="h6 mb-0">Docentes</h3><span class="small text-body-secondary">' + c.docentes.distintos + ' con resultado distinto · ' + c.docentes.iguales + ' iguales en todos</span></div>' +
          '<div class="card-body"><form class="row g-2 align-items-end mb-3" role="search" aria-label="Filtrar docentes"><div class="col-md-6">' +
          '<label class="form-label small mb-1" for="cmp-q">Buscar</label><input type="search" class="form-control form-control-sm" id="cmp-q" name="q" placeholder="Nombre, identificador o departamento"></div>' +
          '<div class="col-auto"><div class="form-check mb-1"><input class="form-check-input" type="checkbox" id="cmp-todos" name="todos"><label class="form-check-label small" for="cmp-todos">Mostrar también los que no cambian</label></div></div></form>' +
          '<div data-zona="docentes"></div><div data-zona="paginador"></div></div></div>';

        zRes.querySelectorAll('[data-exportar]').forEach(function (b) {
          b.addEventListener('click', function () { exportar({ ids: est.seleccion.join(','), formato: b.getAttribute('data-exportar') }); });
        });
        var form = zRes.querySelector('form');
        form.q.value = est.docentes.q; form.todos.checked = est.docentes.todos;
        form.addEventListener('submit', function (ev) { ev.preventDefault(); });
        var recargar = ui.debounce(function () { est.docentes.pagina = 1; cargarDocentes(); }, 300);
        form.q.addEventListener('input', function () { est.docentes.q = form.q.value; recargar(); });
        form.todos.addEventListener('change', function () { est.docentes.todos = form.todos.checked; est.docentes.pagina = 1; cargarDocentes(); });
        cargarDocentes();
      }

      function cargarDocentes() {
        var zD = zRes.querySelector('[data-zona="docentes"]'), zP = zRes.querySelector('[data-zona="paginador"]');
        if (!zD) { return; }
        var c = est.cmp;
        zD.innerHTML = ui.cargando(); zP.innerHTML = '';
        var p = { ids: est.seleccion.join(','), pagina: est.docentes.pagina, tam_pagina: (window.PODSPACE_CONFIG || {}).TAM_PAGINA || 10,
          solo_distintos: est.docentes.todos ? 'no' : 'si' };
        if (est.docentes.q.trim()) { p.q = est.docentes.q.trim(); }
        PS.api.llamar('escenario', 'COMPARAR_DOCENTES', p).then(function (r) {
          if (est.cmp !== c) { return; }
          if (!r.datos.length) {
            zD.innerHTML = ui.vacio('bi-people', est.docentes.todos || est.docentes.q ? 'Ningún docente con estos filtros.' : 'Todos los docentes tienen el mismo resultado en estos escenarios.');
            return;
          }
          zD.innerHTML = '<div class="table-responsive"><table class="table table-sm table-hover align-middle mb-0 tabla-cmp-docentes"><caption class="visually-hidden">Resultado de cada docente en cada escenario</caption>' +
            '<thead class="table-light"><tr><th scope="col">Docente</th><th scope="col">Puesto actual</th>' +
            c.escenarios.map(function (e, i) { return '<th scope="col">' + insigniaLetra(i, e.nombre) + '<span class="visually-hidden">' + ui.esc(e.nombre) + '</span></th>'; }).join('') +
            '</tr></thead><tbody>' + r.datos.map(function (d) {
              var base = d.valores[0];
              return '<tr><td><a class="fw-semibold" href="#/docentes/' + d.docente_id + '">' + ui.esc(d.nombre) + '</a><div class="small text-body-secondary">' +
                ui.esc(d.identificador) + ' · ' + ui.esc(d.categoria_codigo) + ' · ' + ui.esc(d.departamento_nombre) + '</div></td>' +
                '<td class="small">' + puesto(d.actual) + '</td>' +
                d.valores.map(function (v, i) {
                  if (!v) { return '<td class="text-body-tertiary small">No está en este escenario</td>'; }
                  var distinto = i > 0 && (!base || base.estado !== v.estado || ((base.propuesto && base.propuesto.puesto_id) || null) !== ((v.propuesto && v.propuesto.puesto_id) || null));
                  return '<td class="small' + (distinto ? ' celda-distinta' : '') + '">' + insigniaEstado(v.estado) + '<div>' + puesto(v.propuesto) + '</div>' +
                    (distinto ? '<span class="marca-distinta"><i class="bi bi-arrow-left-right" aria-hidden="true"></i>distinto de A</span>' : '') + '</td>';
                }).join('') + '</tr>';
            }).join('') + '</tbody></table></div>';
          zP.appendChild(ui.paginador(r.paginacion, function (n) { est.docentes.pagina = n; cargarDocentes(); }));
        }, function (e) { zD.innerHTML = ui.error(e, cargarDocentes); });
      }

      return cargarLista().then(function () {
        if (est.seleccion.length >= PS.comparador.MIN_ESCENARIOS) { return comparar(); }
      });
    }
  };
})(window.PS = window.PS || {});
