/* PODSpace · Listado de despachos (capacidad, tipología y ocupación) */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  /** Campos del formulario de despacho, con la cascada centro → edificio → planta. */
  PS.formularioDespacho = function (fila, filtros) {
    filtros = filtros || {};
    return PS.api.catalogos().then(function (cat) {
      var valores = fila ? Object.assign({ centro_sel: fila.centro_id, edificio_sel: fila.edificio_id }, fila)
        : { centro_sel: filtros.centro_id || null, edificio_sel: filtros.edificio_id || null, planta_id: filtros.planta_id || null, capacidad: 1, tipologia: 'individual' };
      return {
        valores: valores,
        opcionesValidacion: {
          capacidadMaxima: cat.capacidad_maxima,
          tipologias: cat.tipologias.map(function (t) { return t.valor; })
        },
        campos: [
          { nombre: 'centro_sel', etiqueta: 'Centro', tipo: 'select', auxiliar: true, requerido: true, ancho: 'col-md-4',
            cargarOpciones: function () { return PS.opciones.centros(); } },
          { nombre: 'edificio_sel', etiqueta: 'Edificio', tipo: 'select', auxiliar: true, requerido: true, ancho: 'col-md-4', dependeDe: 'centro_sel',
            marcador: 'Elija primero el centro', cargarOpciones: function (v) { return PS.opciones.edificios(v.centro_sel); } },
          { nombre: 'planta_id', etiqueta: 'Planta', tipo: 'select', requerido: true, ancho: 'col-md-4', dependeDe: 'edificio_sel',
            marcador: 'Elija primero el edificio', cargarOpciones: function (v) { return PS.opciones.plantas(v.edificio_sel); } },
          { nombre: 'codigo', etiqueta: 'Código', requerido: true, ancho: 'col-md-4', atributos: { maxlength: 20, autocomplete: 'off' }, ayuda: 'Único en la planta, p. ej. 1.05' },
          { nombre: 'capacidad', etiqueta: 'Capacidad (puestos)', tipo: 'number', requerido: true, ancho: 'col-md-4',
            atributos: { min: 1, max: cat.capacidad_maxima, step: 1 }, ayuda: 'Se crean o retiran puestos libres al cambiarla.' },
          { nombre: 'tipologia', etiqueta: 'Tipología', tipo: 'select', requerido: true, ancho: 'col-md-4', opciones: cat.tipologias },
          { nombre: 'superficie_m2', etiqueta: 'Superficie (m²)', tipo: 'number', ancho: 'col-md-4', atributos: { min: 1, max: 500, step: 0.1 } },
          { nombre: 'observaciones', etiqueta: 'Observaciones', tipo: 'textarea', ancho: 'col-md-8', atributos: { maxlength: 255 } }
        ]
      };
    });
  };

  var tipologias = [];

  PS.vistas = PS.vistas || {};
  var vista = PS.crud.crearVista({
    controlador: 'despacho',
    entidad: 'despacho',
    titulo: 'Despachos',
    descripcion: 'Despachos con su capacidad, tipología y ocupación física.',
    icono: 'bi-door-open',
    textoNuevo: 'Nuevo despacho',
    ordenDefecto: 'ubicacion',
    nombreFila: function (f) { return 'el despacho ' + f.codigo + ' (' + f.edificio_codigo + ')'; },
    enlaceFila: function (f) { return '#/despachos/' + f.id; },
    filtros: [
      { nombre: 'centro_id', etiqueta: 'Centro', tipo: 'select', ancho: 'col-sm-6 col-lg-2', cargarOpciones: function () { return PS.opciones.centros(); } },
      { nombre: 'edificio_id', etiqueta: 'Edificio', tipo: 'select', ancho: 'col-sm-6 col-lg-2', dependeDe: 'centro_id',
        cargarOpciones: function (f) { return PS.opciones.edificios(f.centro_id); } },
      { nombre: 'planta_id', etiqueta: 'Planta', tipo: 'select', ancho: 'col-sm-6 col-lg-2', dependeDe: 'edificio_id', todos: 'Todas',
        cargarOpciones: function (f) { return PS.opciones.plantas(f.edificio_id); } },
      { nombre: 'tipologia', etiqueta: 'Tipología', tipo: 'select', ancho: 'col-sm-6 col-lg-2', todos: 'Todas',
        cargarOpciones: function () { return PS.api.catalogos().then(function (c) { tipologias = c.tipologias; return c.tipologias; }); } },
      { nombre: 'ocupacion', etiqueta: 'Ocupación', tipo: 'select', ancho: 'col-sm-6 col-lg-2', todos: 'Todas',
        opciones: [{ valor: 'libre', etiqueta: 'Sin ocupar' }, { valor: 'parcial', etiqueta: 'Parcialmente ocupado' }, { valor: 'completo', etiqueta: 'Completo' }] },
      { nombre: 'codigo', etiqueta: 'Código', tipo: 'texto', ancho: 'col-sm-6 col-lg-2', marcador: 'p. ej. 1.0' }
    ],
    columnas: [
      { etiqueta: 'Ubicación', orden: 'ubicacion', render: function (f) {
        return '<span class="badge text-bg-light border">' + ui.esc(f.centro_codigo) + '</span> ' + ui.esc(f.edificio_codigo) +
          '<div class="small text-body-secondary">Planta ' + f.planta_numero + '</div>';
      } },
      { etiqueta: 'Código', orden: 'codigo', render: function (f) { return '<a class="fw-semibold" href="#/despachos/' + f.id + '">' + ui.esc(f.codigo) + '</a>'; } },
      { etiqueta: 'Tipología', orden: 'tipologia', render: function (f) { return ui.esc(ui.etiquetaDe(tipologias, f.tipologia)); } },
      { etiqueta: 'Capacidad', orden: 'capacidad', clase: 'text-end', render: function (f) { return f.capacidad; } },
      { etiqueta: 'Ocupación', orden: 'ocupacion', clase: 'col-ocupacion', render: function (f) { return ui.barraOcupacion(f.puestos_ocupados, f.puestos_reservados, f.capacidad); } }
    ],
    formulario: PS.formularioDespacho
  });
  PS.vistas.despachos = {
    titulo: vista.titulo,
    render: function (cont, ruta) {
      // Las etiquetas de tipología se cargan antes de pintar la tabla
      return PS.api.catalogos().then(function (c) { tipologias = c.tipologias; }, function () {}).then(function () { vista.render(cont, ruta); });
    }
  };
})(window.PS = window.PS || {});
