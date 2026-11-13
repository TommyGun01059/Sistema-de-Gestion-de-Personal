/* PODSpace · Detalle de un edificio y gestión de sus plantas */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  PS.vistas = PS.vistas || {};
  PS.vistas.edificio = {
    titulo: 'Edificio',
    render: function (cont, ruta) {
      var id = parseInt(ruta.params.id, 10);
      cont.innerHTML = ui.cargando();

      function cargar() {
        return Promise.all([
          PS.api.llamar('edificio', 'SHOWCURRENT', { id: id }),
          PS.api.llamar('planta', 'SEARCH_BY', { edificio_id: id, tam_pagina: 100 })
        ]).then(function (r) { pintar(r[0].datos, r[1].datos); }, function (e) { cont.innerHTML = ui.error(e, cargar); });
      }

      function pintar(ed, plantas) {
        document.title = ed.codigo + ' · Edificios · PODSpace';
        var filas = plantas.map(function (p) {
          return '<tr><td class="fw-semibold">' + p.numero + '</td><td>' + ui.esc(p.nombre) + '</td>' +
            '<td class="text-end"><a href="#/despachos?centro_id=' + ed.centro_id + '&edificio_id=' + ed.id + '&planta_id=' + p.id + '">' + p.num_despachos + ' despacho(s)</a></td>' +
            '<td class="text-end text-nowrap"><div class="btn-group" role="group">' +
            '<button type="button" class="btn btn-sm btn-outline-secondary" data-editar="' + p.id + '" aria-label="Editar planta ' + p.numero + '" title="Editar"><i class="bi bi-pencil" aria-hidden="true"></i></button>' +
            '<button type="button" class="btn btn-sm btn-outline-danger" data-borrar="' + p.id + '" aria-label="Borrar planta ' + p.numero + '" title="Borrar"><i class="bi bi-trash" aria-hidden="true"></i></button>' +
            '</div></td></tr>';
        }).join('');

        cont.innerHTML =
          '<nav aria-label="Ruta"><ol class="breadcrumb"><li class="breadcrumb-item"><a href="#/edificios">Edificios</a></li>' +
          '<li class="breadcrumb-item"><a href="#/edificios?centro_id=' + ed.centro_id + '">' + ui.esc(ed.centro_codigo) + '</a></li>' +
          '<li class="breadcrumb-item active" aria-current="page">' + ui.esc(ed.codigo) + '</li></ol></nav>' +
          '<div class="cabecera-vista"><div><h1 class="h3 mb-1"><i class="bi bi-buildings me-2" aria-hidden="true"></i>' + ui.esc(ed.nombre) + '</h1>' +
          '<p class="text-body-secondary mb-0">' + ui.esc(ed.codigo) + ' · ' + ui.esc(ed.centro_nombre) + (ed.direccion ? ' · ' + ui.esc(ed.direccion) : '') + '</p></div>' +
          '<div class="d-flex gap-2"><a class="btn btn-outline-primary" href="#/despachos?centro_id=' + ed.centro_id + '&edificio_id=' + ed.id + '"><i class="bi bi-door-open me-1" aria-hidden="true"></i>Ver despachos</a>' +
          '<button type="button" class="btn btn-primary" data-accion="nueva-planta"><i class="bi bi-plus-lg me-1" aria-hidden="true"></i>Nueva planta</button></div></div>' +
          '<div class="row g-3 mb-3">' +
          '<div class="col-6 col-md-3"><div class="kpi"><span class="kpi-valor">' + ed.num_plantas + '</span><span class="kpi-etiqueta">Plantas</span></div></div>' +
          '<div class="col-6 col-md-3"><div class="kpi"><span class="kpi-valor">' + ed.num_despachos + '</span><span class="kpi-etiqueta">Despachos</span></div></div></div>' +
          '<div class="card shadow-sm"><div class="card-header bg-body"><h2 class="h6 mb-0">Plantas</h2></div><div class="card-body">' +
          (plantas.length
            ? '<div class="table-responsive"><table class="table table-hover align-middle mb-0"><thead class="table-light"><tr><th scope="col">Número</th><th scope="col">Nombre</th><th scope="col" class="text-end">Despachos</th><th scope="col" class="text-end">Acciones</th></tr></thead><tbody>' + filas + '</tbody></table></div>'
            : ui.vacio('bi-layers', 'Este edificio todavía no tiene plantas. Use «Nueva planta».')) +
          '</div></div>';

        cont.querySelector('[data-accion="nueva-planta"]').addEventListener('click', function () { formulario(null, ed); });
        cont.querySelectorAll('[data-editar]').forEach(function (b) {
          b.addEventListener('click', function () {
            formulario(plantas.filter(function (p) { return String(p.id) === b.getAttribute('data-editar'); })[0], ed);
          });
        });
        cont.querySelectorAll('[data-borrar]').forEach(function (b) {
          b.addEventListener('click', function () {
            var p = plantas.filter(function (x) { return String(x.id) === b.getAttribute('data-borrar'); })[0];
            PS.borrarConConfirmacion('planta', p.id, 'la planta ' + p.numero + ' de ' + ed.codigo).then(function (ok) { if (ok) { cargar(); } });
          });
        });
      }

      function formulario(planta, ed) {
        ui.formulario({
          titulo: planta ? 'Editar planta ' + planta.numero : 'Nueva planta en ' + ed.codigo,
          entidad: 'planta',
          fijos: { edificio_id: ed.id },
          valores: planta || {},
          textoGuardar: planta ? 'Guardar cambios' : 'Crear',
          campos: [
            { nombre: 'numero', etiqueta: 'Número', tipo: 'number', requerido: true, ancho: 'col-md-4', atributos: { min: -5, max: 30, step: 1 }, ayuda: '0 = planta baja; negativos = sótanos.' },
            { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, ancho: 'col-md-8', atributos: { maxlength: 60 }, ayuda: 'P. ej. «Primera planta».' }
          ],
          enviar: function (datos) {
            if (planta) { datos.id = planta.id; }
            return PS.api.llamar('planta', planta ? 'EDIT' : 'ADD', datos);
          }
        }).then(function (r) {
          if (r) { ui.toast(planta ? 'Planta actualizada.' : 'Planta creada.'); cargar(); }
        });
      }

      return cargar();
    }
  };
})(window.PS = window.PS || {});
