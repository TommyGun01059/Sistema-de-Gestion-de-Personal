/*
 * PODSpace · Informe de ocupación actual de despachos (RF-05, E3)
 *
 * Panel con indicadores por clase de ocupación (docente con POD, investigador,
 * sin POD, reservado, libre), reparto por centro y edificio, y detalle por
 * despacho, puesto y desajuste. Todos los números salen de la misma consulta
 * filtrada en el servidor, así que los totales cuadran con el detalle.
 * Accesible: cada clase lleva icono, texto y trama, no solo color.
 */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  var CLASES = [
    { clave: 'docente_pod', etiqueta: 'Docente con POD', corta: 'POD', icono: 'bi-person-video3' },
    { clave: 'investigador', etiqueta: 'Investigador/a', corta: 'Inv.', icono: 'bi-lightbulb' },
    { clave: 'sin_pod', etiqueta: 'Sin POD', corta: 'Sin POD', icono: 'bi-person-dash' },
    { clave: 'reservado', etiqueta: 'Reservado', corta: 'Res.', icono: 'bi-bookmark-fill' },
    { clave: 'libre', etiqueta: 'Libre', corta: 'Libre', icono: 'bi-circle' }
  ];
  var DESAJUSTES = {
    no_vinculado: { etiqueta: 'No vinculado al censo', icono: 'bi-link-45deg' },
    otro_centro: { etiqueta: 'Fuera de su centro', icono: 'bi-signpost-split' },
    varios_puestos: { etiqueta: 'Varios puestos', icono: 'bi-files' },
    sin_despacho: { etiqueta: 'Sin despacho', icono: 'bi-house-x' }
  };
  function clase(k) { return CLASES.filter(function (c) { return c.clave === k; })[0] || CLASES[2]; }

  /** Insignia accesible de una clase de ocupación (icono + texto). */
  function insigniaClase(k) {
    var c = clase(k);
    return '<span class="clase clase-' + c.clave + '"><i class="bi ' + c.icono + '" aria-hidden="true"></i>' + ui.esc(c.etiqueta) + '</span>';
  }
  function insigniaDesajuste(k) {
    var d = DESAJUSTES[k] || { etiqueta: k, icono: 'bi-exclamation-triangle' };
    return '<span class="desajuste"><i class="bi ' + d.icono + '" aria-hidden="true"></i>' + ui.esc(d.etiqueta) + '</span>';
  }
  /** Barra apilada por clase: segmentos con trama propia y descripción textual. */
  function barraClases(g) {
    var total = g.puestos || 0;
    var texto = CLASES.map(function (c) { return g[c.clave] + ' ' + c.etiqueta.toLowerCase(); }).join(', ') + ' (de ' + total + ' puestos)';
    var seg = CLASES.map(function (c) {
      if (!g[c.clave] || !total) { return ''; }
      return '<span class="seg seg-' + c.clave + '" style="width:' + (100 * g[c.clave] / total) + '%" title="' + ui.esc(c.etiqueta + ': ' + g[c.clave]) + '"></span>';
    }).join('');
    return '<div class="barra-clases" role="img" aria-label="' + ui.esc(texto) + '">' + seg + '</div>';
  }
  function leyenda() {
    return '<div class="leyenda leyenda-clases small" aria-hidden="true">' + CLASES.map(function (c) {
      return '<span><span class="muestra seg-' + c.clave + '"></span><i class="bi ' + c.icono + '"></i> ' + ui.esc(c.etiqueta) + '</span>';
    }).join('') + '</div>';
  }
  PS.ocupacionUI = { CLASES: CLASES, DESAJUSTES: DESAJUSTES, insigniaClase: insigniaClase, insigniaDesajuste: insigniaDesajuste, barraClases: barraClases, leyenda: leyenda };

  function balance(b) {
    if (b === undefined || b === null) { return '<span class="text-body-tertiary">—</span>'; }
    if (b < 0) { return '<span class="balance balance-falta"><i class="bi bi-arrow-down" aria-hidden="true"></i>' + b + '<span class="visually-hidden"> (faltan ' + (-b) + ' puestos)</span></span>'; }
    return '<span class="balance"><i class="bi bi-arrow-up" aria-hidden="true"></i>+' + b + '<span class="visually-hidden"> (sobran ' + b + ' puestos)</span></span>';
  }

  var estado = { filtros: {}, pestana: 'despachos', pagina: 1 };

  PS.vistas = PS.vistas || {};
  PS.vistas.ocupacion = {
    titulo: 'Ocupación de despachos',
    render: function (cont, ruta) {
      var q = ruta.query || {};
      if (Object.keys(q).length) { estado.filtros = Object.assign({}, q); estado.pagina = 1; if (q.pestana) { estado.pestana = q.pestana; delete estado.filtros.pestana; } }

      cont.innerHTML =
        '<div class="cabecera-vista"><div><h1 class="h3 mb-1"><i class="bi bi-pie-chart me-2" aria-hidden="true"></i>Ocupación de despachos</h1>' +
        '<p class="text-body-secondary mb-0">Quién ocupa cada puesto hoy: docentes con POD, investigadores y personal sin POD, y qué queda libre.</p></div>' +
        '<div class="d-flex flex-wrap gap-2">' +
        '<button type="button" class="btn btn-outline-secondary" data-accion="exportar"><i class="bi bi-filetype-csv me-1" aria-hidden="true"></i>Exportar CSV</button>' +
        '<button type="button" class="btn btn-outline-primary" data-accion="vincular"><i class="bi bi-link-45deg me-1" aria-hidden="true"></i>Vincular ocupantes</button></div></div>' +
        '<div class="card shadow-sm mb-3"><div class="card-body">' +
        '<form class="row g-2 align-items-end filtros-ocupacion" role="search" aria-label="Filtros del informe de ocupación">' +
        selector('curso_academico', 'Curso', 'Último con POD', 'col-6 col-md-4 col-lg-2') +
        selector('centro_id', 'Centro', 'Todos', 'col-6 col-md-4 col-lg-2') +
        selector('edificio_id', 'Edificio', 'Todos', 'col-6 col-md-4 col-lg-2') +
        selector('titulacion_id', 'Titulación', 'Todas', 'col-6 col-md-4 col-lg-2') +
        selector('estado', 'Estado del despacho', 'Todos', 'col-6 col-md-4 col-lg-2') +
        selector('clase', 'Clase de puesto', 'Todas', 'col-6 col-md-4 col-lg-2') +
        '<div class="col-md-6 col-lg-4"><label class="form-label small mb-1" for="oc-q">Buscar</label><div class="input-group input-group-sm"><span class="input-group-text"><i class="bi bi-search" aria-hidden="true"></i></span>' +
        '<input type="search" class="form-control" id="oc-q" name="q" placeholder="Ocupante, identificador, despacho o edificio"></div></div>' +
        '<div class="col-auto"><div class="form-check mb-1"><input class="form-check-input" type="checkbox" id="oc-desajustes" name="desajustes" value="si">' +
        '<label class="form-check-label small" for="oc-desajustes">Solo con desajustes</label></div></div>' +
        '<div class="col-auto"><button type="button" class="btn btn-sm btn-outline-secondary" data-accion="limpiar"><i class="bi bi-x-circle me-1" aria-hidden="true"></i>Limpiar filtros</button></div>' +
        '</form></div></div>' +
        '<div data-zona="resumen" aria-live="polite"></div>' +
        '<div class="card shadow-sm"><div class="card-header bg-body pb-0"><ul class="nav nav-tabs card-header-tabs" role="tablist">' +
        pestana('despachos', 'Despachos', 'bi-door-open') + pestana('puestos', 'Puestos', 'bi-person-workspace') + pestana('desajustes', 'Desajustes', 'bi-exclamation-triangle') +
        '</ul></div><div class="card-body"><div data-zona="detalle" role="tabpanel"></div><div data-zona="paginador"></div></div></div>';

      function selector(nombre, etiqueta, todos, ancho) {
        return '<div class="' + ancho + '"><label class="form-label small mb-1" for="oc-' + nombre + '">' + etiqueta + '</label>' +
          '<select class="form-select form-select-sm" id="oc-' + nombre + '" name="' + nombre + '"><option value="">' + todos + '</option></select></div>';
      }
      function pestana(clave, etiqueta, icono) {
        return '<li class="nav-item" role="presentation"><button type="button" class="nav-link" role="tab" data-pestana="' + clave + '" aria-selected="false">' +
          '<i class="bi ' + icono + ' me-1" aria-hidden="true"></i>' + etiqueta + ' <span class="badge rounded-pill text-bg-light border" data-contador="' + clave + '"></span></button></li>';
      }

      var form = cont.querySelector('form');
      var zonaRes = cont.querySelector('[data-zona="resumen"]');
      var zonaDet = cont.querySelector('[data-zona="detalle"]');
      var zonaPag = cont.querySelector('[data-zona="paginador"]');

      function opciones(nombre, lista) {
        var sel = form.elements[nombre];
        sel.innerHTML = sel.options[0].outerHTML + lista.map(function (o) { return '<option value="' + ui.esc(o.valor) + '">' + ui.esc(o.etiqueta) + '</option>'; }).join('');
        sel.value = estado.filtros[nombre] || '';
      }
      function cargarEdificios() {
        return PS.opciones.edificios(estado.filtros.centro_id || null).then(function (l) { opciones('edificio_id', l); });
      }
      opciones('estado', [{ valor: 'libre', etiqueta: 'Libre (sin uso)' }, { valor: 'parcial', etiqueta: 'Parcialmente ocupado' }, { valor: 'completo', etiqueta: 'Completo' }]);
      opciones('clase', CLASES.map(function (c) { return { valor: c.clave, etiqueta: c.etiqueta }; }));
      form.elements.q.value = estado.filtros.q || '';
      form.elements.desajustes.checked = estado.filtros.desajustes === 'si';
      var listos = Promise.all([
        PS.opciones.cursos().then(function (l) { opciones('curso_academico', l); }),
        PS.opciones.centros().then(function (l) { opciones('centro_id', l); }),
        cargarEdificios(),
        PS.opciones.titulaciones().then(function (l) { opciones('titulacion_id', l); })
      ]).catch(function (e) { ui.toast(e.mensaje || 'No se han podido cargar los filtros.', 'danger'); });

      function filtrosActivos() {
        var f = {};
        Object.keys(estado.filtros).forEach(function (k) { if (estado.filtros[k]) { f[k] = estado.filtros[k]; } });
        return f;
      }
      var recargar = ui.debounce(function () { estado.pagina = 1; cargarTodo(); }, 300);
      form.addEventListener('submit', function (ev) { ev.preventDefault(); });
      form.addEventListener('input', function (ev) { if (ev.target.name === 'q') { estado.filtros.q = ev.target.value; recargar(); } });
      form.addEventListener('change', function (ev) {
        var n = ev.target.name;
        if (n === 'q') { return; }
        estado.filtros[n] = ev.target.type === 'checkbox' ? (ev.target.checked ? 'si' : '') : ev.target.value;
        estado.pagina = 1;
        if (n === 'centro_id') { estado.filtros.edificio_id = ''; cargarEdificios().then(cargarTodo); return; }
        cargarTodo();
      });
      cont.querySelector('[data-accion="limpiar"]').addEventListener('click', function () {
        estado.filtros = {}; estado.pagina = 1;
        if (window.location.hash.indexOf('?') !== -1) { window.location.hash = '#/ocupacion'; return; }
        PS.app.recargarVista();
      });
      cont.querySelectorAll('[data-pestana]').forEach(function (b) {
        b.addEventListener('click', function () { estado.pestana = b.getAttribute('data-pestana'); estado.pagina = 1; marcarPestana(); cargarDetalle(); });
      });
      function marcarPestana() {
        cont.querySelectorAll('[data-pestana]').forEach(function (b) {
          var act = b.getAttribute('data-pestana') === estado.pestana;
          b.classList.toggle('active', act); b.setAttribute('aria-selected', String(act));
        });
      }

      // ---------------------------------------------------------------- resumen
      function cargarResumen() {
        zonaRes.innerHTML = ui.cargando('Calculando la ocupación…');
        return PS.api.llamar('ocupacion', 'RESUMEN', filtrosActivos()).then(function (r) { pintarResumen(r.datos); }, function (e) { zonaRes.innerHTML = ui.error(e, cargarResumen); });
      }
      function kpi(valor, etiqueta, c, filtro) {
        var dentro = '<span class="kpi-valor">' + valor + '</span><span class="kpi-etiqueta">' + (c ? '<i class="bi ' + clase(c).icono + ' me-1" aria-hidden="true"></i>' : '') + etiqueta + '</span>';
        return '<div class="col-6 col-md-3 col-xl">' + (filtro ? '<button type="button" class="kpi kpi-enlace kpi-boton' + (c ? ' kpi-' + c : '') + '" data-filtro="' + filtro + '">' + dentro + '</button>' : '<div class="kpi">' + dentro + '</div>') + '</div>';
      }
      function pintarResumen(d) {
        var t = d.totales;
        var cc = cont.querySelector('[data-contador="desajustes"]');
        var nDes = 0; Object.keys(d.desajustes).forEach(function (k) { nDes += d.desajustes[k]; });
        cc.textContent = nDes || '';
        var filasCentro = d.por_centro.map(function (c) {
          return '<tr><th scope="row"><a href="#/ocupacion?centro_id=' + c.centro_id + '">' + ui.esc(c.codigo) + '</a><div class="small text-body-secondary fw-normal">' + ui.esc(c.nombre) + '</div></th>' +
            '<td class="text-end">' + c.despachos + '</td><td class="text-end">' + c.puestos + '</td>' +
            CLASES.map(function (k) { return '<td class="text-end">' + c[k.clave] + '</td>'; }).join('') +
            '<td class="col-reparto">' + barraClases(c) + '</td>' +
            '<td class="text-end">' + (c.docentes_pod === undefined ? '—' : c.docentes_pod) + '</td>' +
            '<td class="text-end">' + (c.docentes_sin_despacho === undefined ? '—' : c.docentes_sin_despacho) + '</td>' +
            '<td class="text-end">' + balance(c.balance) + '</td></tr>';
        }).join('');
        var cabClases = CLASES.map(function (k) { return '<th scope="col" class="text-end" title="' + ui.esc(k.etiqueta) + '"><i class="bi ' + k.icono + ' me-1" aria-hidden="true"></i>' + ui.esc(k.corta) + '</th>'; }).join('');
        var filasEdif = d.por_edificio.map(function (e) {
          return '<tr><th scope="row"><a href="#/ocupacion?centro_id=' + e.centro_id + '&edificio_id=' + e.edificio_id + '">' + ui.esc(e.codigo) + '</a> <span class="small text-body-secondary fw-normal">' + ui.esc(e.centro_codigo) + ' · ' + ui.esc(e.nombre) + '</span></th>' +
            '<td class="text-end">' + e.despachos + '</td><td class="text-end">' + e.puestos + '</td>' +
            CLASES.map(function (k) { return '<td class="text-end">' + e[k.clave] + '</td>'; }).join('') +
            '<td class="col-reparto">' + barraClases(e) + '</td><td class="text-end">' + e.con_desajuste + '</td></tr>';
        }).join('');
        var desaj = Object.keys(DESAJUSTES).map(function (k) {
          return '<li><button type="button" class="btn btn-link btn-sm p-0" data-desajuste="' + k + '">' + insigniaDesajuste(k) + '</button> <span class="fw-semibold">' + d.desajustes[k] + '</span></li>';
        }).join('');

        zonaRes.innerHTML =
          '<p class="small text-body-secondary mb-2">Curso ' + ui.esc(d.curso_academico) + ' · ' + t.despachos + ' despachos con ' + t.puestos + ' puestos en la selección.</p>' +
          '<div class="row g-3 mb-3">' +
          kpi(t.puestos, 'Puestos') + kpi(t.docente_pod, 'Docente con POD', 'docente_pod', 'docente_pod') + kpi(t.investigador, 'Investigador/a', 'investigador', 'investigador') +
          kpi(t.sin_pod, 'Sin POD', 'sin_pod', 'sin_pod') + kpi(t.reservado, 'Reservados', 'reservado', 'reservado') + kpi(t.libre, 'Libres', 'libre', 'libre') +
          '</div>' +
          '<div class="row g-3 mb-3"><div class="col-12"><div class="card shadow-sm h-100"><div class="card-header bg-body d-flex flex-wrap justify-content-between gap-2 align-items-center">' +
          '<h2 class="h6 mb-0">Por centro</h2>' + leyenda() + '</div><div class="card-body">' +
          (filasCentro ? '<div class="table-responsive"><table class="table table-sm align-middle mb-0 tabla-ocupacion"><caption class="visually-hidden">Ocupación por centro</caption><thead class="table-light"><tr><th scope="col">Centro</th><th scope="col" class="text-end">Desp.</th><th scope="col" class="text-end">Puestos</th>' + cabClases +
            '<th scope="col">Reparto</th><th scope="col" class="text-end" title="Docentes con POD adscritos al centro por mayoría docente">Doc. POD</th><th scope="col" class="text-end" title="Docentes con POD sin despacho">Sin desp.</th><th scope="col" class="text-end" title="Puestos del centro menos docentes con POD adscritos">Balance</th></tr></thead>' +
            '<tbody>' + filasCentro + '</tbody><tfoot><tr><th scope="row">Total</th><td class="text-end">' + t.despachos + '</td><td class="text-end">' + t.puestos + '</td>' +
            CLASES.map(function (k) { return '<td class="text-end">' + t[k.clave] + '</td>'; }).join('') + '<td>' + barraClases(t) + '</td><td class="text-end">' + t.docentes_pod + '</td><td class="text-end">' + t.docentes_sin_despacho + '</td><td></td></tr></tfoot></table></div>' +
            (t.docentes_sin_centro ? '<p class="small text-body-secondary mt-2 mb-0">' + t.docentes_sin_centro + ' docente(s) con POD solo en titulaciones sin centro: no se cuentan en ningún centro.</p>' : '')
            : ui.vacio('bi-funnel', 'Ningún puesto con estos filtros.')) +
          '<p class="small text-body-secondary mt-2 mb-0"><i class="bi bi-info-circle me-1" aria-hidden="true"></i>Balance = puestos del centro − docentes con POD adscritos por <a href="#/mayoria">mayoría docente</a>. Negativo: faltan puestos.</p>' +
          '</div></div></div>' +
          '<div class="col-12"><div class="card shadow-sm h-100"><div class="card-header bg-body"><h2 class="h6 mb-0">Desajustes</h2></div><div class="card-body">' +
          '<ul class="list-unstyled lista-desajustes mb-2">' + desaj + '</ul>' +
          '<p class="small text-body-secondary mb-0">' + t.con_desajuste + ' puesto(s) con algún desajuste y ' + t.docentes_sin_despacho + ' docente(s) con POD sin despacho.</p></div></div></div></div>' +
          (filasEdif ? '<details class="card shadow-sm mb-3"><summary class="card-header bg-body"><h2 class="h6 mb-0 d-inline">Por edificio (' + d.por_edificio.length + ')</h2></summary><div class="card-body"><div class="table-responsive">' +
            '<table class="table table-sm align-middle mb-0 tabla-ocupacion"><thead class="table-light"><tr><th scope="col">Edificio</th><th scope="col" class="text-end">Desp.</th><th scope="col" class="text-end">Puestos</th>' + cabClases +
            '<th scope="col">Reparto</th><th scope="col" class="text-end">Con desajuste</th></tr></thead><tbody>' + filasEdif + '</tbody></table></div></div></details>' : '');

        zonaRes.querySelectorAll('[data-filtro]').forEach(function (b) {
          b.addEventListener('click', function () {
            var c = b.getAttribute('data-filtro');
            estado.filtros.clase = estado.filtros.clase === c ? '' : c;
            form.elements.clase.value = estado.filtros.clase;
            estado.pestana = 'puestos'; estado.pagina = 1; marcarPestana(); cargarTodo();
          });
          b.setAttribute('aria-pressed', String(estado.filtros.clase === b.getAttribute('data-filtro')));
        });
        zonaRes.querySelectorAll('[data-desajuste]').forEach(function (b) {
          b.addEventListener('click', function () { estado.pestana = 'desajustes'; estado.tipo = b.getAttribute('data-desajuste'); estado.pagina = 1; marcarPestana(); cargarDetalle(); });
        });
      }

      // ---------------------------------------------------------------- detalle
      function cargarDetalle() {
        zonaDet.innerHTML = ui.cargando();
        zonaPag.innerHTML = '';
        var accion = { despachos: 'DESPACHOS', puestos: 'PUESTOS', desajustes: 'DESAJUSTES' }[estado.pestana];
        var p = Object.assign(filtrosActivos(), { pagina: estado.pagina, tam_pagina: (window.PODSPACE_CONFIG || {}).TAM_PAGINA || 10 });
        if (estado.pestana === 'desajustes' && estado.tipo) { p.tipo = estado.tipo; }
        return PS.api.llamar('ocupacion', accion, p).then(function (r) {
          cont.querySelector('[data-contador="' + estado.pestana + '"]').textContent = estado.pestana === 'desajustes' && estado.tipo ? '' : r.paginacion.total;
          if (estado.pestana === 'despachos') { pintarDespachos(r.datos); } else if (estado.pestana === 'puestos') { pintarPuestos(r.datos); } else { pintarDesajustes(r.datos); }
          zonaPag.appendChild(ui.paginador(r.paginacion, function (n) { estado.pagina = n; cargarDetalle(); }));
        }, function (e) { zonaDet.innerHTML = ui.error(e, cargarDetalle); });
      }
      function tabla(cab, filas, vacio) {
        if (!filas) { zonaDet.innerHTML = ui.vacio('bi-funnel', vacio); return; }
        zonaDet.innerHTML = '<div class="table-responsive"><table class="table table-hover align-middle mb-0"><thead class="table-light"><tr>' +
          cab.map(function (c) { return '<th scope="col"' + (c.charAt(0) === '>' ? ' class="text-end">' + c.slice(1) : '>' + c) + '</th>'; }).join('') + '</tr></thead><tbody>' + filas + '</tbody></table></div>';
      }
      function ubicacion(x, codigo, id) {
        return '<a class="fw-semibold" href="#/despachos/' + id + '">' + ui.esc(codigo) + '</a><div class="small text-body-secondary">' + ui.esc(x.centro_codigo) + ' · ' + ui.esc(x.edificio_codigo) + ' · planta ' + x.planta_numero + '</div>';
      }
      var ESTADO_DESPACHO = { libre: 'Libre', parcial: 'Parcial', completo: 'Completo' };
      function pintarDespachos(l) {
        tabla(['Despacho', 'Estado', '>Puestos', 'Reparto', 'Ocupantes', '>Desajustes'], l.map(function (d) {
          return '<tr><td>' + ubicacion(d, d.codigo, d.id) + '</td><td><span class="estado-despacho estado-' + d.estado + '">' + ESTADO_DESPACHO[d.estado] + '</span></td>' +
            '<td class="text-end">' + d.puestos + (d.puestos !== d.capacidad ? '<span class="small text-body-secondary"> / ' + d.capacidad + '</span>' : '') + '</td>' +
            '<td class="col-reparto">' + barraClases(d) + '</td>' +
            '<td>' + (d.ocupantes.map(function (o) {
              return '<div class="small"><i class="bi ' + clase(o.clase).icono + ' me-1" aria-hidden="true"></i><span class="visually-hidden">' + ui.esc(clase(o.clase).etiqueta) + ': </span>' + ui.esc(o.nombre) +
                (o.desajustes.length ? ' <i class="bi bi-exclamation-triangle-fill text-warning" aria-hidden="true" title="' + ui.esc(o.desajustes.map(function (k) { return DESAJUSTES[k].etiqueta; }).join(', ')) + '"></i><span class="visually-hidden"> (con desajuste)</span>' : '') + '</div>';
            }).join('') || '<span class="text-body-tertiary">—</span>') + '</td>' +
            '<td class="text-end">' + (d.desajustes || '<span class="text-body-tertiary">0</span>') + '</td></tr>';
        }).join(''), 'Ningún despacho con estos filtros.');
      }
      function pintarPuestos(l) {
        tabla(['Despacho', '>Puesto', 'Ocupante', 'Clase', 'Mayoría docente', '>Horas', 'Desajustes'], l.map(function (x) {
          var ocup = x.ocupante ? (x.docente_id ? '<a href="#/docentes/' + x.docente_id + '">' + ui.esc(x.ocupante) + '</a> <span class="small text-body-secondary">' + ui.esc(x.docente_identificador) + '</span>' : ui.esc(x.ocupante)) : '<span class="text-body-tertiary">—</span>';
          return '<tr><td>' + ubicacion(x, x.despacho_codigo, x.despacho_id) + '</td><td class="text-end">' + x.numero + '</td><td>' + ocup + '</td><td>' + insigniaClase(x.clase) + '</td>' +
            '<td>' + (x.titulacion_codigo ? '<span class="badge text-bg-light border">' + ui.esc(x.titulacion_codigo) + '</span> <span class="small">' + ui.esc(x.centro_mayoria_codigo || 'sin centro') + '</span>' : '<span class="text-body-tertiary">—</span>') + '</td>' +
            '<td class="text-end">' + (x.horas ? ui.numero(x.horas) : '<span class="text-body-tertiary">—</span>') + '</td>' +
            '<td>' + (x.desajustes.map(insigniaDesajuste).join(' ') || '<span class="text-body-tertiary">—</span>') + '</td></tr>';
        }).join(''), 'Ningún puesto con estos filtros.');
      }
      function pintarDesajustes(l) {
        var filtro = '<div class="d-flex flex-wrap gap-2 mb-3" role="group" aria-label="Tipo de desajuste">' +
          [['', 'Todos']].concat(Object.keys(DESAJUSTES).map(function (k) { return [k, DESAJUSTES[k].etiqueta]; })).map(function (o) {
            var act = (estado.tipo || '') === o[0];
            return '<button type="button" class="btn btn-sm ' + (act ? 'btn-primary' : 'btn-outline-secondary') + '" aria-pressed="' + act + '" data-tipo="' + o[0] + '">' + ui.esc(o[1]) + '</button>';
          }).join('') + '</div>';
        tabla(['Tipo', 'Detalle', 'Dónde'], l.map(function (x) {
          return '<tr><td class="text-nowrap">' + insigniaDesajuste(x.tipo) + '</td><td>' + ui.esc(x.mensaje) +
            (x.docente_id ? ' <a class="small" href="#/docentes/' + x.docente_id + '">Ver docente</a>' : '') + '</td>' +
            '<td class="text-nowrap">' + (x.despacho_id ? '<a href="#/despachos/' + x.despacho_id + '">' + ui.esc(x.despacho_codigo) + '</a> · puesto ' + x.puesto_numero : ui.esc(x.centro_codigo || '—')) + '</td></tr>';
        }).join(''), 'No hay desajustes con estos filtros.');
        zonaDet.insertAdjacentHTML('afterbegin', filtro);
        zonaDet.querySelectorAll('[data-tipo]').forEach(function (b) {
          b.addEventListener('click', function () { estado.tipo = b.getAttribute('data-tipo'); estado.pagina = 1; cargarDetalle(); });
        });
      }

      function cargarTodo() { return Promise.all([cargarResumen(), cargarDetalle()]); }

      // ---------------------------------------------------------------- acciones
      cont.querySelector('[data-accion="vincular"]').addEventListener('click', function () {
        ui.confirmar({
          titulo: 'Vincular ocupantes con el censo',
          html: '<p>Se vincularán con el censo docente los puestos cuyo ocupante coincida, sin tildes ni mayúsculas, con el nombre o el identificador de <strong>un único</strong> docente.</p>' +
            '<p class="mb-0 small text-body-secondary">No cambia ningún vínculo existente ni el texto de los ocupantes.</p>',
          aceptar: 'Vincular'
        }).then(function (si) {
          if (!si) { return; }
          PS.api.llamar('ocupacion', 'VINCULAR').then(function (r) {
            var v = r.datos;
            ui.toast('Vinculados ' + v.vinculados + ' de ' + v.revisados + ' ocupantes pendientes' + (v.ambiguos.length ? ' (' + v.ambiguos.length + ' ambiguos)' : '') + '.');
            cargarTodo();
          }, function (e) { ui.toast(e.mensaje, 'danger'); });
        });
      });
      cont.querySelector('[data-accion="exportar"]').addEventListener('click', function () {
        var acum = [];
        function pagina(n) {
          return PS.api.llamar('ocupacion', 'PUESTOS', Object.assign(filtrosActivos(), { pagina: n, tam_pagina: 100 })).then(function (r) {
            acum = acum.concat(r.datos);
            return r.paginacion.pagina < r.paginacion.paginas ? pagina(n + 1) : acum;
          });
        }
        pagina(1).then(function (l) {
          var csv = [['centro', 'edificio', 'planta', 'despacho', 'puesto', 'estado', 'clase', 'ocupante', 'tipo_ocupante', 'identificador', 'categoria', 'horas', 'titulacion_mayoritaria', 'centro_mayoria', 'desajustes']]
            .concat(l.map(function (x) {
              return [x.centro_codigo, x.edificio_codigo, x.planta_numero, x.despacho_codigo, x.numero, x.estado, clase(x.clase).etiqueta, x.ocupante, x.tipo_ocupante,
                x.docente_identificador, x.categoria_codigo, x.horas ? String(x.horas).replace('.', ',') : '', x.titulacion_codigo, x.centro_mayoria_codigo, x.desajustes.join(' ')];
            })).map(function (f) {
              return f.map(function (v) { v = v === null || v === undefined ? '' : String(v); return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(';');
            }).join('\r\n');
          ui.descargar('ocupacion_despachos.csv', '﻿' + csv);
          ui.toast('Exportados ' + l.length + ' puestos.');
        }, function (e) { ui.toast(e.mensaje, 'danger'); });
      });

      marcarPestana();
      return listos.then(cargarTodo);
    }
  };
})(window.PS = window.PS || {});
