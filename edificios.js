/* PODSpace · Listado de edificios */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  PS.vistas = PS.vistas || {};
  PS.vistas.edificios = PS.crud.crearVista({
    controlador: 'edificio',
    entidad: 'edificio',
    titulo: 'Edificios',
    descripcion: 'Edificios de cada centro. Entre en un edificio para gestionar sus plantas.',
    icono: 'bi-buildings',
    textoNuevo: 'Nuevo edificio',
    ordenDefecto: 'centro',
    nombreFila: function (f) { return 'el edificio ' + f.codigo; },
    enlaceFila: function (f) { return '#/edificios/' + f.id; },
    filtros: [
      { nombre: 'centro_id', etiqueta: 'Centro', tipo: 'select', cargarOpciones: function () { return PS.opciones.centros(); } },
      { nombre: 'q', etiqueta: 'Buscar', tipo: 'texto', marcador: 'Código o nombre' }
    ],
    columnas: [
      { etiqueta: 'Centro', orden: 'centro', render: function (f) { return '<span class="badge text-bg-light border">' + ui.esc(f.centro_codigo) + '</span>'; } },
      { etiqueta: 'Código', orden: 'codigo', render: function (f) { return '<span class="fw-semibold">' + ui.esc(f.codigo) + '</span>'; } },
      { etiqueta: 'Nombre', orden: 'nombre', render: function (f) { return ui.esc(f.nombre) + (f.direccion ? '<div class="small text-body-secondary">' + ui.esc(f.direccion) + '</div>' : ''); } },
      { etiqueta: 'Plantas', clase: 'text-end', render: function (f) { return f.num_plantas; } },
      { etiqueta: 'Despachos', clase: 'text-end', render: function (f) { return f.num_despachos; } }
    ],
    formulario: function (fila, filtros) {
      return PS.opciones.centros().then(function (centros) {
        var valores = fila ? Object.assign({}, fila) : { centro_id: filtros.centro_id || null };
        return {
          valores: valores,
          campos: [
            { nombre: 'centro_id', etiqueta: 'Centro', tipo: 'select', requerido: true, opciones: centros },
            { nombre: 'codigo', etiqueta: 'Código', requerido: true, ancho: 'col-md-4', atributos: { maxlength: 20, autocomplete: 'off' }, ayuda: 'Único dentro del centro.' },
            { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, ancho: 'col-md-8', atributos: { maxlength: 150 } },
            { nombre: 'direccion', etiqueta: 'Dirección', atributos: { maxlength: 200 } }
          ]
        };
      });
    }
  });
})(window.PS = window.PS || {});
