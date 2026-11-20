/*
 * PODSpace · Servidor simulado para el MODO DEMO
 *
 * Imita la API REST (mismos controladores, acciones, códigos de error,
 * paginación y reglas de negocio) sobre los datos de demostración, para
 * enseñar el frontend sin backend. Los cambios se guardan en el navegador
 * (localStorage) y se pueden reiniciar desde el menú de usuario.
 *
 * Se activa con MODO_DEMO: true en config.js.
 */
(function (raiz, fabrica) {
  var esNode = typeof module !== 'undefined' && module.exports;
  var dep = esNode
    ? { validacion: require('../validacion.js'), paginacion: require('../paginacion.js'), datos: require('./datos_demo.js'),
        pod: require('../pod.js'), podDemo: require('./pod_demo.js') }
    : { validacion: raiz.PS.validacion, paginacion: raiz.PS.paginacion, datos: raiz.PS.DATOS_DEMO, pod: raiz.PS.pod, podDemo: raiz.PS.POD_DEMO };
  var modulo = fabrica(dep, raiz);
  if (esNode) { module.exports = modulo; }
  raiz.PS = raiz.PS || {};
  raiz.PS.servidorMock = modulo;
})(typeof window !== 'undefined' ? window : globalThis, function (dep, raiz) {
  'use strict';

  var CLAVE_ALMACEN = 'podspace-demo-v2';   // v2: E2 (censo docente)
  var USUARIO_DEMO = { id: 1, login: 'demo', nombre: 'Responsable de espacios (demo)', rol: 'responsable_espacios' };
  var CLAVE_DEMO = 'demo1234';
  var CATALOGOS = {
    tipologias: [
      { valor: 'individual', etiqueta: 'Individual' }, { valor: 'compartido', etiqueta: 'Compartido' },
      { valor: 'investigacion', etiqueta: 'Investigación' }, { valor: 'visitantes', etiqueta: 'Visitantes' }
    ],
    tipos_ocupante: [
      { valor: 'docente', etiqueta: 'Docente' }, { valor: 'investigador', etiqueta: 'Investigador' },
      { valor: 'pas', etiqueta: 'PAS' }, { valor: 'otro', etiqueta: 'Otro' }
    ],
    estados_puesto: [
      { valor: 'libre', etiqueta: 'Libre' }, { valor: 'ocupado', etiqueta: 'Ocupado' }, { valor: 'reservado', etiqueta: 'Reservado' }
    ],
    capacidad_maxima: 12,
    tam_pagina: 10,
    tam_pagina_maximo: 100
  };
  // Parámetros del censo y de la carga del POD (como config.ejemplo.php)
  var CENSO = { curso_academico: '2026/27', horas_maximas_fila: 300, horas_maximas_docente: 450 };
  var POD = { max_bytes: 5 * 1024 * 1024, max_filas: 50000, max_inconsistencias: 5000 };
  var MODOS = [{ valor: 'sustituir', etiqueta: 'Sustituir todo el POD del curso' }, { valor: 'actualizar', etiqueta: 'Actualizar solo los docentes del fichero' }];
  var CATEGORIAS_INICIALES = [
    ['CU', 'Catedrático/a de Universidad'], ['TU', 'Profesor/a Titular de Universidad'], ['CEU', 'Catedrático/a de Escuela Universitaria'],
    ['TEU', 'Profesor/a Titular de Escuela Universitaria'], ['PCD', 'Profesor/a Contratado/a Doctor/a'], ['PAD', 'Profesor/a Ayudante Doctor/a'],
    ['PAS', 'Profesor/a Asociado/a'], ['PI', 'Profesor/a Interino/a de Sustitución'], ['INV', 'Investigador/a'], ['VIS', 'Profesor/a Visitante']
  ];
  var OPCIONES_VALIDACION = {
    capacidadMaxima: CATALOGOS.capacidad_maxima,
    tipologias: CATALOGOS.tipologias.map(function (t) { return t.valor; }),
    tiposOcupante: CATALOGOS.tipos_ocupante.map(function (t) { return t.valor; }),
    horasMaximasFila: CENSO.horas_maximas_fila
  };

  var bd = null;

  // ------------------------------------------------------------ almacén
  function semilla() {
    var s = {
      centro: [], edificio: [], planta: [], despacho: [], puesto: [], tokens: [], seq: {},
      departamento: [], categoria: [], titulacion: [], asignatura: [], docente: [], docencia: [], importacion: []
    };
    function nuevo(tabla, fila) {
      s.seq[tabla] = (s.seq[tabla] || 0) + 1;
      fila.id = s.seq[tabla];
      s[tabla].push(fila);
      return fila.id;
    }
    dep.datos.centros.forEach(function (c) {
      var idC = nuevo('centro', { codigo: c.codigo, nombre: c.nombre, campus: c.campus, direccion: c.direccion || null });
      c.edificios.forEach(function (e) {
        var idE = nuevo('edificio', { centro_id: idC, codigo: e.codigo, nombre: e.nombre, direccion: e.direccion || null });
        e.plantas.forEach(function (p) {
          var idP = nuevo('planta', { edificio_id: idE, numero: p.numero, nombre: p.nombre });
          p.despachos.forEach(function (d) {
            var idD = nuevo('despacho', {
              planta_id: idP, codigo: d.codigo, capacidad: d.capacidad, tipologia: d.tipologia,
              superficie_m2: d.superficie_m2 === undefined ? null : d.superficie_m2, observaciones: d.observaciones || null
            });
            d.puestos.forEach(function (pu) {
              nuevo('puesto', { despacho_id: idD, numero: pu.numero, estado: pu.estado, ocupante: pu.ocupante || null, tipo_ocupante: pu.tipo_ocupante || null });
            });
          });
        });
      });
    });
    CATEGORIAS_INICIALES.forEach(function (c) { nuevo('categoria', { codigo: c[0], nombre: c[1] }); });
    // POD de ejemplo: se carga con el mismo importador que usa el asistente
    var anterior = bd;
    bd = s;
    try {
      aplicarPod(analizarPod(textoABytes(dep.podDemo), null, {}), {}, null, 'sustituir');
    } finally { bd = anterior; }
    return s;
  }

  function textoABytes(t) {
    if (typeof TextEncoder !== 'undefined') { return new TextEncoder().encode(t); }
    return new Uint8Array(Buffer.from(t, 'utf8'));
  }
  function base64ABytes(b64) {
    if (typeof atob === 'function') {
      var bin = atob(b64); var u = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) { u[i] = bin.charCodeAt(i); }
      return u;
    }
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }

  function almacen() {
    try { return raiz.localStorage || null; } catch (e) { return null; }
  }

  function cargar() {
    if (bd) { return bd; }
    var ls = almacen();
    if (ls) {
      try {
        var guardado = ls.getItem(CLAVE_ALMACEN);
        if (guardado) { bd = JSON.parse(guardado); return bd; }
      } catch (e) { /* almacén no disponible: se usa la semilla */ }
    }
    bd = semilla();
    return bd;
  }

  function guardar() {
    var ls = almacen();
    if (!ls) { return; }
    try { ls.setItem(CLAVE_ALMACEN, JSON.stringify(bd)); } catch (e) { /* sin persistencia */ }
  }

  function reiniciar() {
    var tokens = bd ? bd.tokens : [];
    bd = semilla();
    bd.tokens = tokens;
    guardar();
  }

  // ------------------------------------------------------------ utilidades
  function ErrorMock(estado, codigo, mensaje, errores) {
    this.estado = estado; this.codigo = codigo; this.mensaje = mensaje; this.errores = errores || null;
  }
  function err(estado, codigo, mensaje, errores) { throw new ErrorMock(estado, codigo, mensaje, errores); }
  function ok(datos, estado, codigo, extra) {
    var cuerpo = { ok: true, codigo: codigo, datos: datos };
    Object.keys(extra || {}).forEach(function (k) { cuerpo[k] = extra[k]; });
    return { estado: estado, cuerpo: cuerpo };
  }
  function porId(tabla, id) {
    for (var i = 0; i < bd[tabla].length; i++) { if (bd[tabla][i].id === id) { return bd[tabla][i]; } }
    return null;
  }
  function donde(tabla, fn) { return bd[tabla].filter(fn); }
  function copia(o) { return JSON.parse(JSON.stringify(o)); }
  function idValido(params) {
    var v = params.id;
    if (/^\d+$/.test(String(v)) && parseInt(v, 10) > 0) { return parseInt(v, 10); }
    err(422, 'VALIDACION', 'Falta un identificador válido.', { id: 'Debe indicar un identificador numérico.' });
  }
  function ucfirst(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ------------------------------------------------------------ vistas (como las consultas SQL)
  function despachosDeCentro(idC) {
    return donde('despacho', function (d) {
      var p = porId('planta', d.planta_id); var e = p && porId('edificio', p.edificio_id);
      return e && e.centro_id === idC;
    });
  }
  var VISTAS = {
    centro: function (c) {
      var f = copia(c);
      f.num_edificios = donde('edificio', function (e) { return e.centro_id === c.id; }).length;
      f.num_despachos = despachosDeCentro(c.id).length;
      return f;
    },
    edificio: function (e) {
      var c = porId('centro', e.centro_id); var f = copia(e);
      f.centro_codigo = c.codigo; f.centro_nombre = c.nombre;
      var plantas = donde('planta', function (p) { return p.edificio_id === e.id; });
      f.num_plantas = plantas.length;
      f.num_despachos = donde('despacho', function (d) { return plantas.some(function (p) { return p.id === d.planta_id; }); }).length;
      return f;
    },
    planta: function (p) {
      var e = porId('edificio', p.edificio_id); var c = porId('centro', e.centro_id); var f = copia(p);
      f.edificio_codigo = e.codigo; f.edificio_nombre = e.nombre; f.centro_id = c.id; f.centro_codigo = c.codigo;
      f.num_despachos = donde('despacho', function (d) { return d.planta_id === p.id; }).length;
      return f;
    },
    despacho: function (d) {
      var p = porId('planta', d.planta_id); var e = porId('edificio', p.edificio_id); var c = porId('centro', e.centro_id);
      var f = copia(d);
      f.planta_numero = p.numero; f.planta_nombre = p.nombre;
      f.edificio_id = e.id; f.edificio_codigo = e.codigo; f.edificio_nombre = e.nombre;
      f.centro_id = c.id; f.centro_codigo = c.codigo; f.centro_nombre = c.nombre;
      var pu = donde('puesto', function (x) { return x.despacho_id === d.id; });
      f.puestos_total = pu.length;
      f.puestos_ocupados = pu.filter(function (x) { return x.estado === 'ocupado'; }).length;
      f.puestos_reservados = pu.filter(function (x) { return x.estado === 'reservado'; }).length;
      f.puestos_libres = Math.max(0, f.puestos_total - f.puestos_ocupados - f.puestos_reservados);
      return f;
    },
    puesto: function (pu) {
      var d = porId('despacho', pu.despacho_id); var p = porId('planta', d.planta_id);
      var e = porId('edificio', p.edificio_id); var c = porId('centro', e.centro_id); var f = copia(pu);
      f.despacho_codigo = d.codigo; f.capacidad = d.capacidad; f.edificio_codigo = e.codigo; f.centro_codigo = c.codigo;
      return f;
    }
  };

  // ------------------------------------------------------------ definición de entidades
  var ENTIDADES = {
    centro: {
      entidad: 'el centro', campos: ['codigo', 'nombre', 'campus', 'direccion'],
      unicos: [{ campos: ['codigo'], campo: 'codigo', mensaje: 'Ya existe un centro con ese código.' }],
      dependientes: [{ tabla: 'edificio', campo: 'centro_id', etiqueta: 'edificio(s)' }],
      filtros: { codigo: 'like', nombre: 'like', campus: 'like', q: ['codigo', 'nombre', 'campus'] },
      ordenes: { codigo: ['codigo'], nombre: ['nombre'], campus: ['campus'] }
    },
    edificio: {
      entidad: 'el edificio', campos: ['centro_id', 'codigo', 'nombre', 'direccion'], fks: { centro_id: 'centro' },
      unicos: [{ campos: ['centro_id', 'codigo'], campo: 'codigo', mensaje: 'Ya existe un edificio con ese código en el centro.' }],
      dependientes: [{ tabla: 'planta', campo: 'edificio_id', etiqueta: 'planta(s)' }],
      filtros: { centro_id: 'igual', codigo: 'like', nombre: 'like', q: ['codigo', 'nombre', 'centro_codigo'] },
      ordenes: { centro: ['centro_codigo', 'codigo'], codigo: ['codigo'], nombre: ['nombre'] }
    },
    planta: {
      entidad: 'la planta', campos: ['edificio_id', 'numero', 'nombre'], fks: { edificio_id: 'edificio' },
      unicos: [{ campos: ['edificio_id', 'numero'], campo: 'numero', mensaje: 'Ese edificio ya tiene una planta con ese número.' }],
      dependientes: [{ tabla: 'despacho', campo: 'planta_id', etiqueta: 'despacho(s)' }],
      filtros: { edificio_id: 'igual', centro_id: 'igual', numero: 'igual', nombre: 'like' },
      ordenes: { numero: ['centro_codigo', 'edificio_codigo', 'numero'], nombre: ['nombre'] }
    },
    despacho: {
      entidad: 'el despacho', campos: ['planta_id', 'codigo', 'capacidad', 'tipologia', 'superficie_m2', 'observaciones'], fks: { planta_id: 'planta' },
      unicos: [{ campos: ['planta_id', 'codigo'], campo: 'codigo', mensaje: 'Ya existe un despacho con ese código en la planta.' }],
      dependientes: [],
      filtros: {
        centro_id: 'igual', edificio_id: 'igual', planta_id: 'igual', tipologia: 'igual', capacidad: 'igual', codigo: 'like',
        q: ['codigo', 'edificio_codigo', 'centro_codigo', 'observaciones'],
        ocupacion: {
          libre: function (f) { return f.puestos_ocupados === 0; },
          parcial: function (f) { return f.puestos_ocupados > 0 && f.puestos_ocupados < f.capacidad; },
          completo: function (f) { return f.puestos_ocupados >= f.capacidad; }
        }
      },
      ordenes: {
        ubicacion: ['centro_codigo', 'edificio_codigo', 'planta_numero', 'codigo'], codigo: ['codigo'], capacidad: ['capacidad'],
        tipologia: ['tipologia'], ocupacion: [function (f) { return f.puestos_ocupados / f.capacidad; }]
      }
    },
    puesto: {
      entidad: 'el puesto', campos: ['despacho_id', 'numero', 'estado', 'ocupante', 'tipo_ocupante'], fks: { despacho_id: 'despacho' },
      unicos: [{ campos: ['despacho_id', 'numero'], campo: 'numero', mensaje: 'Ese despacho ya tiene un puesto con ese número.' }],
      dependientes: [],
      filtros: { despacho_id: 'igual', estado: 'igual', tipo_ocupante: 'igual', q: ['ocupante', 'despacho_codigo'] },
      ordenes: { despacho: ['centro_codigo', 'edificio_codigo', 'despacho_codigo', 'numero'], estado: ['estado'] }
    }
  };

  // ------------------------------------------------------------ reglas propias (como los hooks del backend)
  var REGLAS = {
    despacho: {
      antesDeGuardar: function (datos, actual) {
        if (!actual) { return; }
        var enUso = donde('puesto', function (p) { return p.despacho_id === actual.id && p.estado !== 'libre'; }).length;
        if (datos.capacidad < enUso) {
          err(409, 'CAPACIDAD_INSUFICIENTE',
            'No se puede bajar la capacidad a ' + datos.capacidad + ': hay ' + enUso + ' puestos ocupados o reservados. Libere puestos antes.',
            { capacidad: 'Mínimo ' + enUso + ' (puestos en uso).' });
        }
      },
      despuesDeGuardar: function (id, datos) {
        var puestos = donde('puesto', function (p) { return p.despacho_id === id; }).sort(function (a, b) { return a.numero - b.numero; });
        var n = puestos.length;
        if (n < datos.capacidad) {
          var usados = puestos.map(function (p) { return p.numero; });
          var numero = 1;
          for (var i = n; i < datos.capacidad; i++) {
            while (usados.indexOf(numero) !== -1) { numero++; }
            bd.seq.puesto = (bd.seq.puesto || 0) + 1;
            bd.puesto.push({ id: bd.seq.puesto, despacho_id: id, numero: numero, estado: 'libre', ocupante: null, tipo_ocupante: null });
            usados.push(numero);
          }
        } else if (n > datos.capacidad) {
          var borrar = puestos.filter(function (p) { return p.estado === 'libre'; }).reverse().slice(0, n - datos.capacidad)
            .map(function (p) { return p.id; });
          bd.puesto = bd.puesto.filter(function (p) { return borrar.indexOf(p.id) === -1; });
        }
      },
      antesDeBorrar: function (actual) {
        var enUso = donde('puesto', function (p) { return p.despacho_id === actual.id && p.estado !== 'libre'; }).length;
        if (enUso > 0) {
          err(409, 'DESPACHO_OCUPADO', 'No se puede borrar el despacho ' + actual.codigo + ': tiene ' + enUso +
            ' puesto(s) ocupado(s) o reservado(s). Libérelos antes.');
        }
        bd.puesto = bd.puesto.filter(function (p) { return p.despacho_id !== actual.id; });
      }
    },
    puesto: {
      antesDeGuardar: function (datos, actual) {
        if (actual && actual.despacho_id === datos.despacho_id) { return; }
        var d = porId('despacho', datos.despacho_id);
        var n = donde('puesto', function (p) { return p.despacho_id === d.id; }).length;
        if (n >= d.capacidad) {
          err(409, 'CAPACIDAD_COMPLETA', 'El despacho ' + d.codigo + ' ya tiene ' + n +
            ' puestos, que es su capacidad. Aumente la capacidad del despacho para añadir puestos.');
        }
      },
      antesDeBorrar: function (actual) {
        if (actual.estado !== 'libre') { err(409, 'PUESTO_EN_USO', 'El puesto está ' + actual.estado + '. Libérelo antes de borrarlo.'); }
      }
    }
  };


  // ================================================================ E2: censo docente
  var cursoConsulta = CENSO.curso_academico;   // curso de la petición en curso (docente)

  function insertar(tabla, fila) {
    bd.seq[tabla] = (bd.seq[tabla] || 0) + 1;
    fila.id = bd.seq[tabla];
    bd[tabla].push(fila);
    return fila.id;
  }
  function redondear(x) { return Math.round(x * 100) / 100; }
  function cursos() {
    var l = [];
    bd.docencia.forEach(function (d) { if (l.indexOf(d.curso_academico) === -1) { l.push(d.curso_academico); } });
    if (l.indexOf(CENSO.curso_academico) === -1) { l.push(CENSO.curso_academico); }
    return l.sort().reverse();
  }
  function cursoPorDefecto() {
    var l = bd.docencia.map(function (d) { return d.curso_academico; }).sort();
    return l.length ? l[l.length - 1] : CENSO.curso_academico;
  }
  function cursoDe(p) {
    var c = String(p.curso_academico || '').trim();
    if (c === '') { return cursoPorDefecto(); }
    if (!dep.pod.cursoValido(c)) { err(422, 'VALIDACION', 'Curso académico no válido.', { curso_academico: 'Use el formato AAAA/AA con años consecutivos, p. ej. 2026/27.' }); }
    return c;
  }
  function horasDocente(id, curso) {
    var dcs = donde('docencia', function (d) { return d.docente_id === id && d.curso_academico === curso; });
    var tits = [];
    var asigs = [];
    var h = 0;
    dcs.forEach(function (d) {
      h += d.horas;
      var a = porId('asignatura', d.asignatura_id); var t = porId('titulacion', a.titulacion_id);
      if (tits.indexOf(t.codigo) === -1) { tits.push(t.codigo); }
      if (asigs.indexOf(a.id) === -1) { asigs.push(a.id); }
    });
    return { horas: redondear(h), titulaciones: tits.sort(), asignaturas: asigs.length, filas: dcs.length };
  }

  VISTAS.departamento = function (x) { var f = copia(x); f.num_docentes = donde('docente', function (d) { return d.departamento_id === x.id; }).length; return f; };
  VISTAS.categoria = function (x) { var f = copia(x); f.num_docentes = donde('docente', function (d) { return d.categoria_id === x.id; }).length; return f; };
  VISTAS.titulacion = function (x) {
    var f = copia(x); var c = x.centro_id ? porId('centro', x.centro_id) : null;
    f.centro_codigo = c ? c.codigo : null; f.centro_nombre = c ? c.nombre : null;
    f.num_asignaturas = donde('asignatura', function (a) { return a.titulacion_id === x.id; }).length;
    return f;
  };
  VISTAS.asignatura = function (x) {
    var f = copia(x); var t = porId('titulacion', x.titulacion_id); var c = t.centro_id ? porId('centro', t.centro_id) : null;
    f.titulacion_codigo = t.codigo; f.titulacion_nombre = t.nombre; f.centro_id = t.centro_id; f.centro_codigo = c ? c.codigo : null;
    var docs = [];
    bd.docencia.forEach(function (d) { if (d.asignatura_id === x.id && docs.indexOf(d.docente_id) === -1) { docs.push(d.docente_id); } });
    f.num_docentes = docs.length;
    return f;
  };
  VISTAS.docente = function (x) {
    var f = copia(x); var ca = porId('categoria', x.categoria_id); var dp = porId('departamento', x.departamento_id);
    f.categoria_codigo = ca.codigo; f.categoria_nombre = ca.nombre; f.departamento_codigo = dp.codigo; f.departamento_nombre = dp.nombre;
    var h = horasDocente(x.id, cursoConsulta);
    f.horas = h.horas; f.num_asignaturas = h.asignaturas; f.titulaciones = h.titulaciones; f.curso_academico = cursoConsulta;
    f._con_pod = h.filas > 0;
    return f;
  };
  VISTAS.docencia = function (x) {
    var f = copia(x); var d = porId('docente', x.docente_id); var a = porId('asignatura', x.asignatura_id); var t = porId('titulacion', a.titulacion_id);
    f.docente_identificador = d.identificador; f.docente_nombre = d.nombre; f.asignatura_codigo = a.codigo; f.asignatura_nombre = a.nombre;
    f.titulacion_id = t.id; f.titulacion_codigo = t.codigo;
    return f;
  };
  VISTAS.importacion = function (x) {
    var f = {};
    ['id', 'curso_academico', 'fichero', 'tamano', 'codificacion', 'separador', 'estado', 'filas_total', 'filas_validas', 'filas_rechazadas',
      'avisos', 'docentes', 'horas_totales', 'creada', 'finalizada', 'usuario'].forEach(function (k) { f[k] = x[k] === undefined ? null : x[k]; });
    return f;
  };

  function docenteEnTitulacion(f, v, campo) {
    return bd.docencia.some(function (d) {
      if (d.docente_id !== f.id || d.curso_academico !== cursoConsulta) { return false; }
      var t = porId('titulacion', porId('asignatura', d.asignatura_id).titulacion_id);
      return String(campo === 'centro' ? t.centro_id : t.id) === v;
    });
  }

  ENTIDADES.departamento = {
    entidad: 'el departamento', campos: ['codigo', 'nombre'],
    unicos: [{ campos: ['codigo'], campo: 'codigo', mensaje: 'Ya existe un departamento con ese código.' }],
    dependientes: [{ tabla: 'docente', campo: 'departamento_id', etiqueta: 'docente(s)' }],
    filtros: { q: ['codigo', 'nombre'] }, ordenes: { nombre: ['nombre'], codigo: ['codigo'], docentes: ['num_docentes'] }
  };
  ENTIDADES.categoria = {
    entidad: 'la categoría', campos: ['codigo', 'nombre'],
    unicos: [{ campos: ['codigo'], campo: 'codigo', mensaje: 'Ya existe una categoría con ese código.' }],
    dependientes: [{ tabla: 'docente', campo: 'categoria_id', etiqueta: 'docente(s)' }],
    filtros: { q: ['codigo', 'nombre'] }, ordenes: { nombre: ['nombre'], codigo: ['codigo'], docentes: ['num_docentes'] }
  };
  ENTIDADES.titulacion = {
    entidad: 'la titulación', campos: ['codigo', 'nombre', 'centro_id'], fks: { centro_id: 'centro' },
    unicos: [{ campos: ['codigo'], campo: 'codigo', mensaje: 'Ya existe una titulación con ese código.' }],
    dependientes: [{ tabla: 'asignatura', campo: 'titulacion_id', etiqueta: 'asignatura(s)' }],
    filtros: { centro_id: 'igual', q: ['codigo', 'nombre'] }, ordenes: { codigo: ['codigo'], nombre: ['nombre'], centro: ['centro_codigo'] }
  };
  ENTIDADES.asignatura = {
    entidad: 'la asignatura', campos: ['codigo', 'nombre', 'titulacion_id'], fks: { titulacion_id: 'titulacion' },
    unicos: [{ campos: ['codigo'], campo: 'codigo', mensaje: 'Ya existe una asignatura con ese código.' }],
    dependientes: [{ tabla: 'docencia', campo: 'asignatura_id', etiqueta: 'asignación(es) docente en el POD' }],
    filtros: { titulacion_id: 'igual', centro_id: 'igual', q: ['codigo', 'nombre'] }, ordenes: { codigo: ['codigo'], nombre: ['nombre'], titulacion: ['titulacion_codigo'] }
  };
  ENTIDADES.docente = {
    entidad: 'el docente', campos: ['identificador', 'nombre', 'email', 'categoria_id', 'departamento_id'],
    fks: { categoria_id: 'categoria', departamento_id: 'departamento' },
    unicos: [{ campos: ['identificador'], campo: 'identificador', mensaje: 'Ya existe un docente con ese identificador.' }],
    dependientes: [{ tabla: 'docencia', campo: 'docente_id', etiqueta: 'asignación(es) docente en el POD' }],
    filtros: {
      departamento_id: 'igual', categoria_id: 'igual',
      titulacion_id: function (f, v) { return docenteEnTitulacion(f, v, 'titulacion'); },
      centro_id: function (f, v) { return docenteEnTitulacion(f, v, 'centro'); },
      con_pod: { si: function (f) { return f._con_pod; }, no: function (f) { return !f._con_pod; } },
      q: ['identificador', 'nombre', 'email']
    },
    ordenes: { nombre: ['nombre'], identificador: ['identificador'], categoria: ['categoria_codigo'], departamento: ['departamento_nombre'], horas: ['horas'] }
  };
  ENTIDADES.docencia = {
    entidad: 'la asignación docente', campos: ['docente_id', 'asignatura_id', 'curso_academico', 'grupo', 'horas'],
    fks: { docente_id: 'docente', asignatura_id: 'asignatura' },
    unicos: [{ campos: ['docente_id', 'asignatura_id', 'curso_academico', 'grupo'], campo: 'asignatura_id', mensaje: 'Ese docente ya tiene esa asignatura y grupo en ese curso.' }],
    dependientes: [],
    filtros: { docente_id: 'igual', asignatura_id: 'igual', titulacion_id: 'igual', curso_academico: 'igual' },
    ordenes: { docente: ['docente_nombre'], asignatura: ['asignatura_codigo'], horas: ['horas'], curso: ['curso_academico'] }
  };
  ENTIDADES.importacion = {
    entidad: 'la carga del POD', campos: [], unicos: [], dependientes: [],
    filtros: { curso_academico: 'igual', estado: 'igual', q: ['fichero'] },
    ordenes: { reciente: [function (f) { return -f.id; }], fecha: ['creada'], curso: ['curso_academico'], fichero: ['fichero'] }
  };
  ENTIDADES.centro.dependientes.push({ tabla: 'titulacion', campo: 'centro_id', etiqueta: 'titulación(es)' });

  // ---------------------------------------------------------------- importación (como ImportadorPod.php)
  function analizarPod(bytes, curso, mapeo) {
    try {
      return dep.pod.analizar(bytes, {
        curso: curso, mapeo: mapeo || {}, maxBytes: POD.max_bytes, maxFilas: POD.max_filas, maxInconsistencias: POD.max_inconsistencias,
        horasMaximasFila: CENSO.horas_maximas_fila, horasMaximasDocente: CENSO.horas_maximas_docente
      });
    } catch (e) {
      if (e instanceof dep.pod.ErrorPod) {
        var m = new ErrorMock(e.estado, e.codigo, e.mensaje, e.errores);
        m.extra = e.extra;
        throw m;
      }
      throw e;
    }
  }

  function indice(tabla) {
    var ind = {};
    bd[tabla].slice().sort(function (a, b) { return a.id - b.id; }).forEach(function (f) {
      [f.codigo, f.nombre].forEach(function (t) { var k = dep.pod.normalizar(t); if (k !== '' && ind[k] === undefined) { ind[k] = f.id; } });
    });
    return ind;
  }
  function candidatos(tabla, valor) {
    return bd[tabla].map(function (f) {
      return { id: f.id, codigo: f.codigo, nombre: f.nombre, parecido: Math.max(dep.pod.parecido(valor, f.nombre), dep.pod.parecido(valor, f.codigo)) };
    }).filter(function (c) { return c.parecido >= 50; }).sort(function (a, b) { return b.parecido - a.parecido; }).slice(0, 5);
  }
  var CAT_POD = { categoria: 'categorias', departamento: 'departamentos', titulacion: 'titulaciones' };
  var ETQ_POD = { categoria: 'La categoría', departamento: 'El departamento', titulacion: 'La titulación' };

  function conciliarPod(a) {
    var items = [];
    Object.keys(CAT_POD).forEach(function (ent) {
      var ind = indice(ent);
      var codigos = bd[ent].map(function (f) { return String(f.codigo).toUpperCase(); });
      Object.keys(a[CAT_POD[ent]]).forEach(function (norm) {
        if (ind[norm] !== undefined) { return; }
        var info = a[CAT_POD[ent]][norm];
        var cands = candidatos(ent, info.valor);
        var codigo = dep.pod.codigoDesde(info.valor); var base = codigo;
        for (var n = 2; codigos.indexOf(codigo) !== -1; n++) { codigo = base.slice(0, 20 - String(n).length) + n; }
        codigos.push(codigo);
        items.push({
          clave: ent + ':' + norm, tipo: 'nuevo', entidad: ent, valor: info.valor, filas: info.filas, codigo_propuesto: codigo, candidatos: cands,
          mensaje: ETQ_POD[ent] + ' «' + info.valor + '» no está en el censo.',
          propuesta: (cands.length && cands[0].parecido >= 85) ? { accion: 'asignar', id: cands[0].id } : { accion: 'crear' }
        });
      });
    });
    var indCentro = indice('centro');
    Object.keys(a.centros).forEach(function (norm) {
      if (indCentro[norm] !== undefined) { return; }
      var info = a.centros[norm]; var cands = candidatos('centro', info.valor);
      items.push({
        clave: 'centro:' + norm, tipo: 'desconocido', entidad: 'centro', valor: info.valor, filas: info.filas, candidatos: cands,
        mensaje: 'El centro «' + info.valor + '» no está en el inventario: sus titulaciones quedarán sin centro salvo que elija uno.',
        propuesta: (cands.length && cands[0].parecido >= 85) ? { accion: 'asignar', id: cands[0].id } : { accion: 'ninguno' }
      });
    });
    var indTit = indice('titulacion');
    Object.keys(a.titulaciones).forEach(function (norm) {
      var info = a.titulaciones[norm];
      if (indTit[norm] === undefined || info.centro === '') { return; }
      var cid = indCentro[dep.pod.normalizar(info.centro)];
      var t = porId('titulacion', indTit[norm]);
      if (cid !== undefined && t.centro_id !== cid) {
        var actual = t.centro_id ? porId('centro', t.centro_id).codigo : null; var nuevoC = porId('centro', cid).codigo;
        items.push({
          clave: 'titulacion_centro:' + norm, tipo: 'cambios', entidad: 'titulacion', valor: info.valor, id: t.id,
          cambios: { centro: { actual: actual, nuevo: nuevoC } },
          mensaje: 'La titulación ' + t.codigo + ' figura en ' + (actual || 'ningún centro') + ' y el POD la sitúa en ' + nuevoC + '.',
          propuesta: { accion: 'actualizar' }
        });
      }
    });
    var propuestos = {};
    items.forEach(function (it) { if (it.tipo === 'nuevo' && it.propuesta.accion === 'asignar') { propuestos[it.clave] = it.propuesta.id; } });
    var indCat = indice('categoria'), indDep = indice('departamento');
    function resolver(ent, ind, valor) { var n = dep.pod.normalizar(valor); return ind[n] !== undefined ? ind[n] : (propuestos[ent + ':' + n] !== undefined ? propuestos[ent + ':' + n] : null); }
    var nuevos = 0;
    var orden = a.orden_docentes || Object.keys(a.docentes);
    orden.forEach(function (ident) {
      var d = a.docentes[ident];
      var e = bd.docente.filter(function (x) { return x.identificador === ident; })[0];
      if (!e) { nuevos++; return; }
      var cambios = {};
      if (dep.pod.normalizar(e.nombre) !== dep.pod.normalizar(d.nombre)) { cambios.nombre = { actual: e.nombre, nuevo: d.nombre }; }
      if (d.email !== null && String(e.email || '').toLowerCase() !== d.email) { cambios.email = { actual: e.email, nuevo: d.email }; }
      if (resolver('categoria', indCat, d.categoria) !== e.categoria_id) { cambios.categoria = { actual: porId('categoria', e.categoria_id).nombre, nuevo: d.categoria }; }
      if (resolver('departamento', indDep, d.departamento) !== e.departamento_id) { cambios.departamento = { actual: porId('departamento', e.departamento_id).nombre, nuevo: d.departamento }; }
      if (Object.keys(cambios).length) {
        items.push({
          clave: 'docente:' + ident, tipo: 'cambios', entidad: 'docente', valor: ident, id: e.id, nombre: e.nombre, cambios: cambios,
          mensaje: 'El docente ' + ident + ' ya está en el censo con otros datos.', propuesta: { accion: 'actualizar' }
        });
      }
    });
    var actuales = donde('docencia', function (d) { return d.curso_academico === a.curso; });
    var porDoc = {};
    actuales.forEach(function (d) { porDoc[d.docente_id] = (porDoc[d.docente_id] || 0) + d.horas; });
    var salen = [], horasSalen = 0, horasFichero = 0, horasAct = 0;
    Object.keys(porDoc).forEach(function (id) {
      var doc = porId('docente', parseInt(id, 10)); horasAct += porDoc[id];
      if (!a.docentes[doc.identificador]) { salen.push({ identificador: doc.identificador, nombre: doc.nombre, horas: redondear(porDoc[id]) }); horasSalen += porDoc[id]; } else { horasFichero += porDoc[id]; }
    });
    salen.sort(function (x, y) { return x.nombre.localeCompare(y.nombre, 'es'); });
    return {
      items: items, pendientes: items.length, docentes_nuevos: nuevos, docentes_existentes: orden.length - nuevos,
      reemplazo: {
        curso_academico: a.curso, filas_actuales: actuales.length, docentes_actuales: Object.keys(porDoc).length, horas_actuales: redondear(horasAct),
        docentes_que_salen: salen.length, horas_que_salen: redondear(horasSalen), lista_docentes_que_salen: salen.slice(0, 200),
        horas_actuales_de_los_docentes_del_fichero: redondear(horasFichero)
      }
    };
  }

  function resolverDecisiones(items, decisiones) {
    var permitidas = { nuevo: ['crear', 'asignar'], desconocido: ['ninguno', 'asignar'], cambios: ['actualizar', 'conservar'] };
    var r = {}, errores = {};
    items.forEach(function (it) {
      var d = (decisiones || {})[it.clave] || it.propuesta;
      if (!d || permitidas[it.tipo].indexOf(d.accion) === -1) {
        errores[it.clave] = 'Decisión no válida para «' + it.valor + '»: use ' + permitidas[it.tipo].join(' o ') + '.';
        return;
      }
      if (d.accion === 'asignar') {
        var id = /^\d+$/.test(String(d.id)) ? parseInt(d.id, 10) : 0;
        if (!porId(it.entidad, id)) { errores[it.clave] = 'El registro elegido para «' + it.valor + '» no existe.'; return; }
        r[it.clave] = { accion: 'asignar', id: id };
      } else { r[it.clave] = { accion: d.accion }; }
    });
    if (Object.keys(errores).length) { err(422, 'DECISION_NO_VALIDA', 'Revise las decisiones de conciliación.', errores); }
    return r;
  }

  function aplicarPod(a, decisiones, importacionId, modo) {
    if (['sustituir', 'actualizar'].indexOf(modo) === -1) { err(422, 'VALIDACION', 'Modo de carga no válido.', { modo: 'Use sustituir o actualizar.' }); }
    var conc = conciliarPod(a);
    var dec = resolverDecisiones(conc.items, decisiones);
    var codigos = {};
    conc.items.forEach(function (it) { if (it.tipo === 'nuevo') { codigos[it.clave] = it.codigo_propuesto; } });
    var res = {
      categorias_creadas: 0, departamentos_creados: 0, titulaciones_creadas: 0, titulaciones_actualizadas: 0, asignaturas_creadas: 0,
      asignaturas_actualizadas: 0, docentes_nuevos: 0, docentes_actualizados: 0, docentes_conservados: 0, valores_asignados: 0, centros_sin_asignar: 0
    };
    var contador = { categoria: 'categorias_creadas', departamento: 'departamentos_creados', titulacion: 'titulaciones_creadas' };
    var ids = { categoria: {}, departamento: {}, titulacion: {}, centro: {} };
    var maxNombre = { categoria: 120, departamento: 150, titulacion: 200 };
    var n = dep.pod.normalizar;

    var indCentro = indice('centro');
    Object.keys(a.centros).forEach(function (norm) {
      if (indCentro[norm] !== undefined) { ids.centro[norm] = indCentro[norm]; return; }
      var d = dec['centro:' + norm];
      ids.centro[norm] = d.accion === 'asignar' ? d.id : null;
      res[d.accion === 'asignar' ? 'valores_asignados' : 'centros_sin_asignar']++;
    });
    Object.keys(CAT_POD).forEach(function (ent) {
      var ind = indice(ent);
      Object.keys(a[CAT_POD[ent]]).forEach(function (norm) {
        var info = a[CAT_POD[ent]][norm];
        if (ind[norm] !== undefined) { ids[ent][norm] = ind[norm]; return; }
        var d = dec[ent + ':' + norm];
        if (d.accion === 'asignar') { ids[ent][norm] = d.id; res.valores_asignados++; return; }
        var fila = { codigo: codigos[ent + ':' + norm], nombre: info.valor.slice(0, maxNombre[ent]) };
        if (ent === 'titulacion') { fila.centro_id = info.centro !== '' ? (ids.centro[n(info.centro)] || null) : null; }
        ids[ent][norm] = insertar(ent, fila);
        res[contador[ent]]++;
      });
    });
    conc.items.forEach(function (it) {
      if (it.entidad === 'titulacion' && it.tipo === 'cambios' && dec[it.clave].accion === 'actualizar') {
        var norm = it.clave.slice('titulacion_centro:'.length);
        porId('titulacion', it.id).centro_id = ids.centro[n(a.titulaciones[norm].centro)] || null;
        res.titulaciones_actualizadas++;
      }
    });
    var asigId = {};
    Object.keys(a.asignaturas).forEach(function (cod) {
      var info = a.asignaturas[cod];
      var tid = ids.titulacion[n(info.titulacion)];
      var f = bd.asignatura.filter(function (x) { return String(x.codigo).toUpperCase() === cod; })[0];
      if (f) {
        asigId[cod] = f.id;
        var nombreNuevo = info.nombre !== cod ? info.nombre.slice(0, 200) : f.nombre;
        if (nombreNuevo !== f.nombre || f.titulacion_id !== tid) { f.nombre = nombreNuevo; f.titulacion_id = tid; res.asignaturas_actualizadas++; }
      } else {
        asigId[cod] = insertar('asignatura', { codigo: cod, nombre: info.nombre.slice(0, 200), titulacion_id: tid });
        res.asignaturas_creadas++;
      }
    });
    var docId = {};
    (a.orden_docentes || Object.keys(a.docentes)).forEach(function (ident) {
      var d = a.docentes[ident];
      var cat = ids.categoria[n(d.categoria)], dp = ids.departamento[n(d.departamento)];
      var e = bd.docente.filter(function (x) { return x.identificador === ident; })[0];
      if (!e) {
        docId[ident] = insertar('docente', { identificador: ident, nombre: d.nombre, email: d.email, categoria_id: cat, departamento_id: dp });
        res.docentes_nuevos++;
        return;
      }
      docId[ident] = e.id;
      var d2 = dec['docente:' + ident];
      function actualizar() { e.nombre = d.nombre; if (d.email !== null) { e.email = d.email; } e.categoria_id = cat; e.departamento_id = dp; res.docentes_actualizados++; }
      if (!d2) { if (cat !== e.categoria_id || dp !== e.departamento_id) { actualizar(); } return; }
      if (d2.accion === 'actualizar') { actualizar(); } else { res.docentes_conservados++; }
    });
    var antes = bd.docencia.length;
    var ids2 = Object.keys(docId).map(function (k) { return docId[k]; });
    bd.docencia = bd.docencia.filter(function (d) {
      return d.curso_academico !== a.curso || (modo === 'actualizar' && ids2.indexOf(d.docente_id) === -1);
    });
    var reemplazadas = antes - bd.docencia.length;
    var horas = 0;
    a.docencias.forEach(function (dc) {
      insertar('docencia', { docente_id: docId[dc[0]], asignatura_id: asigId[dc[1]], curso_academico: a.curso, grupo: dc[2], horas: dc[3], importacion_id: importacionId });
      horas += dc[3];
    });
    var r = {
      curso_academico: a.curso, modo: modo, filas_cargadas: a.docencias.length, filas_rechazadas: a.resumen.filas_rechazadas,
      filas_reemplazadas: reemplazadas, docentes: Object.keys(docId).length, horas_totales: redondear(horas), decisiones: Object.keys(dec).length
    };
    Object.keys(res).forEach(function (k) { r[k] = res[k]; });
    return r;
  }

  function ahora() { return new Date().toISOString().slice(0, 19); }

  function importacion(accion, p) {
    var imp, id;
    switch (accion) {
      case 'PLANTILLA':
        return ok({
          campos: dep.pod.CAMPOS.map(function (c) { return { campo: c.campo, etiqueta: c.etiqueta, requerido: c.requerido, alias: dep.pod.aliasDe(c.campo) }; }),
          separadores: [{ caracter: ';', nombre: 'punto y coma' }, { caracter: ',', nombre: 'coma' }, { caracter: '\t', nombre: 'tabulador' }, { caracter: '|', nombre: 'barra vertical' }],
          limites: { max_bytes: POD.max_bytes, max_bytes_formulario: 2 * 1024 * 1024, max_filas: POD.max_filas },
          horas_maximas_fila: CENSO.horas_maximas_fila, horas_maximas_docente: CENSO.horas_maximas_docente,
          modos: MODOS, curso_defecto: cursoPorDefecto(), curso_configurado: CENSO.curso_academico, cursos: cursos()
        }, 200, 'PLANTILLA_OK');

      case 'VALIDAR':
        var bytes;
        if (typeof p.contenido_base64 === 'string') {
          try { bytes = base64ABytes(p.contenido_base64); } catch (e) { err(422, 'VALIDACION', 'El contenido del fichero no es base64 válido.', { fichero: 'Vuelva a seleccionar el fichero.' }); }
        } else if (typeof p.contenido === 'string') {
          bytes = textoABytes(p.contenido);
        } else {
          err(422, 'VALIDACION', 'Adjunte el fichero CSV del POD.', { fichero: 'Seleccione el fichero del POD.' });
        }
        var mapeo = p.mapeo || {};
        if (typeof mapeo === 'string') { try { mapeo = JSON.parse(mapeo); } catch (e) { mapeo = {}; } }
        var curso = p.curso_academico && String(p.curso_academico).trim() !== '' ? String(p.curso_academico) : null;
        var a = analizarPod(bytes, curso, mapeo);
        var informe = {
          estructura: a.estructura, resumen: a.resumen, inconsistencias: a.inconsistencias, inconsistencias_omitidas: a.inconsistencias_omitidas,
          conciliacion: conciliarPod(a), vista_previa: dep.pod.vistaPreviaDocentes(a)
        };
        var datos = copia(a);
        delete datos.inconsistencias; delete datos.estructura;
        var nombre = String(p.nombre_fichero || 'pod.csv').split(/[\\/]/).pop() || 'pod.csv';
        id = insertar('importacion', {
          curso_academico: a.curso, fichero: nombre, tamano: bytes.length, codificacion: a.estructura.codificacion, separador: a.estructura.separador,
          estado: 'validada', filas_total: a.resumen.filas_total, filas_validas: a.resumen.filas_validas, filas_rechazadas: a.resumen.filas_rechazadas,
          avisos: a.resumen.avisos, docentes: a.resumen.docentes, horas_totales: a.resumen.horas_totales, informe: informe, datos: datos,
          resultado: null, usuario: USUARIO_DEMO.nombre, creada: ahora(), finalizada: null
        });
        guardar();
        var cuerpo = { id: id, estado: 'validada', fichero: nombre, curso_academico: a.curso };
        Object.keys(informe).forEach(function (k) { cuerpo[k] = informe[k]; });
        return ok(cuerpo, 201, 'VALIDAR_OK');

      case 'APLICAR':
        id = idValido(p);
        imp = porId('importacion', id);
        if (!imp) { err(404, 'NO_ENCONTRADO', 'La carga del POD con id ' + id + ' no existe.'); }
        if (imp.estado !== 'validada') { err(409, 'IMPORTACION_NO_PENDIENTE', 'Esta carga ya está ' + imp.estado + '. Suba el fichero de nuevo para repetirla.'); }
        if (imp.filas_validas === 0) { err(422, 'SIN_FILAS_VALIDAS', 'El fichero no tiene ninguna fila válida: corrija las inconsistencias y vuelva a subirlo.'); }
        var dec = p.decisiones || {};
        if (typeof dec === 'string') { try { dec = JSON.parse(dec); } catch (e) { dec = {}; } }
        var copiaBd = JSON.stringify(bd);   // «transacción»: si algo falla se deshace
        var resultado;
        try { resultado = aplicarPod(imp.datos, dec, id, String(p.modo || 'sustituir')); } catch (e) { bd = JSON.parse(copiaBd); throw e; }
        imp.estado = 'aplicada'; imp.datos = null; imp.resultado = resultado; imp.finalizada = ahora();
        guardar();
        var r = { id: id, estado: 'aplicada' };
        Object.keys(resultado).forEach(function (k) { r[k] = resultado[k]; });
        return ok(r, 200, 'APLICAR_OK');

      case 'DESCARTAR':
        id = idValido(p);
        imp = porId('importacion', id);
        if (!imp) { err(404, 'NO_ENCONTRADO', 'La carga del POD con id ' + id + ' no existe.'); }
        if (imp.estado !== 'validada') { err(409, 'IMPORTACION_NO_PENDIENTE', 'Esta carga ya está ' + imp.estado + '.'); }
        imp.estado = 'descartada'; imp.datos = null; imp.finalizada = ahora();
        guardar();
        return ok({ id: id, estado: 'descartada' }, 200, 'DESCARTAR_OK');

      case 'SHOWCURRENT':
        imp = porId('importacion', idValido(p));
        if (!imp) { err(404, 'NO_ENCONTRADO', 'La carga del POD con id ' + p.id + ' no existe.'); }
        var f = VISTAS.importacion(imp);
        Object.keys(imp.informe || {}).forEach(function (k) { f[k] = copia(imp.informe[k]); });
        f.resultado = imp.resultado ? copia(imp.resultado) : null;
        if (imp.estado === 'validada') { f.conciliacion = conciliarPod(imp.datos); }
        return ok(f, 200, 'SHOWCURRENT_OK');
    }
    return crud('importacion', accion, p);
  }

  function docenteDetalle(p) {
    var fila = VISTAS.docente(cargarRegistro('docente', idValido(p)));
    var desglose = [], porTit = {};
    donde('docencia', function (d) { return d.docente_id === fila.id && d.curso_academico === cursoConsulta; }).forEach(function (d) {
      var a = porId('asignatura', d.asignatura_id); var t = porId('titulacion', a.titulacion_id); var c = t.centro_id ? porId('centro', t.centro_id) : null;
      desglose.push({
        id: d.id, grupo: d.grupo, horas: d.horas, asignatura_id: a.id, asignatura_codigo: a.codigo, asignatura_nombre: a.nombre,
        titulacion_id: t.id, titulacion_codigo: t.codigo, titulacion_nombre: t.nombre, centro_codigo: c ? c.codigo : null
      });
      if (!porTit[t.id]) { porTit[t.id] = { titulacion_id: t.id, codigo: t.codigo, nombre: t.nombre, centro_codigo: c ? c.codigo : null, horas: 0, asignaturas: 0 }; }
      porTit[t.id].horas = redondear(porTit[t.id].horas + d.horas); porTit[t.id].asignaturas++;
    });
    desglose.sort(function (x, y) { return (x.titulacion_codigo + x.asignatura_codigo + x.grupo).localeCompare(y.titulacion_codigo + y.asignatura_codigo + y.grupo); });
    var cs = [];
    bd.docencia.forEach(function (d) { if (d.docente_id === fila.id && cs.indexOf(d.curso_academico) === -1) { cs.push(d.curso_academico); } });
    fila.desglose = desglose;
    fila.por_titulacion = Object.keys(porTit).map(function (k) { return porTit[k]; }).sort(function (x, y) { return (y.horas - x.horas) || x.codigo.localeCompare(y.codigo); });
    fila.cursos = cs.sort().reverse();
    delete fila._con_pod;
    return ok(fila, 200, 'SHOWCURRENT_OK');
  }

  function resumenCenso(p) {
    var curso = cursoDe(p);
    var dcs = donde('docencia', function (d) { return d.curso_academico === curso; });
    var conPod = {}, horas = 0, asigs = {};
    dcs.forEach(function (d) { conPod[d.docente_id] = true; horas += d.horas; asigs[d.asignatura_id] = true; });
    var nCon = Object.keys(conPod).length;
    function agrupar(tabla, campo) {
      return bd[tabla].map(function (x) {
        var docs = donde('docente', function (d) { return d[campo] === x.id; });
        var h = 0;
        dcs.forEach(function (d) { if (docs.some(function (o) { return o.id === d.docente_id; })) { h += d.horas; } });
        return { id: x.id, codigo: x.codigo, nombre: x.nombre, docentes: docs.length, horas: redondear(h) };
      }).filter(function (x) { return x.docentes > 0; });
    }
    var porCat = agrupar('categoria', 'categoria_id').sort(function (a, b) { return (b.docentes - a.docentes) || a.codigo.localeCompare(b.codigo); });
    var porDep = agrupar('departamento', 'departamento_id').sort(function (a, b) { return (b.horas - a.horas) || a.nombre.localeCompare(b.nombre); });
    var porTit = {};
    dcs.forEach(function (d) {
      var a = porId('asignatura', d.asignatura_id); var t = porId('titulacion', a.titulacion_id); var c = t.centro_id ? porId('centro', t.centro_id) : null;
      if (!porTit[t.id]) { porTit[t.id] = { id: t.id, codigo: t.codigo, nombre: t.nombre, centro_codigo: c ? c.codigo : null, _d: {}, _a: {}, horas: 0 }; }
      porTit[t.id]._d[d.docente_id] = 1; porTit[t.id]._a[a.id] = 1; porTit[t.id].horas += d.horas;
    });
    var tits = Object.keys(porTit).map(function (k) {
      var t = porTit[k];
      return { id: t.id, codigo: t.codigo, nombre: t.nombre, centro_codigo: t.centro_codigo, docentes: Object.keys(t._d).length, asignaturas: Object.keys(t._a).length, horas: redondear(t.horas) };
    }).sort(function (a, b) { return (b.horas - a.horas) || a.codigo.localeCompare(b.codigo); });
    var ult = bd.importacion.slice().sort(function (a, b) { return b.id - a.id; })[0];
    return ok({
      curso_academico: curso, cursos: cursos(), docentes: bd.docente.length, docentes_con_pod: nCon, docentes_sin_pod: bd.docente.length - nCon,
      horas_totales: redondear(horas), horas_media: nCon ? Math.round(horas / nCon * 10) / 10 : 0,
      departamentos: bd.departamento.length, titulaciones: bd.titulacion.length, asignaturas: Object.keys(asigs).length,
      por_categoria: porCat, por_departamento: porDep, por_titulacion: tits,
      ultima_importacion: ult ? { id: ult.id, fichero: ult.fichero, estado: ult.estado, curso_academico: ult.curso_academico, creada: ult.creada } : null
    }, 200, 'RESUMEN_OK');
  }

  // ------------------------------------------------------------ CRUD genérico
  function validarDatos(nombre, entrada, actual) {
    var def = ENTIDADES[nombre];
    var r = dep.validacion.validar(nombre, entrada, OPCIONES_VALIDACION);
    if (!r.valido) {
      var msg = (nombre === 'puesto' && (r.errores.ocupante || r.errores.tipo_ocupante) && Object.keys(r.errores).length <= 2 && r.limpios.estado === 'ocupado')
        ? 'Un puesto ocupado necesita ocupante y tipo de ocupante.' : 'Revise los datos: hay campos no válidos.';
      err(422, 'VALIDACION', msg, r.errores);
    }
    var datos = r.limpios;
    if (nombre === 'docencia' && datos.grupo === null) { datos.grupo = ''; }
    var errores = {};
    Object.keys(def.fks || {}).forEach(function (campo) {
      if (datos[campo] !== null && !porId(def.fks[campo], datos[campo])) {
        errores[campo] = 'El valor de «' + dep.validacion.campos(nombre)[campo].etiqueta + '» no existe.';
      }
    });
    if (Object.keys(errores).length) { err(422, 'REFERENCIA_INEXISTENTE', 'Algún registro relacionado no existe.', errores); }
    def.unicos.forEach(function (u) {
      var choca = bd[nombre].some(function (f) {
        if (actual && f.id === actual.id) { return false; }
        return u.campos.every(function (c) { return String(f[c]).toUpperCase() === String(datos[c]).toUpperCase(); });
      });
      if (choca) { var e = {}; e[u.campo] = u.mensaje; err(409, 'DUPLICADO', u.mensaje, e); }
    });
    return datos;
  }

  function cargarRegistro(nombre, id) {
    var f = porId(nombre, id);
    if (!f) { err(404, 'NO_ENCONTRADO', ucfirst(ENTIDADES[nombre].entidad) + ' con id ' + id + ' no existe.'); }
    return f;
  }

  function listar(nombre, filtrosAplicados, p, codigo) {
    var def = ENTIDADES[nombre];
    var tamDef = CATALOGOS.tam_pagina; var tamMax = CATALOGOS.tam_pagina_maximo;
    function entero(v, campo, defecto) {
      if (v === undefined || v === null || v === '') { return defecto; }
      if (/^\d+$/.test(String(v)) && parseInt(v, 10) >= 1) { return parseInt(v, 10); }
      var e = {}; e[campo] = 'Debe ser un entero mayor o igual que 1.';
      err(422, 'VALIDACION', 'Parámetro de paginación no válido.', e);
    }
    var pagina = entero(p.pagina, 'pagina', 1);
    var tam = entero(p.tam_pagina, 'tam_pagina', tamDef);
    if (tam > tamMax) { err(422, 'VALIDACION', 'Tamaño de página demasiado grande.', { tam_pagina: 'Como máximo ' + tamMax + '.' }); }
    var claves = Object.keys(def.ordenes);
    var orden = def.ordenes[p.orden] ? p.orden : claves[0];
    var dir = String(p.dir || 'asc').toLowerCase() === 'desc' ? 'desc' : 'asc';

    var filas = bd[nombre].map(VISTAS[nombre]).filter(function (f) {
      return filtrosAplicados.every(function (fn) { return fn(f); });
    });
    var exprs = def.ordenes[orden];
    filas.sort(function (a, b) {
      for (var i = 0; i < exprs.length; i++) {
        var ex = exprs[i];
        var va = typeof ex === 'function' ? ex(a) : a[ex];
        var vb = typeof ex === 'function' ? ex(b) : b[ex];
        var c;
        if (typeof va === 'number' && typeof vb === 'number') { c = va - vb; } else { c = String(va === null ? '' : va).localeCompare(String(vb === null ? '' : vb), 'es'); }
        if (c !== 0) { return (i === exprs.length - 1 && dir === 'desc') ? -c : c; }
      }
      return a.id - b.id;
    });
    var r = dep.paginacion.paginar(filas, pagina, tam);
    r.paginacion.orden = orden; r.paginacion.dir = dir;
    return ok(r.datos, 200, codigo, { paginacion: r.paginacion });
  }

  function crud(nombre, accion, p) {
    var def = ENTIDADES[nombre];
    var reglas = REGLAS[nombre] || {};
    var id, actual, datos;
    switch (accion) {
      case 'ADD':
        datos = validarDatos(nombre, p, null);
        if (reglas.antesDeGuardar) { reglas.antesDeGuardar(datos, null); }
        bd.seq[nombre] = (bd.seq[nombre] || 0) + 1;
        datos.id = bd.seq[nombre];
        bd[nombre].push(datos);
        if (reglas.despuesDeGuardar) { reglas.despuesDeGuardar(datos.id, datos, null); }
        guardar();
        return ok(VISTAS[nombre](datos), 201, 'ADD_OK');

      case 'EDIT':
        id = idValido(p);
        actual = cargarRegistro(nombre, id);
        var mezcla = copia(actual);
        def.campos.forEach(function (c) { if (Object.prototype.hasOwnProperty.call(p, c)) { mezcla[c] = p[c]; } });
        datos = validarDatos(nombre, mezcla, actual);
        if (reglas.antesDeGuardar) { reglas.antesDeGuardar(datos, actual); }
        Object.keys(datos).forEach(function (c) { actual[c] = datos[c]; });
        if (reglas.despuesDeGuardar) { reglas.despuesDeGuardar(id, datos, actual); }
        guardar();
        return ok(VISTAS[nombre](actual), 200, 'EDIT_OK');

      case 'DELETE':
        id = idValido(p);
        actual = cargarRegistro(nombre, id);
        var bloqueos = [];
        def.dependientes.forEach(function (d) {
          var n = donde(d.tabla, function (f) { return f[d.campo] === id; }).length;
          if (n > 0) { bloqueos.push(n + ' ' + d.etiqueta); }
        });
        if (bloqueos.length) {
          err(409, 'TIENE_DEPENDENCIAS', 'No se puede borrar ' + def.entidad + ' porque tiene ' + bloqueos.join(' y ') + '. Bórrelos o muévalos antes.');
        }
        if (reglas.antesDeBorrar) { reglas.antesDeBorrar(actual); }
        bd[nombre] = bd[nombre].filter(function (f) { return f.id !== id; });
        guardar();
        return ok({ id: id }, 200, 'DELETE_OK');

      case 'SEARCH':
        return listar(nombre, [], p, 'SEARCH_OK');

      case 'SEARCH_BY':
        var fns = [];
        Object.keys(def.filtros).forEach(function (param) {
          var v = p[param];
          if (v === undefined || v === null || String(v).trim() === '') { return; }
          v = String(v).trim();
          var modo = def.filtros[param];
          if (modo === 'igual') {
            fns.push(function (f) { return String(f[param]) === v; });
          } else if (modo === 'like') {
            fns.push(function (f) { return String(f[param] || '').toLowerCase().indexOf(v.toLowerCase()) !== -1; });
          } else if (typeof modo === 'function') {
            fns.push(function (f) { return modo(f, v); });
          } else if (Array.isArray(modo)) {
            fns.push(function (f) {
              return modo.some(function (c) { return String(f[c] || '').toLowerCase().indexOf(v.toLowerCase()) !== -1; });
            });
          } else {
            if (!modo[v]) {
              var e = {}; e[param] = 'Valores admitidos: ' + Object.keys(modo).join(', ') + '.';
              err(422, 'VALIDACION', 'Filtro no válido.', e);
            }
            fns.push(modo[v]);
          }
        });
        return listar(nombre, fns, p, 'SEARCH_BY_OK');

      case 'SHOWCURRENT':
        return ok(VISTAS[nombre](cargarRegistro(nombre, idValido(p))), 200, 'SHOWCURRENT_OK');
    }
    return null;
  }

  // ------------------------------------------------------------ controladores
  var ACCIONES_CRUD = ['ADD', 'EDIT', 'DELETE', 'SEARCH', 'SEARCH_BY', 'SHOWCURRENT'];
  var ACCIONES = {
    auth: ['LOGIN', 'LOGOUT', 'ME'], sistema: ['PING'], inventario: ['RESUMEN', 'CATALOGOS'],
    centro: ACCIONES_CRUD, edificio: ACCIONES_CRUD, planta: ACCIONES_CRUD,
    despacho: ACCIONES_CRUD.concat(['OCUPACION']), puesto: ACCIONES_CRUD,
    censo: ['RESUMEN', 'CURSOS'], importacion: ['PLANTILLA', 'VALIDAR', 'APLICAR', 'DESCARTAR', 'SEARCH', 'SEARCH_BY', 'SHOWCURRENT'],
    docente: ACCIONES_CRUD, docencia: ACCIONES_CRUD, departamento: ACCIONES_CRUD, categoria: ACCIONES_CRUD, titulacion: ACCIONES_CRUD, asignatura: ACCIONES_CRUD
  };

  function usuarioDelToken(token) {
    if (!token) { err(401, 'TOKEN_AUSENTE', 'Falta el token de acceso (cabecera Authorization: Bearer).'); }
    if (bd.tokens.indexOf(token) === -1) { err(401, 'TOKEN_INVALIDO', 'El token no es válido o ha caducado. Vuelva a iniciar sesión.'); }
    return USUARIO_DEMO;
  }

  function resumen() {
    var capacidad = 0;
    bd.despacho.forEach(function (d) { capacidad += d.capacidad; });
    var ocupados = donde('puesto', function (p) { return p.estado === 'ocupado'; }).length;
    var reservados = donde('puesto', function (p) { return p.estado === 'reservado'; }).length;
    var porTip = {};
    bd.despacho.forEach(function (d) {
      porTip[d.tipologia] = porTip[d.tipologia] || { despachos: 0, capacidad: 0 };
      porTip[d.tipologia].despachos++; porTip[d.tipologia].capacidad += d.capacidad;
    });
    var etq = {}; CATALOGOS.tipologias.forEach(function (t) { etq[t.valor] = t.etiqueta; });
    return {
      centros: bd.centro.length, edificios: bd.edificio.length, plantas: bd.planta.length, despachos: bd.despacho.length,
      capacidad_total: capacidad, puestos_ocupados: ocupados, puestos_reservados: reservados,
      puestos_libres: Math.max(0, capacidad - ocupados - reservados),
      porcentaje_ocupacion: capacidad > 0 ? Math.round(1000 * ocupados / capacidad) / 10 : 0,
      por_tipologia: Object.keys(porTip).sort().map(function (t) {
        return { tipologia: t, etiqueta: etq[t] || t, despachos: porTip[t].despachos, capacidad: porTip[t].capacidad };
      }),
      por_centro: bd.centro.slice().sort(function (a, b) { return a.codigo.localeCompare(b.codigo); }).map(function (c) {
        var ds = despachosDeCentro(c.id).map(function (d) { return d.id; });
        var pu = donde('puesto', function (p) { return ds.indexOf(p.despacho_id) !== -1; });
        return {
          id: c.id, codigo: c.codigo, nombre: c.nombre, despachos: ds.length, puestos: pu.length,
          ocupados: pu.filter(function (p) { return p.estado === 'ocupado'; }).length
        };
      })
    };
  }

  /**
   * Atiende una petición como lo haría index.php.
   * @returns {{estado: number, cuerpo: Object}}
   */
  function atender(controlador, accion, params, token) {
    cargar();
    params = params || {};
    controlador = String(controlador || '').toLowerCase();
    accion = String(accion || '').toUpperCase();
    try {
      if (!controlador) { err(400, 'FALTA_CONTROLADOR', 'Indique el controlador (parámetro controlador).'); }
      if (!ACCIONES[controlador]) { err(404, 'CONTROLADOR_DESCONOCIDO', 'El controlador «' + controlador + '» no existe.'); }
      if (!accion) { err(400, 'FALTA_ACCION', 'Indique la acción (parámetro action).'); }
      if (ACCIONES[controlador].indexOf(accion) === -1) {
        err(404, 'ACCION_DESCONOCIDA', 'La acción ' + accion + ' no existe en este controlador. Acciones disponibles: ' + ACCIONES[controlador].join(', ') + '.');
      }
      var publica = (controlador === 'auth' && accion === 'LOGIN') || (controlador === 'sistema' && accion === 'PING');
      var usuario = publica ? null : usuarioDelToken(token);

      if (controlador === 'auth') {
        if (accion === 'LOGIN') {
          var errores = {};
          if (!params.login) { errores.login = 'Indique el usuario.'; }
          if (!params.clave) { errores.clave = 'Indique la contraseña.'; }
          if (Object.keys(errores).length) { err(422, 'VALIDACION', 'Faltan las credenciales.', errores); }
          if (params.login !== USUARIO_DEMO.login || params.clave !== CLAVE_DEMO) {
            err(401, 'CREDENCIALES_INCORRECTAS', 'Usuario o contraseña incorrectos. En el modo demo use demo / ' + CLAVE_DEMO + '.');
          }
          var t = 'demo-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
          bd.tokens.push(t); guardar();
          return ok({ token: t, tipo: 'Bearer', expira: new Date(Date.now() + 8 * 3600 * 1000).toISOString(), usuario: USUARIO_DEMO }, 200, 'LOGIN_OK');
        }
        if (accion === 'LOGOUT') { bd.tokens = bd.tokens.filter(function (x) { return x !== token; }); guardar(); return ok(null, 200, 'LOGOUT_OK'); }
        return ok(usuario, 200, 'ME_OK');
      }
      if (controlador === 'sistema') { return ok({ aplicacion: 'PODSpace', entrega: 'E2', version: '2.0.0', esquema: 2, demo: true }, 200, 'PING_OK'); }
      if (controlador === 'censo') {
        return accion === 'RESUMEN' ? resumenCenso(params) : ok({ cursos: cursos(), curso_defecto: cursoPorDefecto() }, 200, 'CURSOS_OK');
      }
      if (controlador === 'importacion') { return importacion(accion, params); }
      if (controlador === 'docente') {
        cursoConsulta = cursoDe(params);
        if (accion === 'SHOWCURRENT') { return docenteDetalle(params); }
        var rDoc = crud('docente', accion, params);
        if (rDoc && rDoc.cuerpo && rDoc.cuerpo.datos) {
          (Array.isArray(rDoc.cuerpo.datos) ? rDoc.cuerpo.datos : [rDoc.cuerpo.datos]).forEach(function (f) { delete f._con_pod; });
        }
        return rDoc;
      }
      if (controlador === 'inventario') {
        return accion === 'RESUMEN' ? ok(resumen(), 200, 'RESUMEN_OK') : ok(copia(CATALOGOS), 200, 'CATALOGOS_OK');
      }
      if (controlador === 'despacho' && accion === 'OCUPACION') {
        var d = VISTAS.despacho(cargarRegistro('despacho', idValido(params)));
        var puestos = donde('puesto', function (p) { return p.despacho_id === d.id; })
          .sort(function (a, b) { return a.numero - b.numero; })
          .map(function (p) { return { id: p.id, numero: p.numero, estado: p.estado, ocupante: p.ocupante, tipo_ocupante: p.tipo_ocupante }; });
        return ok({
          despacho: d, puestos: puestos,
          resumen: {
            capacidad: d.capacidad, ocupados: d.puestos_ocupados, reservados: d.puestos_reservados, libres: d.puestos_libres,
            porcentaje_ocupacion: d.capacidad > 0 ? Math.round(1000 * d.puestos_ocupados / d.capacidad) / 10 : 0
          }
        }, 200, 'OCUPACION_OK');
      }
      return crud(controlador, accion, params);
    } catch (e) {
      if (e instanceof ErrorMock) {
        var cuerpo = { ok: false, codigo: e.codigo, mensaje: e.mensaje };
        if (e.errores) { cuerpo.errores = e.errores; }
        if (e.extra) { Object.keys(e.extra).forEach(function (k) { cuerpo[k] = e.extra[k]; }); }
        return { estado: e.estado, cuerpo: cuerpo };
      }
      throw e;
    }
  }

  return {
    atender: atender,
    reiniciar: reiniciar,
    credenciales: { login: USUARIO_DEMO.login, clave: CLAVE_DEMO },
    _reiniciarMemoria: function () { bd = null; }
  };
});
