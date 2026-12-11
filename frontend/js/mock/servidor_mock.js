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
        pod: require('../pod.js'), podDemo: require('./pod_demo.js'), mayoria: require('../mayoria.js'), asignacion: require('../asignacion.js'),
        comparador: require('../comparador.js') }
    : { validacion: raiz.PS.validacion, paginacion: raiz.PS.paginacion, datos: raiz.PS.DATOS_DEMO, pod: raiz.PS.pod, podDemo: raiz.PS.POD_DEMO, mayoria: raiz.PS.mayoria,
        asignacion: raiz.PS.asignacion, comparador: raiz.PS.comparador };
  var modulo = fabrica(dep, raiz);
  if (esNode) { module.exports = modulo; }
  raiz.PS = raiz.PS || {};
  raiz.PS.servidorMock = modulo;
})(typeof window !== 'undefined' ? window : globalThis, function (dep, raiz) {
  'use strict';

  var CLAVE_ALMACEN = 'podspace-demo-v4';   // v4: E4 (tutorías y escenarios)
  var USUARIO_DEMO = { id: 1, login: 'demo', nombre: 'Responsable de espacios (demo)', rol: 'responsable_espacios' };
  var CLAVE_DEMO = 'demo1234';
  var VERSION = '5.0.0';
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
      departamento: [], categoria: [], titulacion: [], asignatura: [], docente: [], docencia: [], importacion: [], escenario: []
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
              nuevo('puesto', { despacho_id: idD, numero: pu.numero, estado: pu.estado, ocupante: pu.ocupante || null, tipo_ocupante: pu.tipo_ocupante || null, docente_id: null });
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
      // E4: invitados sin tutorías de la demo (como bin/cargar_demo.php)
      (dep.datos.sin_tutorias || []).forEach(function (ident) {
        s.docente.forEach(function (d) { if (d.identificador === ident) { d.tutorias = 0; } });
      });
      vincularOcupantes();   // E3: como bin/cargar_demo.php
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
      f.docente_id = pu.docente_id || null;
      var doc = f.docente_id ? porId('docente', f.docente_id) : null;
      f.docente_identificador = doc ? doc.identificador : null;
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
      entidad: 'el puesto', campos: ['despacho_id', 'numero', 'estado', 'ocupante', 'tipo_ocupante', 'docente_id'], fks: { despacho_id: 'despacho', docente_id: 'docente' },
      unicos: [{ campos: ['despacho_id', 'numero'], campo: 'numero', mensaje: 'Ese despacho ya tiene un puesto con ese número.' }],
      dependientes: [],
      filtros: {
        despacho_id: 'igual', estado: 'igual', tipo_ocupante: 'igual', docente_id: 'igual',
        vinculado: { si: function (f) { return f.docente_id !== null; }, no: function (f) { return f.docente_id === null && f.estado !== 'libre'; } },
        q: ['ocupante', 'despacho_codigo', 'docente_identificador']
      },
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
    f.tutorias = x.tutorias === undefined ? 1 : x.tutorias;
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
    entidad: 'el docente', campos: ['identificador', 'nombre', 'email', 'categoria_id', 'departamento_id', 'tutorias'],
    fks: { categoria_id: 'categoria', departamento_id: 'departamento' },
    unicos: [{ campos: ['identificador'], campo: 'identificador', mensaje: 'Ya existe un docente con ese identificador.' }],
    dependientes: [{ tabla: 'docencia', campo: 'docente_id', etiqueta: 'asignación(es) docente en el POD' }],
    filtros: {
      departamento_id: 'igual', categoria_id: 'igual',
      titulacion_id: function (f, v) { return docenteEnTitulacion(f, v, 'titulacion'); },
      centro_id: function (f, v) { return docenteEnTitulacion(f, v, 'centro'); },
      con_pod: { si: function (f) { return f._con_pod; }, no: function (f) { return !f._con_pod; } },
      tutorias: { si: function (f) { return f.tutorias === 1; }, no: function (f) { return f.tutorias === 0; } },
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
        docId[ident] = insertar('docente', { identificador: ident, nombre: d.nombre, email: d.email, categoria_id: cat, departamento_id: dp, tutorias: 1 });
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
    fila.mayoria = mayoriaDelCurso(cursoConsulta)[fila.id] || null;   // E3
    fila.puestos = puestosDe(fila.id);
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

  // ================================================================ E3: mayoría docente y ocupación
  // Mismo cálculo que backend/nucleo/Mayoria.php y Ocupacion.php (config por defecto).
  var MAYORIA_CFG = { centro: 'horas_centro', desempate_titulacion: ['centro_despacho', 'centro_mayoritario', 'mas_asignaturas'], desempate_centro: ['centro_despacho', 'centro_titulacion'] };
  var OCUPACION_CFG = { categorias_investigador: ['INV'] };
  var CLASES = { docente_pod: 'Docente con POD', investigador: 'Investigador/a', sin_pod: 'Sin POD', reservado: 'Reservado', libre: 'Libre' };
  var DESAJUSTES = {
    no_vinculado: 'Ocupante no vinculado al censo', otro_centro: 'Docente en un centro distinto al de su mayoría',
    varios_puestos: 'Docente con más de un puesto', sin_despacho: 'Docente con POD sin despacho'
  };
  function strcmp(a, b) { a = String(a === null || a === undefined ? '' : a); b = String(b === null || b === undefined ? '' : b); return a < b ? -1 : a > b ? 1 : 0; }
  function centroDeDespacho(despachoId) {
    var d = porId('despacho', despachoId); var p = porId('planta', d.planta_id); return porId('edificio', p.edificio_id).centro_id;
  }
  function filasMayoria(curso) {
    var g = {}, orden = [];
    bd.docencia.forEach(function (dc) {
      if (dc.curso_academico !== curso) { return; }
      var a = porId('asignatura', dc.asignatura_id); var t = porId('titulacion', a.titulacion_id);
      var k = dc.docente_id + ':' + t.id;
      if (!g[k]) {
        var c = t.centro_id ? porId('centro', t.centro_id) : null;
        g[k] = { f: [dc.docente_id, t.id, t.codigo, t.centro_id || null, c ? c.codigo : null, 0, 0], cent: 0, asig: {} };
        orden.push(k);
      }
      g[k].cent += Math.round(dc.horas * 100);
      g[k].asig[a.id] = true;
    });
    return orden.map(function (k) { var x = g[k]; x.f[5] = x.cent / 100; x.f[6] = Object.keys(x.asig).length; return x.f; });
  }
  function centrosDeDespachoDocentes() {
    var r = {};
    bd.puesto.forEach(function (pu) {
      if (pu.docente_id && pu.estado !== 'libre') { (r[pu.docente_id] = r[pu.docente_id] || []).push(centroDeDespacho(pu.despacho_id)); }
    });
    return r;
  }
  function mayoriaDelCurso(curso) {
    return dep.mayoria.calcular(filasMayoria(curso), centrosDeDespachoDocentes(), dep.mayoria.reglas(MAYORIA_CFG));
  }
  function reglasPublicas() {
    var r = dep.mayoria.reglas(MAYORIA_CFG);
    function describir(claves, textos) { return claves.map(function (k) { return { regla: k, descripcion: textos[k] }; }); }
    return {
      centro: r.centro,
      centro_descripcion: r.centro === 'titulacion' ? 'Centro de la titulación mayoritaria' : 'Centro en el que más horas imparte',
      desempate_titulacion: describir(r.desempate_titulacion, dep.mayoria.REGLAS_TITULACION),
      desempate_centro: r.centro === 'titulacion' ? [] : describir(r.desempate_centro, dep.mayoria.REGLAS_CENTRO)
    };
  }
  function categoriaDe(doc) { return porId('categoria', doc.categoria_id); }
  function esCategoriaInvestigador(codigo) {
    return OCUPACION_CFG.categorias_investigador.map(function (x) { return x.toUpperCase(); }).indexOf(String(codigo).toUpperCase()) !== -1;
  }

  /** Como PHP paginarLista: orden estable, textos normalizados. */
  function paginarLista(lista, p, ordenes, codigo) {
    var tamMax = CATALOGOS.tam_pagina_maximo;
    function entero(v, campo) {
      if (!/^\d+$/.test(String(v)) || parseInt(v, 10) < 1) { var e = {}; e[campo] = 'Debe ser un entero mayor que 0.'; err(422, 'VALIDACION', 'Parámetro de paginación no válido.', e); }
      return parseInt(v, 10);
    }
    var pagina = entero(p.pagina === undefined || p.pagina === '' ? 1 : p.pagina, 'pagina');
    var tam = entero(p.tam_pagina === undefined || p.tam_pagina === '' ? CATALOGOS.tam_pagina : p.tam_pagina, 'tam_pagina');
    if (tam > tamMax) { err(422, 'VALIDACION', 'Tamaño de página demasiado grande.', { tam_pagina: 'Como máximo ' + tamMax + '.' }); }
    var clave = ordenes[p.orden] ? p.orden : Object.keys(ordenes)[0];
    var dir = String(p.dir || 'asc').toLowerCase() === 'desc' ? -1 : 1;
    var f = ordenes[clave];
    var idx = lista.map(function (_, i) { return i; });
    idx.sort(function (a, b) {
      var x = f(lista[a]), y = f(lista[b]), c;
      if (typeof x === 'string' || typeof y === 'string') { c = strcmp(dep.pod.normalizar(x), dep.pod.normalizar(y)); } else { c = x < y ? -1 : x > y ? 1 : 0; }
      return c !== 0 ? dir * c : a - b;
    });
    var r = dep.paginacion.paginar(idx.map(function (i) { return lista[i]; }), pagina, tam);
    r.paginacion.orden = clave; r.paginacion.dir = dir === 1 ? 'asc' : 'desc';
    return ok(r.datos, 200, codigo, { paginacion: r.paginacion });
  }

  // ---------------------------------------------------------------- mayoría (MayoriaControlador)
  function listaMayoria(curso) {
    var may = mayoriaDelCurso(curso);
    return bd.docente.slice().sort(function (a, b) { return a.id - b.id; }).filter(function (d) { return may[d.id]; }).map(function (d) {
      var m = copia(may[d.id]); delete m.por_titulacion; delete m.por_centro;
      var ca = categoriaDe(d); var dp = porId('departamento', d.departamento_id); var t = porId('titulacion', m.titulacion_id);
      var r = { id: d.id, identificador: d.identificador, nombre: d.nombre, categoria_id: d.categoria_id, categoria_codigo: ca.codigo, categoria_nombre: ca.nombre,
        departamento_id: d.departamento_id, departamento_nombre: dp.nombre };
      Object.keys(m).forEach(function (k) { r[k] = m[k]; });
      r.titulacion_nombre = t ? t.nombre : null;
      r.curso_academico = curso;
      return r;
    });
  }
  function puestosDe(docenteId) {
    return donde('puesto', function (pu) { return pu.docente_id === docenteId && pu.estado !== 'libre'; }).map(function (pu) {
      var d = VISTAS.despacho(porId('despacho', pu.despacho_id));
      return { id: pu.id, numero: pu.numero, estado: pu.estado, despacho_id: d.id, despacho_codigo: d.codigo, edificio_codigo: d.edificio_codigo, centro_id: d.centro_id, centro_codigo: d.centro_codigo };
    }).sort(function (a, b) { return strcmp(a.centro_codigo + ' ' + a.edificio_codigo + ' ' + a.despacho_codigo, b.centro_codigo + ' ' + b.edificio_codigo + ' ' + b.despacho_codigo) || a.numero - b.numero; });
  }
  function buscarMayoria(p, codigo) {
    var curso = cursoDe(p);
    var lista = listaMayoria(curso);
    ['centro_id', 'titulacion_id', 'departamento_id', 'categoria_id'].forEach(function (k) {
      if (p[k] !== undefined && p[k] !== null && p[k] !== '' && !/^\d+$/.test(String(p[k]))) { var e = {}; e[k] = 'Debe ser un identificador numérico.'; err(422, 'VALIDACION', 'Filtro no válido.', e); }
    });
    var q = p.q ? dep.pod.normalizar(p.q) : '';
    function hay(k) { return p[k] !== undefined && p[k] !== null && p[k] !== ''; }
    lista = lista.filter(function (d) {
      if (hay('centro_id') && (d.centro_id || 0) !== parseInt(p.centro_id, 10)) { return false; }
      if (['titulacion_id', 'departamento_id', 'categoria_id'].some(function (k) { return hay(k) && d[k] !== parseInt(p[k], 10); })) { return false; }
      if (p.empate === 'si' && !d.empate_titulacion && !d.empate_centro) { return false; }
      if (p.otro_centro === 'si' && !d.titulacion_en_otro_centro) { return false; }
      return q === '' || dep.pod.normalizar(d.nombre + ' ' + d.identificador).indexOf(q) !== -1;
    });
    return paginarLista(lista, p, {
      nombre: function (d) { return d.nombre; }, horas: function (d) { return d.horas; }, porcentaje: function (d) { return d.titulacion_porcentaje; },
      titulacion: function (d) { return d.titulacion_codigo; }, centro: function (d) { return String(d.centro_codigo || ''); }
    }, codigo);
  }
  function mayoria(accion, p) {
    if (accion === 'REGLAS') { return ok(reglasPublicas(), 200, 'REGLAS_OK'); }
    if (accion === 'SEARCH') {
      var sp = {}; ['curso_academico', 'pagina', 'tam_pagina', 'orden', 'dir'].forEach(function (k) { if (p[k] !== undefined) { sp[k] = p[k]; } });
      return buscarMayoria(sp, 'SEARCH_OK');
    }
    if (accion === 'SEARCH_BY') { return buscarMayoria(p, 'SEARCH_BY_OK'); }
    var curso = cursoDe(p);
    if (accion === 'SHOWCURRENT') {
      var id = idValido(p);
      var d = porId('docente', id);
      if (!d) { err(404, 'NO_ENCONTRADO', 'El docente con id ' + id + ' no existe.'); }
      var ca = categoriaDe(d);
      return ok({
        id: id, identificador: d.identificador, nombre: d.nombre, categoria_codigo: ca.codigo, categoria_nombre: ca.nombre,
        departamento_nombre: porId('departamento', d.departamento_id).nombre, curso_academico: curso,
        mayoria: mayoriaDelCurso(curso)[id] || null, reglas: reglasPublicas(), puestos: puestosDe(id)
      }, 200, 'SHOWCURRENT_OK');
    }
    // CENTROS
    var lista = listaMayoria(curso);
    var imparten = {};
    bd.docencia.forEach(function (dc) {
      if (dc.curso_academico !== curso) { return; }
      var t = porId('titulacion', porId('asignatura', dc.asignatura_id).titulacion_id);
      if (!t.centro_id) { return; }
      var x = imparten[t.centro_id] = imparten[t.centro_id] || { docentes: {}, cent: 0 };
      x.docentes[dc.docente_id] = true; x.cent += Math.round(dc.horas * 100);
    });
    var centros = {};
    var ordenC = bd.centro.slice().sort(function (a, b) { return strcmp(a.codigo, b.codigo); });
    ordenC.forEach(function (c) {
      var ds = despachosDeCentro(c.id); var cap = 0; ds.forEach(function (d) { cap += d.capacidad; });
      var im = imparten[c.id];
      centros[c.id] = { centro_id: c.id, codigo: c.codigo, nombre: c.nombre, docentes_adscritos: 0, horas_adscritos: 0, horas_en_el_centro: 0, empates: 0,
        por_categoria: {}, por_titulacion: {}, docentes_que_imparten: im ? Object.keys(im.docentes).length : 0, horas_impartidas: im ? im.cent / 100 : 0,
        despachos: ds.length, puestos: cap, _ca: 0, _cc: 0 };
    });
    var sinCentro = 0;
    lista.forEach(function (d) {
      var c = d.centro_id !== null ? centros[d.centro_id] : null;
      if (!c) { sinCentro++; return; }
      c.docentes_adscritos++; c._ca += Math.round(d.horas * 100); c._cc += Math.round(d.centro_horas * 100);
      if (d.empate_titulacion || d.empate_centro) { c.empates++; }
      c.por_categoria[d.categoria_codigo] = (c.por_categoria[d.categoria_codigo] || 0) + 1;
      c.por_titulacion[d.titulacion_codigo] = (c.por_titulacion[d.titulacion_codigo] || 0) + 1;
    });
    function aLista(o) {   // como arsort: de más a menos (a igualdad, orden de aparición)
      return Object.keys(o).map(function (k, i) { return { codigo: k, docentes: o[k], _i: i }; })
        .sort(function (a, b) { return (b.docentes - a.docentes) || a._i - b._i; }).map(function (x) { return { codigo: x.codigo, docentes: x.docentes }; });
    }
    return ok({
      curso_academico: curso, docentes_con_pod: lista.length, docentes_sin_centro: sinCentro,
      centros: ordenC.map(function (cc) {
        var c = centros[cc.id];
        c.horas_adscritos = c._ca / 100; c.horas_en_el_centro = c._cc / 100; delete c._ca; delete c._cc;
        c.por_categoria = aLista(c.por_categoria); c.por_titulacion = aLista(c.por_titulacion);
        c.balance = c.puestos - c.docentes_adscritos;
        return c;
      }),
      reglas: reglasPublicas()
    }, 200, 'CENTROS_OK');
  }

  // ---------------------------------------------------------------- ocupación (Ocupacion.php)
  function ocupacionDatos(curso) {
    var may = mayoriaDelCurso(curso);
    var puestos = bd.puesto.map(function (pu) {
      var d = porId('despacho', pu.despacho_id); var pl = porId('planta', d.planta_id); var e = porId('edificio', pl.edificio_id); var c = porId('centro', e.centro_id);
      return { pu: pu, d: d, pl: pl, e: e, c: c };
    }).sort(function (a, b) {
      return strcmp(a.c.codigo, b.c.codigo) || strcmp(a.e.codigo, b.e.codigo) || (a.pl.numero - b.pl.numero) || strcmp(a.d.codigo, b.d.codigo) || (a.pu.numero - b.pu.numero);
    });
    var puestosDocente = {}, usoDespacho = {};
    puestos.forEach(function (x) {
      usoDespacho[x.d.id] = (usoDespacho[x.d.id] || 0) + (x.pu.estado !== 'libre' ? 1 : 0);
      if (x.pu.docente_id && x.pu.estado !== 'libre') { puestosDocente[x.pu.docente_id] = (puestosDocente[x.pu.docente_id] || 0) + 1; }
    });
    var filas = puestos.map(function (x) {
      var p = x.pu; var did = p.docente_id || null;
      var doc = did !== null ? porId('docente', did) : null;
      var ca = doc ? categoriaDe(doc) : null;
      var m = did !== null ? (may[did] || null) : null;
      var clase;
      if (p.estado === 'libre') { clase = 'libre'; } else if (p.estado === 'reservado') { clase = 'reservado'; } else if (m) { clase = 'docente_pod'; } else if (p.tipo_ocupante === 'investigador' || (ca && esCategoriaInvestigador(ca.codigo))) { clase = 'investigador'; } else { clase = 'sin_pod'; }
      var des = [];
      if (p.estado === 'ocupado' && did === null && p.tipo_ocupante === 'docente') { des.push('no_vinculado'); }
      if (clase === 'docente_pod' && m.centro_id !== null && m.centro_id !== x.c.id) { des.push('otro_centro'); }
      if (did !== null && p.estado !== 'libre' && (puestosDocente[did] || 0) > 1) { des.push('varios_puestos'); }
      var uso = usoDespacho[x.d.id];
      return {
        id: p.id, numero: p.numero, estado: p.estado, clase: clase, ocupante: p.ocupante, tipo_ocupante: p.tipo_ocupante,
        docente_id: did, docente_identificador: doc ? doc.identificador : null, docente_nombre: doc ? doc.nombre : null, categoria_codigo: ca ? ca.codigo : null,
        horas: m ? m.horas : 0, titulacion_id: m ? m.titulacion_id : null, titulacion_codigo: m ? m.titulacion_codigo : null,
        centro_mayoria_id: m ? m.centro_id : null, centro_mayoria_codigo: m ? m.centro_codigo : null, desajustes: des,
        despacho_id: x.d.id, despacho_codigo: x.d.codigo, capacidad: x.d.capacidad, tipologia: x.d.tipologia,
        estado_despacho: uso === 0 ? 'libre' : (uso < x.d.capacidad ? 'parcial' : 'completo'), planta_numero: x.pl.numero,
        edificio_id: x.e.id, edificio_codigo: x.e.codigo, edificio_nombre: x.e.nombre, centro_id: x.c.id, centro_codigo: x.c.codigo, centro_nombre: x.c.nombre
      };
    });
    var sinDespacho = [];
    Object.keys(may).forEach(function (k) {
      var id = parseInt(k, 10); var doc = porId('docente', id); var m = may[k];
      if (puestosDocente[id] || !doc) { return; }
      sinDespacho.push({ docente_id: id, identificador: doc.identificador, nombre: doc.nombre, categoria_codigo: categoriaDe(doc).codigo, horas: m.horas,
        titulacion_id: m.titulacion_id, titulacion_codigo: m.titulacion_codigo, centro_id: m.centro_id, centro_codigo: m.centro_codigo });
    });
    sinDespacho.sort(function (a, b) { return strcmp(a.centro_codigo, b.centro_codigo) || strcmp(a.nombre, b.nombre); });
    return { puestos: filas, mayoria: may, sin_despacho: sinDespacho, centros: bd.centro.slice().sort(function (a, b) { return strcmp(a.codigo, b.codigo); }) };
  }
  function filtrosOcupacion(p) {
    var f = {};
    ['centro_id', 'edificio_id', 'titulacion_id'].forEach(function (k) {
      if (p[k] !== undefined && p[k] !== null && p[k] !== '') {
        if (!/^\d+$/.test(String(p[k]))) { var e = {}; e[k] = 'Debe ser un identificador numérico.'; err(422, 'VALIDACION', 'Filtro no válido.', e); }
        f[k] = parseInt(p[k], 10);
      }
    });
    if (p.estado !== undefined && p.estado !== '') {
      if (['libre', 'parcial', 'completo'].indexOf(p.estado) === -1) { err(422, 'VALIDACION', 'Filtro no válido.', { estado: 'Use libre, parcial o completo.' }); }
      f.estado = p.estado;
    }
    if (p.clase !== undefined && p.clase !== '') {
      if (!CLASES[p.clase]) { err(422, 'VALIDACION', 'Filtro no válido.', { clase: 'Use ' + Object.keys(CLASES).join(', ') + '.' }); }
      f.clase = p.clase;
    }
    if (p.desajustes === 'si') { f.desajustes = true; }
    if (p.q !== undefined && String(p.q).trim() !== '') { f.q = dep.pod.normalizar(p.q); }
    return f;
  }
  function puestosFiltrados(datos, f) {
    return datos.puestos.filter(function (x) {
      if (f.centro_id !== undefined && x.centro_id !== f.centro_id) { return false; }
      if (f.edificio_id !== undefined && x.edificio_id !== f.edificio_id) { return false; }
      if (f.titulacion_id !== undefined && x.titulacion_id !== f.titulacion_id) { return false; }
      if (f.estado !== undefined && x.estado_despacho !== f.estado) { return false; }
      if (f.clase !== undefined && x.clase !== f.clase) { return false; }
      if (f.desajustes && !x.desajustes.length) { return false; }
      if (f.q !== undefined && dep.pod.normalizar([x.ocupante, x.docente_identificador, x.despacho_codigo, x.edificio_codigo].map(function (v) { return v === null ? '' : v; }).join(' ')).indexOf(f.q) === -1) { return false; }
      return true;
    });
  }
  function sinDespachoFiltrados(datos, f) {
    if (f.edificio_id !== undefined || f.estado !== undefined || (f.clase !== undefined && f.clase !== 'docente_pod')) { return []; }
    return datos.sin_despacho.filter(function (d) {
      return (f.centro_id === undefined || d.centro_id === f.centro_id) && (f.titulacion_id === undefined || d.titulacion_id === f.titulacion_id) &&
        (f.q === undefined || dep.pod.normalizar(d.nombre + ' ' + d.identificador).indexOf(f.q) !== -1);
    });
  }
  function vacioOcu() { var r = { despachos: 0, puestos: 0, ocupados: 0, con_desajuste: 0 }; Object.keys(CLASES).forEach(function (c) { r[c] = 0; }); return r; }
  function mezclar(a, b) { Object.keys(b).forEach(function (k) { a[k] = b[k]; }); return a; }
  function resumenOcupacion(datos, f, curso) {
    var puestos = puestosFiltrados(datos, f); var sinDesp = sinDespachoFiltrados(datos, f);
    var tot = vacioOcu(), porCentro = {}, porEdificio = {}, desp = { total: {}, centro: {}, edificio: {} };
    var desaj = {}; Object.keys(DESAJUSTES).forEach(function (k) { desaj[k] = 0; });
    puestos.forEach(function (x) {
      var kc = x.centro_id, ke = x.edificio_id;
      if (!porCentro[kc]) { porCentro[kc] = mezclar({ centro_id: kc, codigo: x.centro_codigo, nombre: x.centro_nombre }, vacioOcu()); }
      if (!porEdificio[ke]) { porEdificio[ke] = mezclar({ edificio_id: ke, codigo: x.edificio_codigo, nombre: x.edificio_nombre, centro_id: kc, centro_codigo: x.centro_codigo }, vacioOcu()); }
      [tot, porCentro[kc], porEdificio[ke]].forEach(function (g) {
        g.puestos++; g[x.clase]++; if (x.estado === 'ocupado') { g.ocupados++; } if (x.desajustes.length) { g.con_desajuste++; }
      });
      desp.total[x.despacho_id] = true;
      (desp.centro[kc] = desp.centro[kc] || {})[x.despacho_id] = true;
      (desp.edificio[ke] = desp.edificio[ke] || {})[x.despacho_id] = true;
      x.desajustes.forEach(function (k) { desaj[k]++; });
    });
    tot.despachos = Object.keys(desp.total).length;
    Object.keys(porCentro).forEach(function (k) { porCentro[k].despachos = Object.keys(desp.centro[k]).length; });
    Object.keys(porEdificio).forEach(function (k) { porEdificio[k].despachos = Object.keys(desp.edificio[k]).length; });
    var adscritos = {};
    Object.keys(datos.mayoria).forEach(function (id) {
      var m = datos.mayoria[id];
      if (f.titulacion_id !== undefined && m.titulacion_id !== f.titulacion_id) { return; }
      var k = m.centro_id || 0; adscritos[k] = (adscritos[k] || 0) + 1;
    });
    var sinPorCentro = {};
    sinDesp.forEach(function (s) { var k = s.centro_id || 0; sinPorCentro[k] = (sinPorCentro[k] || 0) + 1; desaj.sin_despacho++; });
    var centrosFiltro = f.edificio_id !== undefined ? Object.keys(porCentro).map(Number) : datos.centros.map(function (c) { return c.id; });
    if (f.centro_id !== undefined) { centrosFiltro = [f.centro_id]; }
    datos.centros.forEach(function (c) {
      var k = c.id;
      if (centrosFiltro.indexOf(k) === -1 || (!porCentro[k] && !adscritos[k])) { return; }
      if (!porCentro[k]) { porCentro[k] = mezclar({ centro_id: k, codigo: c.codigo, nombre: c.nombre }, vacioOcu()); }
      porCentro[k].docentes_pod = adscritos[k] || 0;
      porCentro[k].docentes_sin_despacho = sinPorCentro[k] || 0;
      porCentro[k].balance = porCentro[k].puestos - porCentro[k].docentes_pod;
    });
    var sumaAds = 0; Object.keys(adscritos).forEach(function (k) { sumaAds += adscritos[k]; });
    tot.docentes_pod = f.centro_id !== undefined ? (adscritos[f.centro_id] || 0) : sumaAds;
    tot.docentes_sin_despacho = sinDesp.length;
    tot.docentes_sin_centro = f.centro_id !== undefined ? 0 : (adscritos[0] || 0);
    return {
      curso_academico: curso, totales: tot, desajustes: desaj,
      por_centro: Object.keys(porCentro).map(function (k) { return porCentro[k]; }).sort(function (a, b) { return strcmp(a.codigo, b.codigo); }),
      por_edificio: Object.keys(porEdificio).map(function (k) { return porEdificio[k]; }).sort(function (a, b) { return strcmp(a.centro_codigo + a.codigo, b.centro_codigo + b.codigo); })
    };
  }
  function horasTexto(h) {
    var s = (Math.round(h * 100) / 100).toFixed(2).replace('.', ',');
    var ent = s.split(',')[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return (ent + ',' + s.split(',')[1]).replace(/0+$/, '').replace(/,$/, '');
  }
  function mensajeDesajuste(k, x) {
    var dnd = x.centro_codigo + ' · ' + x.edificio_codigo + ' · ' + x.despacho_codigo + ' (puesto ' + x.numero + ')';
    if (k === 'no_vinculado') { return '«' + x.ocupante + '» ocupa ' + dnd + ' pero no está vinculado a ningún docente del censo.'; }
    if (k === 'otro_centro') { return x.docente_nombre + ' ocupa ' + dnd + ', pero su mayoría docente está en ' + x.centro_mayoria_codigo + ' (' + x.titulacion_codigo + ').'; }
    return x.docente_nombre + ' ocupa ' + dnd + ' y otro puesto más.';
  }
  function listaDesajustes(datos, f, tipo) {
    var r = [];
    puestosFiltrados(datos, f).forEach(function (x) {
      x.desajustes.forEach(function (k) {
        if (tipo !== '' && k !== tipo) { return; }
        r.push({ tipo: k, descripcion: DESAJUSTES[k], mensaje: mensajeDesajuste(k, x), centro_codigo: x.centro_codigo, edificio_codigo: x.edificio_codigo,
          despacho_id: x.despacho_id, despacho_codigo: x.despacho_codigo, puesto_id: x.id, puesto_numero: x.numero, ocupante: x.ocupante,
          docente_id: x.docente_id, docente_identificador: x.docente_identificador });
      });
    });
    if (tipo === '' || tipo === 'sin_despacho') {
      sinDespachoFiltrados(datos, f).forEach(function (s) {
        r.push({ tipo: 'sin_despacho', descripcion: DESAJUSTES.sin_despacho,
          mensaje: s.nombre + ' (' + s.identificador + ') imparte ' + horasTexto(s.horas) + ' h y no tiene despacho' + (s.centro_codigo ? '; su centro de adscripción es ' + s.centro_codigo + '.' : '.'),
          centro_codigo: s.centro_codigo, edificio_codigo: null, despacho_id: null, despacho_codigo: null, puesto_id: null, puesto_numero: null,
          ocupante: null, docente_id: s.docente_id, docente_identificador: s.identificador });
      });
    }
    return r;
  }
  /** Vincula ocupantes con el censo por nombre o identificador (coincidencia única). */
  function vincularOcupantes() {
    var indice = {};
    bd.docente.forEach(function (d) {
      [d.nombre, d.identificador].forEach(function (t) { var k = dep.pod.normalizar(t); (indice[k] = indice[k] || {})[d.id] = true; });
    });
    var pend = bd.puesto.filter(function (pu) { return !pu.docente_id && pu.estado !== 'libre' && pu.ocupante !== null && pu.ocupante !== undefined; })
      .sort(function (a, b) { return a.id - b.id; });
    var vinc = 0, sin = [], amb = [];
    pend.forEach(function (pu) {
      var ids = Object.keys(indice[dep.pod.normalizar(pu.ocupante)] || {});
      var dc = porId('despacho', pu.despacho_id).codigo;
      if (ids.length === 1) { pu.docente_id = parseInt(ids[0], 10); vinc++; } else if (ids.length > 1) { amb.push({ puesto_id: pu.id, ocupante: pu.ocupante, despacho_codigo: dc }); } else { sin.push({ puesto_id: pu.id, ocupante: pu.ocupante, tipo_ocupante: pu.tipo_ocupante, despacho_codigo: dc }); }
    });
    return { revisados: pend.length, vinculados: vinc, ambiguos: amb, sin_coincidencia: sin };
  }
  function sinOrden(r) { r.cuerpo.datos.forEach(function (x) { delete x._orden; }); return r; }
  function ocupacion(accion, p) {
    if (accion === 'VINCULAR') { var v = vincularOcupantes(); guardar(); return ok(v, 200, 'VINCULAR_OK'); }
    var curso = cursoDe(p);
    var datos = ocupacionDatos(curso);
    if (accion === 'RESUMEN') {
      var r = resumenOcupacion(datos, filtrosOcupacion(p), curso);
      r.clases = copia(CLASES); r.tipos_desajuste = copia(DESAJUSTES);
      return ok(r, 200, 'RESUMEN_OK');
    }
    if (accion === 'PUESTOS') {
      var lp = copia(puestosFiltrados(datos, filtrosOcupacion(p))); lp.forEach(function (x, i) { x._orden = i; });
      var cl = Object.keys(CLASES);
      return sinOrden(paginarLista(lp, p, {
        ubicacion: function (x) { return x._orden; }, ocupante: function (x) { return String(x.ocupante === null ? '' : x.ocupante); },
        clase: function (x) { return cl.indexOf(x.clase); }, horas: function (x) { return x.horas; }
      }, 'PUESTOS_OK'));
    }
    if (accion === 'DESPACHOS') {
      var pd = {}, orden = [];
      puestosFiltrados(datos, filtrosOcupacion(p)).forEach(function (x) {
        var k = x.despacho_id;
        if (!pd[k]) {
          pd[k] = { id: k, codigo: x.despacho_codigo, capacidad: x.capacidad, tipologia: x.tipologia, estado: x.estado_despacho, planta_numero: x.planta_numero,
            edificio_id: x.edificio_id, edificio_codigo: x.edificio_codigo, centro_id: x.centro_id, centro_codigo: x.centro_codigo,
            puestos: 0, docente_pod: 0, investigador: 0, sin_pod: 0, reservado: 0, libre: 0, desajustes: 0, ocupantes: [], _orden: orden.length };
          orden.push(k);
        }
        var d = pd[k];
        d.puestos++; d[x.clase]++; d.desajustes += x.desajustes.length;
        if (x.ocupante !== null && x.estado !== 'libre') { d.ocupantes.push({ numero: x.numero, nombre: x.ocupante, clase: x.clase, desajustes: x.desajustes.slice() }); }
      });
      return sinOrden(paginarLista(orden.map(function (k) { return pd[k]; }), p, {
        ubicacion: function (d) { return d._orden; }, libres: function (d) { return d.libre; }, desajustes: function (d) { return d.desajustes; }
      }, 'DESPACHOS_OK'));
    }
    // DESAJUSTES
    var tipo = String(p.tipo || '');
    if (tipo !== '' && !DESAJUSTES[tipo]) { err(422, 'VALIDACION', 'Filtro no válido.', { tipo: 'Use ' + Object.keys(DESAJUSTES).join(', ') + '.' }); }
    var ld = listaDesajustes(datos, filtrosOcupacion(p), tipo); ld.forEach(function (x, i) { x._orden = i; });
    return sinOrden(paginarLista(ld, p, { ubicacion: function (x) { return x._orden; }, tipo: function (x) { return x.tipo; } }, 'DESAJUSTES_OK'));
  }

  // ---------------------------------------------------------------- vínculo del puesto (PuestoControlador)
  /** Antes de validar: el vínculo se pierde si cambia el ocupante; con docente se toma su nombre y tipo. */
  function prepararPuesto(entrada, actual, enviado) {
    var tiene = function (k) { return Object.prototype.hasOwnProperty.call(enviado, k); };
    if (actual && !tiene('docente_id') && enviado.ocupante !== undefined && enviado.ocupante !== null &&
        dep.pod.normalizar(enviado.ocupante) !== dep.pod.normalizar(actual.ocupante)) {
      entrada.docente_id = null;
    }
    var did = entrada.docente_id;
    if (did !== null && did !== undefined && did !== '' && /^\d+$/.test(String(did)) && entrada.estado !== 'libre') {
      var doc = porId('docente', parseInt(did, 10));
      if (doc) {
        entrada.ocupante = doc.nombre;
        if (!tiene('tipo_ocupante') || entrada.tipo_ocupante === null || entrada.tipo_ocupante === '' || entrada.tipo_ocupante === undefined) {
          entrada.tipo_ocupante = esCategoriaInvestigador(categoriaDe(doc).codigo) ? 'investigador' : 'docente';
        }
      }
    }
  }

  // ================================================================ E4: asignación de despachos y escenarios
  // Mismo motor que backend (js/asignacion.js ≡ nucleo/Asignacion.php) y mismos escenarios (Escenarios.php).
  var ASIGNACION_CFG = {
    asignacion: {
      prioridad: dep.asignacion.PRIORIDAD_DEFECTO, categorias_invitado: ['VIS'], politica: 'titulacion', departamentos_aparte: [],
      centro_departamento: {}, mantener_puestos: true, max_escenarios: 20
    },
    ocupacion: OCUPACION_CFG
  };
  function reglasAsig() { return dep.asignacion.reglas(ASIGNACION_CFG); }

  function entradaAsig(curso) {
    var rg = reglasAsig();
    var may = mayoriaDelCurso(curso);
    var centros = {}, centrosInfo = {};
    bd.centro.slice().sort(function (a, b) { return strcmp(a.codigo, b.codigo); }).forEach(function (c) {
      centros[c.id] = c.codigo; centrosInfo[c.id] = { id: c.id, codigo: c.codigo, nombre: c.nombre };
    });
    var puestos = [], actuales = {};
    bd.puesto.slice().sort(function (a, b) { return a.id - b.id; }).forEach(function (pu) {
      var d = porId('despacho', pu.despacho_id); var pl = porId('planta', d.planta_id); var e = porId('edificio', pl.edificio_id);
      var did = pu.docente_id || null;
      puestos.push({ id: pu.id, despacho_id: d.id, despacho_codigo: d.codigo, capacidad: d.capacidad, centro_id: e.centro_id, edificio_id: e.id,
        edificio_codigo: e.codigo, planta_numero: pl.numero, numero: pu.numero, estado: pu.estado, docente_id: did,
        ocupante: pu.ocupante === undefined ? null : pu.ocupante });
      if (did !== null && pu.estado !== 'libre') { (actuales[did] = actuales[did] || []).push(pu.id); }
    });
    var docentes = [];
    bd.docente.slice().sort(function (a, b) { return a.id - b.id; }).forEach(function (x) {
      var m = may[x.id] || null; var ca = categoriaDe(x);
      if (m === null && rg.categorias_investigador.indexOf(String(ca.codigo).toUpperCase()) === -1) { return; }
      var dp = porId('departamento', x.departamento_id);
      docentes.push({ id: x.id, identificador: x.identificador, nombre: x.nombre, categoria: ca.codigo, departamento_id: x.departamento_id,
        departamento_codigo: dp.codigo, departamento_nombre: dp.nombre, horas: m ? m.horas : 0, centro_mayoria_id: m ? m.centro_id : null,
        titulacion_codigo: m ? m.titulacion_codigo : null, tutorias: x.tutorias === undefined ? true : !!x.tutorias, puestos_actuales: actuales[x.id] || [] });
    });
    return { docentes: docentes, puestos: puestos, centros: centros, centros_info: centrosInfo };
  }
  function huellaAsig(e, rg) {
    var l = { d: e.docentes.map(function (d) { return [d.id, d.categoria, d.departamento_id, Math.round(d.horas * 100), d.centro_mayoria_id, d.titulacion_codigo, d.tutorias, d.puestos_actuales]; }),
      p: e.puestos.map(function (p) { return [p.id, p.despacho_id, p.capacidad, p.centro_id, p.numero, p.estado, p.docente_id]; }), c: e.centros, r: rg };
    var s = JSON.stringify(l), h1 = 5381, h2 = 52711;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); h1 = (h1 * 33) ^ c; h2 = (h2 * 33) ^ c; h1 |= 0; h2 |= 0; }
    return (h1 >>> 0).toString(16) + (h2 >>> 0).toString(16) + s.length.toString(16);
  }
  function parametrosAsig(p) {
    var rg = reglasAsig();
    var politica = String(p.politica === undefined ? rg.politica_defecto : p.politica);
    if (!dep.asignacion.POLITICAS[politica]) { err(422, 'VALIDACION', 'Política no válida.', { politica: 'Use titulacion o departamento.' }); }
    var aparte = Object.prototype.hasOwnProperty.call(p, 'departamentos_aparte') ? p.departamentos_aparte : rg.departamentos_aparte;
    if (typeof aparte === 'string') { aparte = aparte.trim() === '' ? [] : aparte.split(','); }
    var codigos = {};
    (aparte || []).forEach(function (x) {
      x = String(x).trim();
      if (x === '') { return; }
      var d = null;
      bd.departamento.forEach(function (dp) { if (String(dp.id) === x || dp.codigo.toUpperCase() === x.toUpperCase()) { d = d || dp; } });
      if (!d) { err(422, 'VALIDACION', 'Departamento no válido.', { departamentos_aparte: 'No existe el departamento «' + x + '».' }); }
      codigos[d.codigo.toUpperCase()] = d.codigo;
    });
    var lista = Object.keys(codigos).sort(strcmp).map(function (k) { return codigos[k]; });
    var mantener = rg.mantener;
    if (Object.prototype.hasOwnProperty.call(p, 'mantener')) {
      mantener = typeof p.mantener === 'boolean' ? p.mantener : ['no', '0', 'false', ''].indexOf(String(p.mantener).trim().toLowerCase()) === -1;
    }
    return { politica: politica, departamentos_aparte: politica === 'departamento' ? [] : lista, mantener: mantener };
  }
  function ahoraSql() {
    var d = new Date(); function z(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()) + ':' + z(d.getSeconds());
  }
  function cabeceraEsc(f, huellaActual) {
    return { id: f.id, nombre: f.nombre, notas: f.notas, curso_academico: f.curso_academico, politica: f.politica, parametros: copia(f.parametros),
      conservado: !!f.conservado, creado: f.creado, usuario: USUARIO_DEMO.nombre, desactualizado: huellaActual !== null && huellaActual !== f.huella,
      resumen: copia(f.resumen) };
  }
  function podarEsc() {
    var max = reglasAsig().max_escenarios;
    var noCons = bd.escenario.filter(function (e) { return !e.conservado; }).sort(function (a, b) { return b.id - a.id; });
    var sobran = noCons.slice(max).map(function (e) { return e.id; });
    bd.escenario = bd.escenario.filter(function (e) { return sobran.indexOf(e.id) === -1; });
  }
  function buscarEsc(id) {
    var f = null; bd.escenario.forEach(function (e) { if (e.id === id) { f = e; } });
    if (!f) { err(404, 'NO_ENCONTRADO', 'El escenario con id ' + id + ' no existe.'); }
    return f;
  }
  function reglasPublicasAsig(r) {
    return {
      prioridad: r.niveles.map(function (n, i) { return { nivel: i, nombre: n.nombre, categorias: n.categorias.slice() }; }),
      categorias_invitado: r.categorias_invitado.slice(), categorias_investigador: r.categorias_investigador.slice(),
      politicas: Object.keys(dep.asignacion.POLITICAS).map(function (k) { return { politica: k, descripcion: dep.asignacion.POLITICAS[k] }; }),
      politica_defecto: r.politica_defecto, departamentos_aparte_defecto: r.departamentos_aparte.slice(), mantener_defecto: r.mantener,
      max_escenarios: r.max_escenarios, estados: copia(dep.asignacion.ESTADOS), cambios: copia(dep.asignacion.CAMBIOS)
    };
  }
  function asignacion(accion, p) {
    var rg = reglasAsig();
    var curso = cursoDe(p);
    if (accion === 'REGLAS') {
      var e = entradaAsig(curso);
      var cd = dep.asignacion.centrosDepartamento(e.docentes, e.centros, rg);
      var deps = bd.departamento.slice().sort(function (a, b) { return strcmp(dep.pod.normalizar(a.nombre), dep.pod.normalizar(b.nombre)) || a.id - b.id; }).map(function (d) {
        var c = cd[d.id] === undefined ? null : cd[d.id];
        return { id: d.id, codigo: d.codigo, nombre: d.nombre, docentes: donde('docente', function (x) { return x.departamento_id === d.id; }).length,
          centro_id: c, centro_codigo: c === null ? null : e.centros[c], centro_fijado: rg.centro_departamento[d.codigo.toUpperCase()] !== undefined };
      });
      var r = reglasPublicasAsig(rg); r.curso_academico = curso; r.departamentos = deps;
      return ok(r, 200, 'REGLAS_OK');
    }
    // CALCULAR
    var param = parametrosAsig(p);
    var nombre = p.nombre === undefined || p.nombre === null ? null : String(p.nombre).trim();
    if (nombre !== null && nombre.length > 120) { err(422, 'VALIDACION', 'Nombre demasiado largo.', { nombre: 'Como máximo 120 caracteres.' }); }
    var en = entradaAsig(curso);
    var res = dep.asignacion.calcular(en, param, rg);
    var foto = dep.asignacion.fotografia(en, res, param, rg);
    var huella = huellaAsig(en, rg);
    if (!nombre) { nombre = dep.asignacion.nombrePorDefecto(param); }
    bd.seq.escenario = (bd.seq.escenario || 0) + 1;
    var f = { id: bd.seq.escenario, nombre: nombre.slice(0, 120), notas: null, curso_academico: curso, politica: param.politica, parametros: param,
      huella: huella, resumen: foto.resumen, resultado: { docentes: foto.docentes, despachos: foto.despachos, centros_departamento: foto.centros_departamento },
      conservado: false, usuario_id: USUARIO_DEMO.id, creado: ahoraSql() };
    bd.escenario.push(f);
    podarEsc();
    guardar();
    return ok(cabeceraEsc(f, huella), 201, 'CALCULAR_OK');
  }
  function escenario(accion, p) {
    var huellas = {};
    function huellaCurso(c) { if (huellas[c] === undefined) { huellas[c] = huellaAsig(entradaAsig(c), reglasAsig()); } return huellas[c]; }
    function idEsc() {
      if (!/^\d+$/.test(String(p.id === undefined ? '' : p.id)) || parseInt(p.id, 10) < 1) { err(422, 'VALIDACION', 'Identificador no válido.', { id: 'Debe ser un entero positivo.' }); }
      return parseInt(p.id, 10);
    }
    function entero(k) {
      if (p[k] === undefined || p[k] === null || p[k] === '') { return null; }
      if (!/^\d+$/.test(String(p[k]))) { var e = {}; e[k] = 'Debe ser un identificador numérico.'; err(422, 'VALIDACION', 'Filtro no válido.', e); }
      return parseInt(p[k], 10);
    }
    if (accion === 'SEARCH' || accion === 'SEARCH_BY') {
      var q = accion === 'SEARCH' ? {} : p;
      var pag = {}; ['pagina', 'tam_pagina', 'orden', 'dir'].forEach(function (k) { if (p[k] !== undefined) { pag[k] = p[k]; } });
      var curso = q.curso_academico ? cursoDe(q) : null;
      if (q.politica && !dep.asignacion.POLITICAS[q.politica]) { err(422, 'VALIDACION', 'Filtro no válido.', { politica: 'Use titulacion o departamento.' }); }
      var txt = String(q.q || '').trim().toLowerCase();
      var lista = bd.escenario.slice().sort(function (a, b) { return b.id - a.id; }).filter(function (e) {
        return (curso === null || e.curso_academico === curso) && (!q.politica || e.politica === q.politica) &&
          (!q.conservado || (q.conservado === 'si') === !!e.conservado) && (txt === '' || e.nombre.toLowerCase().indexOf(txt) !== -1);
      }).map(function (e) { return cabeceraEsc(e, huellaCurso(e.curso_academico)); });
      return paginarLista(lista, accion === 'SEARCH' ? pag : p, {
        reciente: function (x) { return -x.id; }, nombre: function (x) { return x.nombre; }, asignados: function (x) { return x.resumen.totales.asignados; }
      }, accion + '_OK');
    }
    // ------------------------------------------------ E5: comparador y exportación
    function cargarEsc(id) {
      var e = buscarEsc(id);
      return { cabecera: cabeceraEsc(e, huellaCurso(e.curso_academico)), resultado: copia(e.resultado) };
    }
    function idsEsc() {
      var v = p.ids === undefined || p.ids === null ? '' : p.ids;
      var lista = Array.isArray(v) ? v : String(v).trim().split(/\s*,\s*/).filter(function (x) { return x !== ''; });
      var ids = [];
      lista.forEach(function (x) {
        if (!/^\d+$/.test(String(x).trim()) || parseInt(x, 10) < 1) {
          err(422, 'VALIDACION', 'Identificadores no válidos.', { ids: 'Use identificadores numéricos separados por comas.' });
        }
        if (ids.indexOf(parseInt(x, 10)) === -1) { ids.push(parseInt(x, 10)); }
      });
      var C = dep.comparador;
      if (ids.length < C.MIN_ESCENARIOS || ids.length > C.MAX_ESCENARIOS) {
        var rango = 'Entre ' + C.MIN_ESCENARIOS + ' y ' + C.MAX_ESCENARIOS + ' escenarios distintos.';
        err(422, 'VALIDACION', 'Elija entre ' + C.MIN_ESCENARIOS + ' y ' + C.MAX_ESCENARIOS + ' escenarios distintos.', { ids: rango });
      }
      return ids.map(cargarEsc);
    }
    if (accion === 'COMPARAR') { return ok(dep.comparador.comparar(idsEsc()), 200, 'COMPARAR_OK'); }
    if (accion === 'COMPARAR_DOCENTES') {
      var cd = dep.comparador.docentes(idsEsc());
      var solo = p.solo_distintos !== 'no';
      var qc = String(p.q || '').trim() === '' ? '' : dep.pod.normalizar(p.q);
      return paginarLista(cd.filter(function (d) {
        return (!solo || d.distinto) && (qc === '' || dep.pod.normalizar(d.nombre + ' ' + d.identificador + ' ' + d.departamento_nombre).indexOf(qc) !== -1);
      }), p, { orden: function (d) { return d.orden; }, nombre: function (d) { return d.nombre; } }, 'COMPARAR_DOCENTES_OK');
    }
    if (accion === 'EXPORTAR') {
      var formato = String(p.formato || 'csv');
      if (formato !== 'csv' && formato !== 'pdf') { err(422, 'VALIDACION', 'Formato no válido.', { formato: 'Use csv o pdf.' }); }
      var C2 = dep.comparador, titulo, datosX, secc, nom;
      if (p.ids !== undefined && p.ids !== null && p.ids !== '') {
        var escs = idsEsc(), cmp = C2.comparar(escs);
        titulo = 'Comparación de escenarios'; datosX = C2.datosComparacion(cmp); secc = C2.seccionesComparacion(cmp, C2.docentes(escs));
        nom = 'comparacion_' + cmp.escenarios.map(function (x) { return x.id; }).join('-');
      } else {
        var ex = cargarEsc(idEsc());
        titulo = 'Escenario de asignación'; datosX = C2.datosEscenario(ex.cabecera);
        secc = C2.seccionesEscenario(ex.cabecera, C2.tablas(ex.cabecera.resumen, ex.resultado.despachos), ex.resultado.docentes);
        nom = 'escenario_' + ex.cabecera.id;
      }
      // En el modo demo no hay PDF: se devuelve el mismo informe en HTML para imprimirlo (o guardarlo como PDF) desde el navegador
      if (formato === 'pdf') {
        return { estado: 200, archivo: { nombre: nom + '.html', tipo: 'text/html; charset=utf-8', imprimir: true,
          contenido: C2.informeHtml(titulo, datosX, secc, 'Generado el ' + ahoraSql() + ' · PODSpace ' + VERSION + ' (modo demo)') } };
      }
      return { estado: 200, archivo: { nombre: nom + '.csv', tipo: 'text/csv; charset=utf-8', contenido: C2.csv(titulo, datosX, secc) } };
    }

    var f = buscarEsc(idEsc());
    if (accion === 'TABLAS') {
      var te = cargarEsc(f.id);
      var tt = dep.comparador.tablas(te.cabecera.resumen, te.resultado.despachos);
      return ok({ escenario: { id: f.id, nombre: f.nombre }, por_centro: tt.por_centro, total: tt.total, por_edificio: tt.por_edificio, sin_centro: tt.sin_centro },
        200, 'TABLAS_OK');
    }
    if (accion === 'SHOWCURRENT') {
      var c = cabeceraEsc(f, huellaCurso(f.curso_academico));
      c.centros_departamento = copia(f.resultado.centros_departamento);
      c.reglas = reglasPublicasAsig(reglasAsig());
      return ok(c, 200, 'SHOWCURRENT_OK');
    }
    if (accion === 'DOCENTES') {
      var estado = String(p.estado || ''), cambio = String(p.cambio || '');
      if (estado !== '' && !dep.asignacion.ESTADOS[estado]) { err(422, 'VALIDACION', 'Filtro no válido.', { estado: 'Use ' + Object.keys(dep.asignacion.ESTADOS).join(', ') + '.' }); }
      if (cambio !== '' && !dep.asignacion.CAMBIOS[cambio]) { err(422, 'VALIDACION', 'Filtro no válido.', { cambio: 'Use ' + Object.keys(dep.asignacion.CAMBIOS).join(', ') + '.' }); }
      var centro = entero('centro_id'), depto = entero('departamento_id'), nivel = entero('nivel');
      var qq = String(p.q || '').trim() === '' ? '' : dep.pod.normalizar(p.q);
      var ld = copia(f.resultado.docentes).filter(function (d) {
        return (estado === '' || d.estado === estado) && (cambio === '' || d.cambio === cambio) && (centro === null || d.zona_centro_id === centro) &&
          (depto === null || d.departamento_id === depto) && (nivel === null || d.nivel === nivel) &&
          (qq === '' || dep.pod.normalizar(d.nombre + ' ' + d.identificador + ' ' + d.departamento_nombre).indexOf(qq) !== -1);
      });
      var est = Object.keys(dep.asignacion.ESTADOS);
      return paginarLista(ld, p, {
        orden: function (d) { return d.orden; }, nombre: function (d) { return d.nombre; },
        estado: function (d) { return est.indexOf(d.estado); }, centro: function (d) { return String(d.zona_centro_codigo === null ? '' : d.zona_centro_codigo); }
      }, 'DOCENTES_OK');
    }
    if (accion === 'DESPACHOS') {
      var ce = entero('centro_id'), ed = entero('edificio_id'), libres = p.con_libres === 'si';
      var q2 = String(p.q || '').trim() === '' ? '' : dep.pod.normalizar(p.q);
      var lp = copia(f.resultado.despachos).filter(function (d) {
        if ((ce !== null && d.centro_id !== ce) || (ed !== null && d.edificio_id !== ed) || (libres && !d.libres)) { return false; }
        if (q2 === '') { return true; }
        var t = d.codigo + ' ' + d.edificio_codigo;
        d.puestos.forEach(function (pu) { t += ' ' + (pu.ocupante === null ? '' : pu.ocupante); });
        return dep.pod.normalizar(t).indexOf(q2) !== -1;
      });
      lp.forEach(function (d, i) { d._orden = i; });
      return sinOrden(paginarLista(lp, p, {
        ubicacion: function (d) { return d._orden; }, libres: function (d) { return d.libres; }, asignados: function (d) { return d.asignados; }
      }, 'DESPACHOS_OK'));
    }
    if (accion === 'EDIT') {
      var errores = {};
      if (Object.prototype.hasOwnProperty.call(p, 'nombre')) {
        var n = String(p.nombre === null ? '' : p.nombre).trim();
        if (n === '' || n.length > 120) { errores.nombre = 'Obligatorio, como máximo 120 caracteres.'; }
      }
      if (Object.prototype.hasOwnProperty.call(p, 'notas') && String(p.notas === null ? '' : p.notas).trim().length > 500) { errores.notas = 'Como máximo 500 caracteres.'; }
      if (Object.keys(errores).length) { err(422, 'VALIDACION', 'Datos no válidos.', errores); }
      if (Object.prototype.hasOwnProperty.call(p, 'nombre')) { f.nombre = String(p.nombre).trim(); }
      if (Object.prototype.hasOwnProperty.call(p, 'notas')) { var nt = String(p.notas === null ? '' : p.notas).trim(); f.notas = nt === '' ? null : nt; }
      if (Object.prototype.hasOwnProperty.call(p, 'conservado')) {
        f.conservado = typeof p.conservado === 'boolean' ? p.conservado : ['si', '1', 'true'].indexOf(String(p.conservado)) !== -1;
      }
      podarEsc();
      guardar();
      return ok(cabeceraEsc(buscarEsc(f.id), huellaCurso(f.curso_academico)), 200, 'EDIT_OK');
    }
    // DELETE
    bd.escenario = bd.escenario.filter(function (e) { return e.id !== f.id; });
    guardar();
    return ok({ id: f.id }, 200, 'DELETE_OK');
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
    if (nombre === 'docente' && (datos.tutorias === null || datos.tutorias === undefined)) {
      datos.tutorias = actual && actual.tutorias !== undefined ? actual.tutorias : 1;   // como DocenteControlador (E4)
    }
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
        var entrada = copia(p);
        if (nombre === 'puesto') { prepararPuesto(entrada, null, p); }
        datos = validarDatos(nombre, entrada, null);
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
        if (nombre === 'puesto') { prepararPuesto(mezcla, actual, p); }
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
        if (nombre === 'docente') { bd.puesto.forEach(function (pu) { if (pu.docente_id === id) { pu.docente_id = null; } }); }   // ON DELETE SET NULL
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
    docente: ACCIONES_CRUD, docencia: ACCIONES_CRUD, departamento: ACCIONES_CRUD, categoria: ACCIONES_CRUD, titulacion: ACCIONES_CRUD, asignatura: ACCIONES_CRUD,
    mayoria: ['SEARCH', 'SEARCH_BY', 'SHOWCURRENT', 'CENTROS', 'REGLAS'], ocupacion: ['RESUMEN', 'DESPACHOS', 'PUESTOS', 'DESAJUSTES', 'VINCULAR'],
    asignacion: ['REGLAS', 'CALCULAR'], escenario: ['SEARCH', 'SEARCH_BY', 'SHOWCURRENT', 'DOCENTES', 'DESPACHOS', 'EDIT', 'DELETE', 'TABLAS', 'COMPARAR', 'COMPARAR_DOCENTES', 'EXPORTAR']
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
      if (controlador === 'sistema') { return ok({ aplicacion: 'PODSpace', entrega: 'E5', version: VERSION, esquema: 4, demo: true }, 200, 'PING_OK'); }
      if (controlador === 'censo') {
        return accion === 'RESUMEN' ? resumenCenso(params) : ok({ cursos: cursos(), curso_defecto: cursoPorDefecto() }, 200, 'CURSOS_OK');
      }
      if (controlador === 'importacion') { return importacion(accion, params); }
      if (controlador === 'mayoria') { return mayoria(accion, params); }
      if (controlador === 'ocupacion') { return ocupacion(accion, params); }
      if (controlador === 'asignacion') { return asignacion(accion, params); }
      if (controlador === 'escenario') { return escenario(accion, params); }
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
          .map(function (p) { return { id: p.id, numero: p.numero, estado: p.estado, ocupante: p.ocupante, tipo_ocupante: p.tipo_ocupante, docente_id: p.docente_id || null }; });
        var info = {};
        ocupacionDatos(cursoDe(params)).puestos.forEach(function (x) { if (x.despacho_id === d.id) { info[x.id] = x; } });
        puestos.forEach(function (pu) {
          var x = info[pu.id];
          ['clase', 'docente_identificador', 'horas', 'titulacion_codigo', 'centro_mayoria_codigo', 'desajustes'].forEach(function (k) { pu[k] = x ? x[k] : null; });
        });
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
