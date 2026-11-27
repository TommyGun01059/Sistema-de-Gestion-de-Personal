/* PODSpace · Ocupación física de un despacho (puestos) */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  var ICONO = { libre: 'bi-circle', ocupado: 'bi-person-fill', reservado: 'bi-bookmark-fill' };

  PS.vistas = PS.vistas || {};
  PS.vistas.despacho = {
    titulo: 'Despacho',
    render: function (cont, ruta) {
      var id = parseInt(ruta.params.id, 10);
      var cat = null;
      cont.innerHTML = ui.cargando();

      function cargar() {
        return Promise.all([PS.api.llamar('despacho', 'OCUPACION', { id: id }), PS.api.catalogos()])
          .then(function (r) { cat = r[1]; pintar(r[0].datos); }, function (e) { cont.innerHTML = ui.error(e, cargar); });
      }

      function pintar(o) {
        var d = o.despacho;
        var s = o.resumen;
        document.title = d.codigo + ' · Despachos · PODSpace';
        var tarjetas = o.puestos.map(function (p) {
          var tipo = p.tipo_ocupante ? ui.etiquetaDe(cat.tipos_ocupante, p.tipo_ocupante) : '';
          var detalle = p.estado === 'ocupado' ? ui.esc(p.ocupante) + '<span class="d-block small text-body-secondary">' + ui.esc(tipo) +
              (p.docente_identificador ? ' · ' + ui.esc(p.docente_identificador) : '') + '</span>'
            : (p.estado === 'reservado' ? (p.ocupante ? ui.esc(p.ocupante) : 'Reservado') : 'Disponible');
          // E3: clase de ocupación y desajustes
          if (p.estado === 'ocupado' && p.clase) {
            detalle += '<span class="d-block mt-1">' + PS.ocupacionUI.insigniaClase(p.clase) +
              (p.titulacion_codigo ? ' <span class="small text-body-secondary">' + ui.esc(p.titulacion_codigo) + ' · ' + ui.esc(p.centro_mayoria_codigo || 'sin centro') + '</span>' : '') + '</span>';
          }
          if ((p.desajustes || []).length) { detalle += '<span class="d-block mt-1">' + p.desajustes.map(PS.ocupacionUI.insigniaDesajuste).join(' ') + '</span>'; }
          return '<div class="col-6 col-md-4 col-xl-3"><button type="button" class="puesto puesto-' + p.estado + '" data-puesto="' + p.id + '" ' +
            'aria-label="Puesto ' + p.numero + ': ' + p.estado + (p.ocupante ? ', ' + ui.esc(p.ocupante) : '') + ((p.desajustes || []).length ? ', con desajustes' : '') + '. Editar">' +
            '<span class="puesto-cab"><span class="puesto-num">Puesto ' + p.numero + '</span>' +
            '<span class="puesto-estado"><i class="bi ' + ICONO[p.estado] + '" aria-hidden="true"></i> ' + ui.esc(ui.etiquetaDe(cat.estados_puesto, p.estado)) + '</span></span>' +
            '<span class="puesto-ocupante">' + detalle + '</span></button></div>';
        }).join('');
        var avisoPuestos = o.puestos.length < s.capacidad
          ? '<div class="alert alert-warning small" role="status">Hay ' + (s.capacidad - o.puestos.length) + ' plaza(s) de la capacidad sin puesto definido. <button type="button" class="btn btn-link btn-sm p-0 align-baseline" data-accion="anadir-puesto">Añadir puesto</button></div>' : '';

        cont.innerHTML =
          '<nav aria-label="Ruta"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="#/despachos">Despachos</a></li>' +
          '<li class="breadcrumb-item"><a href="#/despachos?centro_id=' + d.centro_id + '">' + ui.esc(d.centro_codigo) + '</a></li>' +
          '<li class="breadcrumb-item"><a href="#/edificios/' + d.edificio_id + '">' + ui.esc(d.edificio_codigo) + '</a></li>' +
          '<li class="breadcrumb-item"><a href="#/despachos?centro_id=' + d.centro_id + '&edificio_id=' + d.edificio_id + '&planta_id=' + d.planta_id + '">Planta ' + d.planta_numero + '</a></li>' +
          '<li class="breadcrumb-item active" aria-current="page">' + ui.esc(d.codigo) + '</li></ol></nav>' +
          '<div class="cabecera-vista"><div><h1 class="h3 mb-1"><i class="bi bi-door-open me-2" aria-hidden="true"></i>Despacho ' + ui.esc(d.codigo) + '</h1>' +
          '<p class="text-body-secondary mb-0">' + ui.esc(d.edificio_nombre) + ' · ' + ui.esc(d.planta_nombre) + ' · ' + ui.esc(ui.etiquetaDe(cat.tipologias, d.tipologia)) +
          (d.superficie_m2 ? ' · ' + String(d.superficie_m2).replace('.', ',') + ' m²' : '') + '</p></div>' +
          '<div class="d-flex gap-2"><button type="button" class="btn btn-outline-secondary" data-accion="editar"><i class="bi bi-pencil me-1" aria-hidden="true"></i>Editar despacho</button>' +
          '<button type="button" class="btn btn-outline-danger" data-accion="borrar"><i class="bi bi-trash me-1" aria-hidden="true"></i>Borrar</button></div></div>' +
          (d.observaciones ? '<p class="small"><i class="bi bi-chat-left-text me-1" aria-hidden="true"></i>' + ui.esc(d.observaciones) + '</p>' : '') +
          '<div class="row g-3 mb-3">' +
          kpi(s.capacidad, 'Capacidad') + kpi(s.ocupados, 'Ocupados', 'ocupado') + kpi(s.reservados, 'Reservados', 'reservado') + kpi(s.libres, 'Libres', 'libre') +
          '</div>' +
          '<div class="card shadow-sm"><div class="card-header bg-body d-flex flex-wrap justify-content-between align-items-center gap-2">' +
          '<h2 class="h6 mb-0">Ocupación física · ' + String(s.porcentaje_ocupacion).replace('.', ',') + ' %</h2>' +
          '<div class="leyenda small"><span><i class="bi bi-person-fill" aria-hidden="true"></i> Ocupado</span><span><i class="bi bi-bookmark-fill" aria-hidden="true"></i> Reservado</span><span><i class="bi bi-circle" aria-hidden="true"></i> Libre</span></div></div>' +
          '<div class="card-body">' + ui.barraOcupacion(s.ocupados, s.reservados, s.capacidad) + '<div class="mt-3">' + avisoPuestos + '</div>' +
          '<div class="row g-3">' + tarjetas + '</div>' +
          '<p class="small text-body-secondary mt-3 mb-0">Pulse un puesto para cambiar su estado u ocupante. Vea el conjunto en <a href="#/ocupacion?centro_id=' + d.centro_id + '&edificio_id=' + d.edificio_id + '">Ocupación de despachos</a>.</p>' +
          '</div></div>';

        cont.querySelectorAll('[data-puesto]').forEach(function (b) {
          b.addEventListener('click', function () {
            editarPuesto(o.puestos.filter(function (p) { return String(p.id) === b.getAttribute('data-puesto'); })[0], d);
          });
        });
        var anadir = cont.querySelector('[data-accion="anadir-puesto"]');
        if (anadir) { anadir.addEventListener('click', function () { nuevoPuesto(d, o.puestos); }); }
        cont.querySelector('[data-accion="editar"]').addEventListener('click', function () {
          PS.formularioDespacho(d).then(function (f) {
            return ui.formulario({
              titulo: 'Editar el despacho ' + d.codigo, entidad: 'despacho', opcionesValidacion: f.opcionesValidacion,
              campos: f.campos, valores: f.valores, textoGuardar: 'Guardar cambios',
              enviar: function (datos) { datos.id = d.id; return PS.api.llamar('despacho', 'EDIT', datos); }
            });
          }).then(function (r) { if (r) { ui.toast('Despacho actualizado.'); cargar(); } });
        });
        cont.querySelector('[data-accion="borrar"]').addEventListener('click', function () {
          PS.borrarConConfirmacion('despacho', d.id, 'el despacho ' + d.codigo + ' (' + d.edificio_codigo + ')').then(function (ok) {
            if (ok) { window.location.hash = '#/despachos'; }
          });
        });
      }

      function kpi(valor, etiqueta, clase) {
        return '<div class="col-6 col-md-3"><div class="kpi' + (clase ? ' kpi-' + clase : '') + '"><span class="kpi-valor">' + valor + '</span><span class="kpi-etiqueta">' + etiqueta + '</span></div></div>';
      }

      var docentesCache = null;
      function opcionesDocentes() {
        if (!docentesCache) {
          docentesCache = PS.api.todos('docente').then(function (l) {
            return l.map(function (x) { return { valor: x.id, etiqueta: x.nombre + ' (' + x.identificador + ')' }; })
              .sort(function (a, b) { return a.etiqueta.localeCompare(b.etiqueta, 'es'); });
          }, function (e) { docentesCache = null; throw e; });
        }
        return docentesCache;
      }

      function camposPuesto() {
        return [
          { nombre: 'estado', etiqueta: 'Estado', tipo: 'select', requerido: true, ancho: 'col-md-4', opciones: cat.estados_puesto },
          { nombre: 'docente_id', etiqueta: 'Docente del censo', tipo: 'select', ancho: 'col-md-8', marcador: 'No es un docente del censo',
            cargarOpciones: function () { return opcionesDocentes(); },
            ayuda: 'Si elige un docente, el nombre y el tipo se toman del censo y el puesto cuenta en el informe de ocupación.' },
          { nombre: 'ocupante', etiqueta: 'Ocupante', ancho: 'col-md-8', atributos: { maxlength: 150, autocomplete: 'off' },
            ayuda: 'Obligatorio si está ocupado y no se elige docente. En la demo los ocupantes están anonimizados.' },
          { nombre: 'tipo_ocupante', etiqueta: 'Tipo de ocupante', tipo: 'select', ancho: 'col-md-4', opciones: cat.tipos_ocupante }
        ];
      }

      function editarPuesto(p, d) {
        ui.formulario({
          titulo: 'Puesto ' + p.numero + ' del despacho ' + d.codigo,
          entidad: 'puesto',
          fijos: { despacho_id: d.id, numero: p.numero },
          opcionesValidacion: { capacidadMaxima: cat.capacidad_maxima, tiposOcupante: cat.tipos_ocupante.map(function (t) { return t.valor; }) },
          valores: p, campos: camposPuesto(), textoGuardar: 'Guardar',
          enviar: function (datos) { datos.id = p.id; return PS.api.llamar('puesto', 'EDIT', datos); }
        }).then(function (r) { if (r) { ui.toast('Puesto ' + p.numero + ' actualizado.'); cargar(); } });
      }

      function nuevoPuesto(d, puestos) {
        var usados = puestos.map(function (p) { return p.numero; });
        var numero = 1;
        while (usados.indexOf(numero) !== -1) { numero++; }
        ui.formulario({
          titulo: 'Nuevo puesto en ' + d.codigo,
          entidad: 'puesto',
          fijos: { despacho_id: d.id, numero: numero },
          opcionesValidacion: { capacidadMaxima: cat.capacidad_maxima, tiposOcupante: cat.tipos_ocupante.map(function (t) { return t.valor; }) },
          valores: { estado: 'libre' }, campos: camposPuesto(), textoGuardar: 'Crear',
          enviar: function (datos) { return PS.api.llamar('puesto', 'ADD', datos); }
        }).then(function (r) { if (r) { ui.toast('Puesto creado.'); cargar(); } });
      }

      return cargar();
    }
  };
})(window.PS = window.PS || {});
