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
    ? { validacion: require('../validacion.js'), paginacion: require('../paginacion.js'), datos: require('./datos_demo.js') }
    : { validacion: raiz.PS.validacion, paginacion: raiz.PS.paginacion, datos: raiz.PS.DATOS_DEMO };
  var modulo = fabrica(dep, raiz);
  if (esNode) { module.exports = modulo; }
  raiz.PS = raiz.PS || {};
  raiz.PS.servidorMock = modulo;
})(typeof window !== 'undefined' ? window : globalThis, function (dep, raiz) {
  'use strict';

  var CLAVE_ALMACEN = 'podspace-demo-v1';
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
  var OPCIONES_VALIDACION = {
    capacidadMaxima: CATALOGOS.capacidad_maxima,
    tipologias: CATALOGOS.tipologias.map(function (t) { return t.valor; }),
    tiposOcupante: CATALOGOS.tipos_ocupante.map(function (t) { return t.valor; })
  };

  var bd = null;

  // ------------------------------------------------------------ almacén
  function semilla() {
    var s = { centro: [], edificio: [], planta: [], despacho: [], puesto: [], tokens: [], seq: {} };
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
    return s;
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
    despacho: ACCIONES_CRUD.concat(['OCUPACION']), puesto: ACCIONES_CRUD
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
      if (controlador === 'sistema') { return ok({ aplicacion: 'PODSpace', entrega: 'E1', version: '1.0.0', esquema: 1, demo: true }, 200, 'PING_OK'); }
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
