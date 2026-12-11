/* PODSpace · Catálogos del censo docente (E2): departamentos, categorías, titulaciones y asignaturas */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  // Opciones de desplegables del censo
  PS.opciones.departamentos = function () {
    return PS.api.todos('departamento').then(function (l) { return l.map(function (x) { return { valor: x.id, etiqueta: x.nombre + ' (' + x.codigo + ')' }; }); });
  };
  PS.opciones.categorias = function () {
    return PS.api.todos('categoria').then(function (l) { return l.map(function (x) { return { valor: x.id, etiqueta: PS.ui.unir(x.codigo, x.nombre) }; }); });
  };
  PS.opciones.titulaciones = function (centroId) {
    return PS.api.todos('titulacion', centroId ? { centro_id: centroId } : null).then(function (l) {
      return l.map(function (x) { return { valor: x.id, etiqueta: PS.ui.unir(x.codigo, x.nombre) }; });
    });
  };
  PS.opciones.asignaturas = function (titulacionId) {
    return PS.api.todos('asignatura', titulacionId ? { titulacion_id: titulacionId } : null).then(function (l) {
      return l.map(function (x) { return { valor: x.id, etiqueta: PS.ui.unir(x.codigo, x.nombre) + (titulacionId ? '' : ' (' + x.titulacion_codigo + ')') }; });
    });
  };
  PS.opciones.cursos = function () {
    return PS.api.llamar('censo', 'CURSOS').then(function (r) { return r.datos.cursos.map(function (c) { return { valor: c, etiqueta: c }; }); });
  };

  function catalogoSimple(op) {
    return PS.crud.crearVista({
      controlador: op.controlador, entidad: op.controlador, titulo: op.titulo, descripcion: op.descripcion, icono: op.icono,
      textoNuevo: op.textoNuevo, ordenDefecto: 'nombre',
      nombreFila: function (f) { return op.articulo + ' ' + f.codigo; },
      enlaceFila: function (f) { return '#/docentes?' + op.filtroDocentes + '=' + f.id; },
      filtros: [{ nombre: 'q', etiqueta: 'Buscar', tipo: 'texto', marcador: 'Código o nombre', ancho: 'col-md-6 col-lg-4' }],
      columnas: [
        { etiqueta: 'Código', orden: 'codigo', render: function (f) { return '<span class="fw-semibold">' + ui.esc(f.codigo) + '</span>'; } },
        { etiqueta: 'Nombre', orden: 'nombre', render: function (f) { return ui.esc(f.nombre); } },
        { etiqueta: 'Docentes', orden: 'docentes', clase: 'text-end', render: function (f) { return f.num_docentes; } }
      ],
      formulario: function (fila) {
        return Promise.resolve({
          valores: fila || {},
          campos: [
            { nombre: 'codigo', etiqueta: 'Código', requerido: true, ancho: 'col-md-4', atributos: { maxlength: 20, autocomplete: 'off' }, ayuda: 'Se guarda en mayúsculas.' },
            { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, ancho: 'col-md-8', atributos: { maxlength: op.maxNombre } }
          ]
        });
      }
    });
  }

  PS.vistas = PS.vistas || {};
  PS.vistas.departamentos = catalogoSimple({
    controlador: 'departamento', titulo: 'Departamentos', descripcion: 'Departamentos del profesorado. Se crean al cargar el POD o a mano.',
    icono: 'bi-diagram-3', textoNuevo: 'Nuevo departamento', articulo: 'el departamento', filtroDocentes: 'departamento_id', maxNombre: 150
  });
  PS.vistas.categorias = catalogoSimple({
    controlador: 'categoria', titulo: 'Categorías', descripcion: 'Categorías o figuras del profesorado (Catedrático/a, Titular…).',
    icono: 'bi-award', textoNuevo: 'Nueva categoría', articulo: 'la categoría', filtroDocentes: 'categoria_id', maxNombre: 120
  });

  PS.vistas.titulaciones = PS.crud.crearVista({
    controlador: 'titulacion', entidad: 'titulacion', titulo: 'Titulaciones', icono: 'bi-mortarboard', textoNuevo: 'Nueva titulación',
    descripcion: 'Grados y másteres, con el centro del inventario que los imparte.', ordenDefecto: 'codigo',
    nombreFila: function (f) { return 'la titulación ' + f.codigo; },
    enlaceFila: function (f) { return '#/asignaturas?titulacion_id=' + f.id; },
    filtros: [
      { nombre: 'centro_id', etiqueta: 'Centro', tipo: 'select', ancho: 'col-sm-6 col-lg-3', cargarOpciones: function () { return PS.opciones.centros(); } },
      { nombre: 'q', etiqueta: 'Buscar', tipo: 'texto', marcador: 'Código o nombre', ancho: 'col-sm-6 col-lg-4' }
    ],
    columnas: [
      { etiqueta: 'Código', orden: 'codigo', render: function (f) { return '<span class="fw-semibold">' + ui.esc(f.codigo) + '</span>'; } },
      { etiqueta: 'Nombre', orden: 'nombre', render: function (f) { return ui.esc(f.nombre); } },
      { etiqueta: 'Centro', orden: 'centro', render: function (f) {
        return f.centro_codigo ? '<span class="badge text-bg-light border">' + ui.esc(f.centro_codigo) + '</span>'
          : '<span class="text-body-secondary small"><i class="bi bi-exclamation-circle me-1" aria-hidden="true"></i>Sin centro</span>';
      } },
      { etiqueta: 'Asignaturas', clase: 'text-end', render: function (f) { return f.num_asignaturas; } }
    ],
    formulario: function (fila) {
      return Promise.resolve({
        valores: fila || {},
        campos: [
          { nombre: 'codigo', etiqueta: 'Código', requerido: true, ancho: 'col-md-4', atributos: { maxlength: 20, autocomplete: 'off' } },
          { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, ancho: 'col-md-8', atributos: { maxlength: 200 } },
          { nombre: 'centro_id', etiqueta: 'Centro que la imparte', tipo: 'select', ancho: 'col-md-8', marcador: 'Sin centro',
            cargarOpciones: function () { return PS.opciones.centros(); } }
        ]
      });
    }
  });

  PS.vistas.asignaturas = PS.crud.crearVista({
    controlador: 'asignatura', entidad: 'asignatura', titulo: 'Asignaturas', icono: 'bi-journal-text', textoNuevo: 'Nueva asignatura',
    descripcion: 'Asignaturas de cada titulación que aparecen en el POD.', ordenDefecto: 'codigo',
    nombreFila: function (f) { return 'la asignatura ' + f.codigo; },
    filtros: [
      { nombre: 'centro_id', etiqueta: 'Centro', tipo: 'select', ancho: 'col-sm-6 col-lg-3', cargarOpciones: function () { return PS.opciones.centros(); } },
      { nombre: 'titulacion_id', etiqueta: 'Titulación', tipo: 'select', ancho: 'col-sm-6 col-lg-3', todos: 'Todas',
        cargarOpciones: function (f) { return PS.opciones.titulaciones(f.centro_id); } },
      { nombre: 'q', etiqueta: 'Buscar', tipo: 'texto', marcador: 'Código o nombre', ancho: 'col-sm-6 col-lg-3' }
    ],
    columnas: [
      { etiqueta: 'Código', orden: 'codigo', render: function (f) { return '<span class="fw-semibold">' + ui.esc(f.codigo) + '</span>'; } },
      { etiqueta: 'Nombre', orden: 'nombre', render: function (f) { return ui.esc(f.nombre); } },
      { etiqueta: 'Titulación', orden: 'titulacion', render: function (f) {
        return '<span class="badge text-bg-light border">' + ui.esc(f.titulacion_codigo) + '</span>' + (f.centro_codigo ? ' <span class="small text-body-secondary">' + ui.esc(f.centro_codigo) + '</span>' : '');
      } },
      { etiqueta: 'Docentes', clase: 'text-end', render: function (f) { return f.num_docentes; } }
    ],
    formulario: function (fila, filtros) {
      return Promise.resolve({
        valores: fila || { titulacion_id: (filtros || {}).titulacion_id || null },
        campos: [
          { nombre: 'codigo', etiqueta: 'Código', requerido: true, ancho: 'col-md-4', atributos: { maxlength: 30, autocomplete: 'off' } },
          { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, ancho: 'col-md-8', atributos: { maxlength: 200 } },
          { nombre: 'titulacion_id', etiqueta: 'Titulación', tipo: 'select', requerido: true, ancho: 'col-md-8',
            cargarOpciones: function () { return PS.opciones.titulaciones(); } }
        ]
      });
    }
  });
})(window.PS = window.PS || {});
