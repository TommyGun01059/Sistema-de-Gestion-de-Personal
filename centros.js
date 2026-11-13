/* PODSpace · Listado de centros */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  PS.vistas = PS.vistas || {};
  PS.vistas.centros = PS.crud.crearVista({
    controlador: 'centro',
    entidad: 'centro',
    titulo: 'Centros',
    descripcion: 'Centros de la universidad con despachos del profesorado.',
    icono: 'bi-bank',
    textoNuevo: 'Nuevo centro',
    ordenDefecto: 'codigo',
    nombreFila: function (f) { return 'el centro ' + f.codigo; },
    enlaceFila: function (f) { return '#/edificios?centro_id=' + f.id; },
    filtros: [
      { nombre: 'q', etiqueta: 'Buscar', tipo: 'texto', marcador: 'Código, nombre o campus', ancho: 'col-md-6 col-lg-4' }
    ],
    columnas: [
      { etiqueta: 'Código', orden: 'codigo', render: function (f) { return '<span class="fw-semibold">' + ui.esc(f.codigo) + '</span>'; } },
      { etiqueta: 'Nombre', orden: 'nombre', render: function (f) { return ui.esc(f.nombre) + (f.direccion ? '<div class="small text-body-secondary">' + ui.esc(f.direccion) + '</div>' : ''); } },
      { etiqueta: 'Campus', orden: 'campus', render: function (f) { return ui.esc(f.campus); } },
      { etiqueta: 'Edificios', clase: 'text-end', render: function (f) { return f.num_edificios; } },
      { etiqueta: 'Despachos', clase: 'text-end', render: function (f) { return f.num_despachos; } }
    ],
    formulario: function (fila) {
      return Promise.resolve({
        valores: fila || {},
        campos: [
          { nombre: 'codigo', etiqueta: 'Código', requerido: true, ancho: 'col-md-4', atributos: { maxlength: 20, autocomplete: 'off' }, ayuda: 'Siglas, p. ej. ESEI. Se guarda en mayúsculas.' },
          { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, ancho: 'col-md-8', atributos: { maxlength: 150 } },
          { nombre: 'campus', etiqueta: 'Campus', requerido: true, ancho: 'col-md-4', atributos: { maxlength: 80 } },
          { nombre: 'direccion', etiqueta: 'Dirección', ancho: 'col-md-8', atributos: { maxlength: 200 } }
        ]
      });
    }
  });
})(window.PS = window.PS || {});
