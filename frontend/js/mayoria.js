/*
 * PODSpace · Mayoría docente (E3) en el navegador
 *
 * Réplica exacta de backend/nucleo/Mayoria.php (calcular y reglas) para el
 * modo demo. Mismas reglas de desempate, mismos resultados.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module !== 'undefined' && module.exports) { module.exports = modulo; }
  raiz.PS = raiz.PS || {};
  raiz.PS.mayoria = modulo;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var REGLAS_TITULACION = {
    centro_despacho: 'Centro de su despacho actual',
    centro_mayoritario: 'Centro en el que más horas imparte',
    mas_asignaturas: 'Más asignaturas en la titulación',
    codigo: 'Código de titulación (orden alfabético)'
  };
  var REGLAS_CENTRO = {
    centro_despacho: 'Centro de su despacho actual',
    centro_titulacion: 'Centro de la titulación mayoritaria',
    codigo: 'Código de centro (orden alfabético)'
  };

  function reglas(config) {
    var m = config || {};
    function limpiar(lista, validas) {
      var r = [];
      (lista || []).forEach(function (x) { if (validas[x] && x !== 'codigo' && r.indexOf(x) === -1) { r.push(x); } });
      r.push('codigo');
      return r;
    }
    return {
      centro: m.centro === 'titulacion' ? 'titulacion' : 'horas_centro',
      desempate_titulacion: limpiar(m.desempate_titulacion || ['centro_despacho', 'centro_mayoritario', 'mas_asignaturas'], REGLAS_TITULACION),
      desempate_centro: limpiar(m.desempate_centro || ['centro_despacho', 'centro_titulacion'], REGLAS_CENTRO)
    };
  }

  function centimos(h) { return Math.round(h * 100); }
  function cmp(a, b) { return a < b ? -1 : a > b ? 1 : 0; }
  function maximo(lista, f) { return lista.reduce(function (m, x) { return Math.max(m, f(x)); }, -Infinity); }
  function pct(c, total) { return total ? Math.round(1000 * c / total) / 10 : 0; }

  /**
   * filas: [docente_id, titulacion_id, titulacion_codigo, centro_id|null, centro_codigo|null, horas, asignaturas]
   * despachoCentros: { docente_id: [centro_id, …] }
   */
  function calcular(filas, despachoCentros, rg) {
    var porDocente = {};
    var orden = [];
    filas.forEach(function (f) {
      if (!porDocente[f[0]]) { porDocente[f[0]] = []; orden.push(f[0]); }
      porDocente[f[0]].push(f);
    });
    var r = {};
    orden.forEach(function (id) { r[id] = calcularDocente(porDocente[id], (despachoCentros || {})[id] || [], rg); });
    return r;
  }

  function calcularDocente(tits, centrosDespacho, rg) {
    var total = 0, porCentro = {}, ordenCentros = [], porTit = [];
    tits.forEach(function (t) {
      var c = centimos(Number(t[5]));
      total += c;
      porTit.push({ titulacion_id: t[1], codigo: String(t[2]), centro_id: t[3] === null ? null : t[3], centro_codigo: t[4], centimos: c, asignaturas: t[6] });
      if (t[3] !== null) {
        if (!porCentro[t[3]]) { porCentro[t[3]] = { centro_id: t[3], codigo: String(t[4]), centimos: 0, titulaciones: 0 }; ordenCentros.push(t[3]); }
        porCentro[t[3]].centimos += c;
        porCentro[t[3]].titulaciones++;
      }
    });

    // ---- titulación mayoritaria
    var max = maximo(porTit, function (t) { return t.centimos; });
    var cand = porTit.filter(function (t) { return t.centimos === max; });
    var empateTit = cand.length > 1, reglaTit = 'horas';
    rg.desempate_titulacion.forEach(function (regla) {
      if (cand.length === 1) { return; }
      var antes = cand.length, f;
      if (regla === 'centro_despacho') {
        f = cand.filter(function (t) { return t.centro_id !== null && centrosDespacho.indexOf(t.centro_id) !== -1; });
      } else if (regla === 'centro_mayoritario') {
        var hc = function (t) { return t.centro_id === null ? -1 : porCentro[t.centro_id].centimos; };
        var m = maximo(cand, hc);
        f = cand.filter(function (t) { return hc(t) === m; });
      } else if (regla === 'mas_asignaturas') {
        var ma = maximo(cand, function (t) { return t.asignaturas; });
        f = cand.filter(function (t) { return t.asignaturas === ma; });
      } else {
        f = [cand.slice().sort(function (a, b) { return cmp(a.codigo, b.codigo); })[0]];
      }
      if (f.length && f.length < antes) { cand = f; reglaTit = regla; }
    });
    var tit = cand[0];

    // ---- centro de adscripción
    var centro = null, empateCentro = false, reglaCentro = null;
    var centros = ordenCentros.map(function (k) { return porCentro[k]; });
    if (rg.centro === 'titulacion') {
      if (tit.centro_id !== null) { centro = porCentro[tit.centro_id]; reglaCentro = 'titulacion'; }
    } else if (centros.length) {
      var maxC = maximo(centros, function (c) { return c.centimos; });
      var candC = centros.filter(function (c) { return c.centimos === maxC; });
      empateCentro = candC.length > 1;
      reglaCentro = 'horas';
      rg.desempate_centro.forEach(function (regla) {
        if (candC.length === 1) { return; }
        var antes = candC.length, f;
        if (regla === 'centro_despacho') {
          f = candC.filter(function (c) { return centrosDespacho.indexOf(c.centro_id) !== -1; });
        } else if (regla === 'centro_titulacion') {
          f = candC.filter(function (c) { return c.centro_id === tit.centro_id; });
        } else {
          f = [candC.slice().sort(function (a, b) { return cmp(a.codigo, b.codigo); })[0]];
        }
        if (f.length && f.length < antes) { candC = f; reglaCentro = regla; }
      });
      centro = candC[0];
    }

    porTit.sort(function (a, b) { return (b.centimos - a.centimos) || cmp(a.codigo, b.codigo); });
    centros.sort(function (a, b) { return (b.centimos - a.centimos) || cmp(a.codigo, b.codigo); });
    return {
      horas: total / 100,
      titulacion_id: tit.titulacion_id, titulacion_codigo: tit.codigo, titulacion_horas: tit.centimos / 100, titulacion_porcentaje: pct(tit.centimos, total),
      empate_titulacion: empateTit, regla_titulacion: reglaTit,
      centro_id: centro ? centro.centro_id : null, centro_codigo: centro ? centro.codigo : null,
      centro_horas: centro ? centro.centimos / 100 : 0, centro_porcentaje: centro ? pct(centro.centimos, total) : 0,
      empate_centro: empateCentro, regla_centro: reglaCentro,
      titulacion_en_otro_centro: centro !== null && tit.centro_id !== null && tit.centro_id !== centro.centro_id,
      por_titulacion: porTit.map(function (t) {
        return { titulacion_id: t.titulacion_id, codigo: t.codigo, centro_id: t.centro_id, centro_codigo: t.centro_codigo, horas: t.centimos / 100, porcentaje: pct(t.centimos, total), asignaturas: t.asignaturas };
      }),
      por_centro: centros.map(function (c) { return { centro_id: c.centro_id, codigo: c.codigo, horas: c.centimos / 100, porcentaje: pct(c.centimos, total), titulaciones: c.titulaciones }; })
    };
  }

  /** Texto para explicar cómo se decidió (ficha del docente). */
  function explicar(m) {
    if (!m) { return ''; }
    var t = m.empate_titulacion ? 'Empate en horas resuelto por: ' + (REGLAS_TITULACION[m.regla_titulacion] || m.regla_titulacion).toLowerCase() + '.' : 'Es la titulación en la que más horas imparte.';
    var c = m.regla_centro === 'titulacion' ? 'Centro de la titulación mayoritaria.'
      : m.empate_centro ? 'Empate de centros resuelto por: ' + (REGLAS_CENTRO[m.regla_centro] || m.regla_centro).toLowerCase() + '.' : 'Es el centro en el que más horas imparte.';
    return { titulacion: t, centro: c };
  }

  return { REGLAS_TITULACION: REGLAS_TITULACION, REGLAS_CENTRO: REGLAS_CENTRO, reglas: reglas, calcular: calcular, explicar: explicar };
});
