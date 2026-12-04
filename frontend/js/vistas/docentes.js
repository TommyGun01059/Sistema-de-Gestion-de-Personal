/* PODSpace · Censo del personal docente (RF-03): visor tabular con filtros */
(function (PS) {
  'use strict';
  var ui = PS.ui;

  /** Formulario de alta/edición de un docente. */
  PS.formularioDocente = function (fila) {
    return Promise.resolve({
      valores: fila || {},
      campos: [
        { nombre: 'identificador', etiqueta: 'Identificador', requerido: true, ancho: 'col-md-4', atributos: { maxlength: 30, autocomplete: 'off' },
          ayuda: 'El que trae el POD (NIF o código interno).' },
        { nombre: 'nombre', etiqueta: 'Nombre', requerido: true, ancho: 'col-md-8', atributos: { maxlength: 150 } },
        { nombre: 'email', etiqueta: 'Correo', tipo: 'email', ancho: 'col-md-12', atributos: { maxlength: 150, autocomplete: 'off' } },
        { nombre: 'categoria_id', etiqueta: 'Categoría', tipo: 'select', requerido: true, ancho: 'col-md-6', cargarOpciones: function () { return PS.opciones.categorias(); } },
        { nombre: 'departamento_id', etiqueta: 'Departamento', tipo: 'select', requerido: true, ancho: 'col-md-6', cargarOpciones: function () { return PS.opciones.departamentos(); } },
        { nombre: 'tutorias', etiqueta: 'Tutorías', tipo: 'select', ancho: 'col-md-6', marcador: 'Sí (por defecto)',
          opciones: [{ valor: 1, etiqueta: 'Sí, tiene tutorías' }, { valor: 0, etiqueta: 'No tiene tutorías' }],
          ayuda: 'Los invitados sin tutorías no reciben despacho en la asignación.' }
      ]
    });
  };

  PS.etiquetaHoras = function (h) {
    return h > 0 ? '<span class="fw-semibold">' + ui.numero(h) + '</span>' : '<span class="badge text-bg-light border text-body-secondary">Sin POD</span>';
  };

  var curso = '';

  PS.vistas = PS.vistas || {};
  var vista = PS.crud.crearVista({
    controlador: 'docente', entidad: 'docente', titulo: 'Censo docente', icono: 'bi-people', textoNuevo: 'Nuevo docente',
    descripcion: 'Profesorado con su categoría, departamento, titulaciones y horas lectivas del POD.', ordenDefecto: 'nombre',
    nombreFila: function (f) { return f.nombre + ' (' + f.identificador + ')'; },
    enlaceFila: function (f) { return '#/docentes/' + f.id + (curso ? '?curso_academico=' + encodeURIComponent(curso) : ''); },
    filtros: [
      { nombre: 'curso_academico', etiqueta: 'Curso', tipo: 'select', ancho: 'col-6 col-md-4 col-lg-2', todos: 'Último con POD', cargarOpciones: function () { return PS.opciones.cursos(); } },
      { nombre: 'departamento_id', etiqueta: 'Departamento', tipo: 'select', ancho: 'col-6 col-md-4 col-lg-3', cargarOpciones: function () { return PS.opciones.departamentos(); } },
      { nombre: 'categoria_id', etiqueta: 'Categoría', tipo: 'select', ancho: 'col-6 col-md-4 col-lg-2', todos: 'Todas', cargarOpciones: function () { return PS.opciones.categorias(); } },
      { nombre: 'titulacion_id', etiqueta: 'Titulación', tipo: 'select', ancho: 'col-6 col-md-4 col-lg-2', todos: 'Todas', cargarOpciones: function () { return PS.opciones.titulaciones(); } },
      { nombre: 'con_pod', etiqueta: 'POD', tipo: 'select', ancho: 'col-6 col-md-4 col-lg-2', opciones: [{ valor: 'si', etiqueta: 'Con POD' }, { valor: 'no', etiqueta: 'Sin POD' }] },
      { nombre: 'tutorias', etiqueta: 'Tutorías', tipo: 'select', ancho: 'col-6 col-md-4 col-lg-2', opciones: [{ valor: 'si', etiqueta: 'Con tutorías' }, { valor: 'no', etiqueta: 'Sin tutorías' }] },
      { nombre: 'q', etiqueta: 'Buscar', tipo: 'texto', marcador: 'Nombre, identificador o correo', ancho: 'col-md-8 col-lg-4' }
    ],
    columnas: [
      { etiqueta: 'Docente', orden: 'nombre', render: function (f) {
        curso = f.curso_academico;
        return '<a class="fw-semibold" href="#/docentes/' + f.id + '?curso_academico=' + encodeURIComponent(f.curso_academico) + '">' + ui.esc(f.nombre) + '</a>' +
          '<div class="small text-body-secondary">' + ui.esc(f.identificador) + '</div>';
      } },
      { etiqueta: 'Categoría', orden: 'categoria', render: function (f) {
        return '<span class="badge text-bg-light border" title="' + ui.esc(f.categoria_nombre) + '">' + ui.esc(f.categoria_codigo) + '</span>' +
          (f.tutorias === 0 ? '<div class="small text-danger-emphasis mt-1"><i class="bi bi-slash-circle me-1" aria-hidden="true"></i>Sin tutorías</div>' : '');
      } },
      { etiqueta: 'Departamento', orden: 'departamento', render: function (f) { return ui.esc(f.departamento_nombre); } },
      { etiqueta: 'Titulaciones', render: function (f) {
        return (f.titulaciones || []).map(function (t) { return '<span class="badge rounded-pill text-bg-light border me-1">' + ui.esc(t) + '</span>'; }).join('') || '<span class="text-body-tertiary">—</span>';
      } },
      { etiqueta: 'Horas', orden: 'horas', clase: 'text-end', render: function (f) { return PS.etiquetaHoras(f.horas); } }
    ],
    formulario: PS.formularioDocente
  });
  PS.vistas.docentes = vista;
})(window.PS = window.PS || {});
