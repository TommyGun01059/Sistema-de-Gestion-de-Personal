/*
 * PODSpace · Motor de asignación de despachos (E4) en el navegador
 *
 * Réplica exacta de backend/nucleo/Asignacion.php (calcular, reglas,
 * centrosDepartamento) y de Escenarios::fotografia/resumen, para el modo demo.
 * Mismas reglas, mismo orden, mismos resultados.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module !== 'undefined' && module.exports) { module.exports = modulo; }
  raiz.PS = raiz.PS || {};
  raiz.PS.asignacion = modulo;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var POLITICAS = {
    titulacion: 'Por titulación (centro de la mayoría docente)',
    departamento: 'Por departamento (centro del departamento)'
  };
  var ESTADOS = { asignado: 'Asignado', sin_plaza: 'Sin plaza en su centro', excluido: 'Excluido (invitado sin tutorías)' };
  var CAMBIOS = {
    mantiene: 'Mantiene su puesto', cambia: 'Cambia de puesto', nuevo: 'Puesto nuevo (no tenía)',
    pierde: 'Pierde su puesto', sin_cambio: 'Sigue sin puesto'
  };
  var PRIORIDAD_DEFECTO = [
    { nombre: 'Catedráticos', categorias: ['CU', 'CEU'] },
    { nombre: 'Titulares', categorias: ['TU', 'TEU'] },
    { nombre: 'Resto del profesorado', categorias: ['PCD', 'PAD', 'PI', 'PAS', 'VIS'] },
    { nombre: 'Investigadores', categorias: ['INV'] }
  ];

  function unicosMay(l) {
    var r = [];
    (l || []).forEach(function (x) { x = String(x).toUpperCase(); if (r.indexOf(x) === -1) { r.push(x); } });
    return r;
  }
  function strcmp(a, b) { a = String(a === null || a === undefined ? '' : a); b = String(b === null || b === undefined ? '' : b); return a < b ? -1 : a > b ? 1 : 0; }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  /** config: { asignacion: {...}, ocupacion: {...} } (mismas claves que config.php) */
  function reglas(config) {
    var a = (config && config.asignacion) || {};
    var niveles = (a.prioridad || PRIORIDAD_DEFECTO).map(function (n, i) {
      return { nombre: String(n.nombre || ('Nivel ' + (i + 1))), categorias: unicosMay(n.categorias) };
    });
    var cd = {};
    Object.keys(a.centro_departamento || {}).forEach(function (k) { cd[k.toUpperCase()] = String(a.centro_departamento[k]); });
    return {
      niveles: niveles,
      categorias_invitado: unicosMay(a.categorias_invitado || ['VIS']),
      categorias_investigador: unicosMay(((config && config.ocupacion) || {}).categorias_investigador || ['INV']),
      politica_defecto: POLITICAS[a.politica] ? a.politica : 'titulacion',
      departamentos_aparte: unicosMay(a.departamentos_aparte || []),
      mantener: a.mantener_puestos === undefined ? true : !!a.mantener_puestos,
      centro_departamento: cd,
      max_escenarios: Math.max(1, parseInt(a.max_escenarios === undefined ? 20 : a.max_escenarios, 10) || 1)
    };
  }

  function nivel(rg, categoria) {
    for (var i = 0; i < rg.niveles.length; i++) {
      if (rg.niveles[i].categorias.indexOf(String(categoria).toUpperCase()) !== -1) { return i; }
    }
    return rg.niveles.length;
  }

  /** centros: { centro_id: codigo } → { departamento_id: centro_id|null } */
  function centrosDepartamento(docentes, centros, rg) {
    var porCodigo = {};
    Object.keys(centros).forEach(function (id) { porCodigo[String(centros[id])] = parseInt(id, 10); });
    var cuenta = {}, codigosDep = {};
    docentes.forEach(function (d) {
      var dep = d.departamento_id;
      codigosDep[dep] = String(d.departamento_codigo).toUpperCase();
      if (d.centro_mayoria_id === null) { return; }
      var c = d.centro_mayoria_id;
      cuenta[dep] = cuenta[dep] || {};
      if (!cuenta[dep][c]) { cuenta[dep][c] = [0, 0]; }
      cuenta[dep][c][0]++;
      cuenta[dep][c][1] += Math.round(d.horas * 100);
    });
    var r = {};
    Object.keys(codigosDep).map(Number).sort(function (a, b) { return a - b; }).forEach(function (dep) {
      var codigo = codigosDep[dep];
      if (rg.centro_departamento[codigo] !== undefined && porCodigo[rg.centro_departamento[codigo]] !== undefined) {
        r[dep] = porCodigo[rg.centro_departamento[codigo]];
        return;
      }
      var mejor = null;
      // El criterio (docentes, horas, código) es un orden total: el recorrido no influye
      Object.keys(cuenta[dep] || {}).map(Number).forEach(function (c) {
        var v = cuenta[dep][c];
        if (mejor === null || v[0] > mejor[1] || (v[0] === mejor[1] && (v[1] > mejor[2] || (v[1] === mejor[2] && strcmp(centros[c], centros[mejor[0]]) < 0)))) {
          mejor = [c, v[0], v[1]];
        }
      });
      r[dep] = mejor ? mejor[0] : null;
    });
    return r;
  }
  /**
   * entrada: { docentes: [...], puestos: [...], centros: {id: codigo} } (mismo formato que PHP)
   * param:   { politica, departamentos_aparte: [codigos], mantener }
   */
  function calcular(entrada, param, rg) {
    var politica = param.politica;
    var aparte = param.departamentos_aparte.map(function (x) { return String(x).toUpperCase(); });
    var mantener = !!param.mantener;
    var centros = entrada.centros;
    var centroDep = centrosDepartamento(entrada.docentes, centros, rg);

    var docentes = entrada.docentes.map(function (d0) {
      var d = {};
      Object.keys(d0).forEach(function (k) { d[k] = d0[k]; });
      d.nivel = nivel(rg, d.categoria);
      d._cent = Math.round(d.horas * 100);
      d.excluido = rg.categorias_invitado.indexOf(String(d.categoria).toUpperCase()) !== -1 && !d.tutorias;
      d.puestos_actuales = d0.puestos_actuales.slice().sort(function (a, b) { return a - b; });
      return d;
    });
    docentes.sort(function (a, b) { return cmp(a.nivel, b.nivel) || cmp(b._cent, a._cent) || strcmp(a.identificador, b.identificador); });
    var enAlcance = {};
    docentes.forEach(function (d) { enAlcance[d.id] = true; });

    var puestos = entrada.puestos.slice().sort(function (a, b) {
      return strcmp(a.edificio_codigo, b.edificio_codigo) || cmp(a.planta_numero, b.planta_numero) ||
        strcmp(a.despacho_codigo, b.despacho_codigo) || cmp(a.despacho_id, b.despacho_id) || cmp(a.numero, b.numero);
    });
    var porDespacho = {}, ordenDesp = [];
    puestos.forEach(function (p) {
      if (!porDespacho[p.despacho_id]) { porDespacho[p.despacho_id] = []; ordenDesp.push(p.despacho_id); }
      porDespacho[p.despacho_id].push(p);
    });
    var bolsaLista = [], fijos = [], fijosSet = {};
    ordenDesp.forEach(function (dId) {
      var lista = porDespacho[dId], fijo = 0, libres = [];
      lista.forEach(function (p) {
        var doc = p.docente_id === null ? null : p.docente_id;
        if (p.estado === 'reservado' || (p.estado === 'ocupado' && (doc === null || !enAlcance[doc]))) {
          fijo++; fijos.push(p.id); fijosSet[p.id] = true;
        } else { libres.push(p); }
      });
      var cabe = Math.max(0, lista[0].capacidad - fijo);
      libres.forEach(function (p, i) { if (i < cabe) { bolsaLista.push(p); } });
    });
    var disponible = {};
    bolsaLista.forEach(function (p) { disponible[p.id] = true; });
    var puestoPorId = {};
    puestos.forEach(function (p) { puestoPorId[p.id] = p; });
    var ocupadoPor = {}, grupoEnDespacho = {}, res = [], orden = 0;

    docentes.forEach(function (d) {
      orden++;
      var dep = d.departamento_id;
      var porDep = politica === 'departamento' || aparte.indexOf(String(d.departamento_codigo).toUpperCase()) !== -1;
      var zona, grupo;
      if (porDep) {
        zona = centroDep[dep] === undefined ? null : centroDep[dep];
        grupo = 'D:' + d.departamento_codigo;
      } else {
        zona = d.centro_mayoria_id !== null ? d.centro_mayoria_id : (centroDep[dep] === undefined ? null : centroDep[dep]);
        grupo = d.titulacion_codigo !== null ? 'T:' + d.titulacion_codigo : 'D:' + d.departamento_codigo;
      }
      var actual = d.puestos_actuales.length ? d.puestos_actuales[0] : null;
      var r = { docente_id: d.id, orden: orden, nivel: d.nivel, reparto: porDep ? 'departamento' : 'titulacion',
        zona_centro_id: zona, grupo: grupo, puesto_actual_id: actual, puesto_id: null, estado: null, motivo: null, cambio: null };
      if (d.excluido) {
        r.estado = 'excluido'; r.motivo = 'Invitado/a sin tutorías';
      } else if (zona === null) {
        r.estado = 'sin_plaza'; r.motivo = 'No se puede determinar su centro';
      } else {
        var elegido = null;
        if (mantener) {
          for (var i = 0; i < d.puestos_actuales.length; i++) {
            var pa = d.puestos_actuales[i];
            if (disponible[pa] && puestoPorId[pa].centro_id === zona) { elegido = puestoPorId[pa]; break; }
          }
        }
        if (elegido === null) {
          var mejor = null;
          bolsaLista.forEach(function (p) {
            if (!disponible[p.id] || p.centro_id !== zona) { return; }
            var g = (grupoEnDespacho[p.despacho_id] || {})[grupo] || 0;
            if (mejor === null || g > mejor[1] || (g === mejor[1] && p.capacidad < mejor[0].capacidad)) { mejor = [p, g]; }
          });
          elegido = mejor ? mejor[0] : null;
        }
        if (elegido === null) {
          r.estado = 'sin_plaza'; r.motivo = 'No quedan puestos libres en su centro';
        } else {
          delete disponible[elegido.id];
          ocupadoPor[elegido.id] = d.id;
          grupoEnDespacho[elegido.despacho_id] = grupoEnDespacho[elegido.despacho_id] || {};
          grupoEnDespacho[elegido.despacho_id][grupo] = (grupoEnDespacho[elegido.despacho_id][grupo] || 0) + 1;
          r.estado = 'asignado'; r.puesto_id = elegido.id;
        }
      }
      if (r.estado === 'asignado') {
        r.cambio = d.puestos_actuales.indexOf(r.puesto_id) !== -1 ? 'mantiene' : (d.puestos_actuales.length ? 'cambia' : 'nuevo');
      } else {
        r.cambio = d.puestos_actuales.length ? 'pierde' : 'sin_cambio';
      }
      var may = d.centro_mayoria_id === null ? null : d.centro_mayoria_id;
      r.desajuste_actual = !d.excluido && may !== null && (d.puestos_actuales.length
        ? d.puestos_actuales.map(function (x) { return puestoPorId[x] ? puestoPorId[x].centro_id : -1; }).indexOf(may) === -1
        : true);
      r.desajuste_escenario = !d.excluido && may !== null && (r.puesto_id === null || puestoPorId[r.puesto_id].centro_id !== may);
      res.push(r);
    });

    // Mismo orden de bolsa y fijos que PHP: por id de puesto dentro del recorrido por despacho
    return {
      docentes: res,
      puestos_bolsa: bolsaLista.map(function (p) { return p.id; }),
      puestos_fijos: fijos,
      ocupacion: ocupadoPor,
      centros_departamento: centroDep
    };
  }

  /** Igual que Escenarios::fotografia (PHP). e.centros_info: { id: {codigo, nombre} } */
  function fotografia(e, r, param, rg) {
    var puestos = {};
    e.puestos.forEach(function (p) { puestos[p.id] = p; });
    var docInfo = {};
    e.docentes.forEach(function (d) { docInfo[d.id] = d; });
    function cod(c) { return c === null || c === undefined ? null : (e.centros[c] === undefined ? null : e.centros[c]); }
    function ubic(pid) {
      if (pid === null) { return null; }
      var p = puestos[pid];
      return { puesto_id: pid, numero: p.numero, despacho_id: p.despacho_id, despacho_codigo: p.despacho_codigo,
        edificio_codigo: p.edificio_codigo, centro_id: p.centro_id, centro_codigo: cod(p.centro_id) };
    }
    var docentes = r.docentes.map(function (x) {
      var d = docInfo[x.docente_id];
      return {
        docente_id: x.docente_id, identificador: d.identificador, nombre: d.nombre, categoria_codigo: d.categoria,
        departamento_id: d.departamento_id, departamento_codigo: d.departamento_codigo, departamento_nombre: d.departamento_nombre,
        horas: d.horas, titulacion_codigo: d.titulacion_codigo, tutorias: d.tutorias,
        centro_mayoria_id: d.centro_mayoria_id, centro_mayoria_codigo: cod(d.centro_mayoria_id),
        orden: x.orden, nivel: x.nivel, nivel_nombre: rg.niveles[x.nivel] ? rg.niveles[x.nivel].nombre : 'Otras categorías',
        reparto: x.reparto, grupo: x.grupo.slice(2), zona_centro_id: x.zona_centro_id, zona_centro_codigo: cod(x.zona_centro_id),
        estado: x.estado, motivo: x.motivo, cambio: x.cambio, actual: ubic(x.puesto_actual_id), propuesto: ubic(x.puesto_id),
        desajuste_actual: x.desajuste_actual, desajuste_escenario: x.desajuste_escenario
      };
    });
    var bolsa = {}, fijos = {};
    r.puestos_bolsa.forEach(function (id) { bolsa[id] = true; });
    r.puestos_fijos.forEach(function (id) { fijos[id] = true; });
    var porId = {};
    docentes.forEach(function (d) { porId[d.docente_id] = d; });
    var desp = {}, ordenD = [];
    e.puestos.forEach(function (p) {
      var k = p.despacho_id;
      if (!desp[k]) {
        desp[k] = { despacho_id: k, codigo: p.despacho_codigo, capacidad: p.capacidad, centro_id: p.centro_id, centro_codigo: cod(p.centro_id),
          edificio_id: p.edificio_id, edificio_codigo: p.edificio_codigo, planta_numero: p.planta_numero,
          asignados: 0, fijos: 0, libres: 0, fuera: 0, puestos: [] };
        ordenD.push(k);
      }
      var did = r.ocupacion[p.id] === undefined ? null : r.ocupacion[p.id];
      var tipo, ocupante;
      if (did !== null) { tipo = 'asignado'; ocupante = porId[did].nombre; }
      else if (fijos[p.id]) { tipo = 'fijo'; ocupante = p.estado === 'reservado' ? (p.ocupante === null || p.ocupante === undefined ? 'Reservado' : p.ocupante) : p.ocupante; }
      else if (bolsa[p.id]) { tipo = 'libre'; ocupante = null; }
      else { tipo = 'fuera'; ocupante = null; }
      desp[k][tipo === 'asignado' ? 'asignados' : tipo === 'fijo' ? 'fijos' : tipo === 'libre' ? 'libres' : 'fuera']++;
      desp[k].puestos.push({ puesto_id: p.id, numero: p.numero, tipo: tipo, ocupante: ocupante === undefined ? null : ocupante, docente_id: did,
        estado_actual: p.estado, ocupante_actual: p.estado === 'libre' ? null : (p.ocupante === undefined ? null : p.ocupante),
        cambio: did !== null ? porId[did].cambio : null });
    });
    var despachos = ordenD.map(function (k) {
      desp[k].puestos.sort(function (a, b) { return cmp(a.numero, b.numero); });
      return desp[k];
    });
    despachos.sort(function (a, b) {
      return strcmp(a.centro_codigo, b.centro_codigo) || strcmp(a.edificio_codigo, b.edificio_codigo) || cmp(a.planta_numero, b.planta_numero) ||
        strcmp(a.codigo, b.codigo) || cmp(a.despacho_id, b.despacho_id);
    });
    return { parametros: param, resumen: resumen(docentes, despachos, e, rg), docentes: docentes, despachos: despachos,
      centros_departamento: r.centros_departamento };
  }

  function resumen(docentes, despachos, e, rg) {
    var t = { alcance: docentes.length, asignados: 0, sin_plaza: 0, excluidos: 0, mantienen: 0, cambian: 0, nuevos: 0, pierden: 0,
      puestos_bolsa: 0, puestos_fijos: 0, puestos_libres: 0, puestos_fuera: 0, desajuste_actual: 0, desajuste_escenario: 0 };
    var porCentro = {};
    Object.keys(e.centros_info || {}).forEach(function (id) {
      var c = e.centros_info[id];
      porCentro[id] = { centro_id: parseInt(id, 10), codigo: c.codigo, nombre: c.nombre, demanda: 0, asignados: 0, sin_plaza: 0,
        puestos_bolsa: 0, puestos_libres: 0, puestos_fijos: 0 };
    });
    var porNivel = {};
    rg.niveles.forEach(function (n, i) { porNivel[i] = { nivel: i, nombre: n.nombre, docentes: 0, asignados: 0, sin_plaza: 0, excluidos: 0 }; });
    var claves = { asignado: 'asignados', sin_plaza: 'sin_plaza', excluido: 'excluidos' };
    var cambios = { mantiene: 'mantienen', cambia: 'cambian', nuevo: 'nuevos', pierde: 'pierden' };
    docentes.forEach(function (d) {
      t[claves[d.estado]]++;
      if (cambios[d.cambio]) { t[cambios[d.cambio]]++; }
      t.desajuste_actual += d.desajuste_actual ? 1 : 0;
      t.desajuste_escenario += d.desajuste_escenario ? 1 : 0;
      if (!porNivel[d.nivel]) { porNivel[d.nivel] = { nivel: d.nivel, nombre: d.nivel_nombre, docentes: 0, asignados: 0, sin_plaza: 0, excluidos: 0 }; }
      porNivel[d.nivel].docentes++;
      porNivel[d.nivel][claves[d.estado]]++;
      if (d.estado !== 'excluido' && d.zona_centro_id !== null) {
        porCentro[d.zona_centro_id].demanda++;
        porCentro[d.zona_centro_id][d.estado === 'asignado' ? 'asignados' : 'sin_plaza']++;
      }
    });
    despachos.forEach(function (d) {
      t.puestos_bolsa += d.asignados + d.libres;
      t.puestos_fijos += d.fijos;
      t.puestos_libres += d.libres;
      t.puestos_fuera += d.fuera;
      if (porCentro[d.centro_id] === undefined) {
        // Edificio con un centro que no está en la tabla centro (datos de otra aplicación o incompletos)
        porCentro[d.centro_id] = { centro_id: d.centro_id, codigo: '#' + d.centro_id, nombre: d.centro_id ? 'Centro no encontrado (id ' + d.centro_id + ')' : 'Sin centro',
          demanda: 0, asignados: 0, sin_plaza: 0, puestos_bolsa: 0, puestos_libres: 0, puestos_fijos: 0 };
      }
      porCentro[d.centro_id].puestos_bolsa += d.asignados + d.libres;
      porCentro[d.centro_id].puestos_libres += d.libres;
      porCentro[d.centro_id].puestos_fijos += d.fijos;
    });
    Object.keys(porCentro).forEach(function (k) { porCentro[k].balance = porCentro[k].puestos_bolsa - porCentro[k].demanda; });
    t.sin_centro = docentes.filter(function (d) { return d.estado !== 'excluido' && d.zona_centro_id === null; }).length;
    var pc = Object.keys(porCentro).map(function (k) { return porCentro[k]; }).sort(function (a, b) { return strcmp(a.codigo, b.codigo); });
    var pn = Object.keys(porNivel).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return porNivel[k]; });
    return { totales: t, por_centro: pc, por_nivel: pn };
  }

  function nombrePorDefecto(param) {
    var n = param.politica === 'departamento' ? 'Por departamento' : 'Por titulación';
    if (param.departamentos_aparte.length) { n += ' (aparte: ' + param.departamentos_aparte.join(', ') + ')'; }
    return n + (param.mantener ? '' : ' · sin mantener puestos');
  }

  return {
    POLITICAS: POLITICAS, ESTADOS: ESTADOS, CAMBIOS: CAMBIOS, PRIORIDAD_DEFECTO: PRIORIDAD_DEFECTO,
    reglas: reglas, nivel: nivel, centrosDepartamento: centrosDepartamento, calcular: calcular,
    fotografia: fotografia, resumen: resumen, nombrePorDefecto: nombrePorDefecto
  };
});
