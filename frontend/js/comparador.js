/*
 * PODSpace · Tablas resumen, comparador de escenarios y exportación (E5)
 *
 * Réplica exacta de backend/nucleo/Comparador.php y de la parte CSV de
 * backend/nucleo/Exportador.php, para el modo demo. En el modo demo el PDF se
 * sustituye por un informe HTML con las mismas secciones que se imprime desde
 * el navegador (informeHtml).
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module !== 'undefined' && module.exports) { module.exports = modulo; }
  raiz.PS = raiz.PS || {};
  raiz.PS.comparador = modulo;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  /** clave: [etiqueta, sentido]. Sentido: 1 más es mejor, -1 menos es mejor, 0 neutro. Mismo orden que en PHP. */
  var INDICADORES = [
    ['asignados', 'Docentes con puesto', 1],
    ['sin_plaza', 'Sin plaza en su centro', -1],
    ['excluidos', 'Excluidos (invitados sin tutorías)', 0],
    ['mantienen', 'Mantienen su puesto', 1],
    ['cambian', 'Cambian de puesto', -1],
    ['nuevos', 'Puesto nuevo', 0],
    ['pierden', 'Pierden su puesto', -1],
    ['desajuste_escenario', 'Fuera del centro de su mayoría', -1],
    ['puestos_libres', 'Puestos libres', 0],
    ['despachos_necesarios', 'Despachos necesarios', 0],
    ['despachos_usados', 'Despachos ocupados', 0],
    ['deficit_puestos', 'Déficit de puestos', -1]
  ];
  var MIN_ESCENARIOS = 2, MAX_ESCENARIOS = 4;
  var ESTADOS = { asignado: 'Asignado', sin_plaza: 'Sin plaza', excluido: 'Excluido' };
  var CAMBIOS = { mantiene: 'Mantiene', cambia: 'Cambia', nuevo: 'Nuevo', pierde: 'Pierde', sin_cambio: 'Sin puesto' };
  var POLITICAS = { titulacion: 'Por titulación', departamento: 'Por departamento' };

  function strcmp(a, b) { a = String(a === null || a === undefined ? '' : a); b = String(b === null || b === undefined ? '' : b); return a < b ? -1 : a > b ? 1 : 0; }
  function porcentaje(parte, total) { return total > 0 ? Math.round(parte * 1000 / total) / 10 : 0; }

  // ================================================================ tablas de un escenario

  function despachosNecesarios(capacidades, demanda) {
    if (demanda <= 0) { return 0; }
    var caps = capacidades.slice().sort(function (a, b) { return b - a; });
    var n = 0, suma = 0;
    for (var i = 0; i < caps.length; i++) {
      if (suma >= demanda) { break; }
      suma += caps[i]; n++;
    }
    return n;
  }

  function filaCentroVacia(id, codigo, nombre) {
    return { centro_id: id, codigo: codigo, nombre: nombre, demanda: 0, asignados: 0, sin_plaza: 0, puestos_disponibles: 0, puestos_libres: 0,
      puestos_fijos: 0, balance: 0, deficit_puestos: 0, despachos_total: 0, despachos_disponibles: 0, despachos_usados: 0, despachos_vacios: 0,
      despachos_necesarios: 0, despachos_sobrantes: 0, ocupacion: 0, _capacidades: [] };
  }

  function tablas(resumen, despachos) {
    var porCentro = {}, ordenCentros = [];
    resumen.por_centro.forEach(function (c) {
      var f = filaCentroVacia(c.centro_id, c.codigo, c.nombre);
      f.demanda = c.demanda; f.asignados = c.asignados; f.sin_plaza = c.sin_plaza; f.puestos_disponibles = c.puestos_bolsa;
      f.puestos_libres = c.puestos_libres; f.puestos_fijos = c.puestos_fijos; f.balance = c.balance; f.deficit_puestos = Math.max(0, c.demanda - c.puestos_bolsa);
      porCentro[c.centro_id] = f; ordenCentros.push(c.centro_id);
    });
    var porEdificio = {}, ordenEdif = [];
    despachos.forEach(function (d) {
      var bolsa = d.asignados + d.libres, cid = d.centro_id;
      if (porCentro[cid] === undefined) {
        porCentro[cid] = filaCentroVacia(cid, String(d.centro_codigo === null ? '' : d.centro_codigo), String(d.centro_codigo === null ? '' : d.centro_codigo));
        ordenCentros.push(cid);
      }
      var c = porCentro[cid];
      c.despachos_total++;
      if (bolsa > 0) {
        c.despachos_disponibles++; c._capacidades.push(bolsa);
        if (d.asignados === 0) { c.despachos_vacios++; }
      }
      if (d.asignados > 0) { c.despachos_usados++; }

      var k = d.edificio_id;
      if (porEdificio[k] === undefined) {
        porEdificio[k] = { edificio_id: k, codigo: d.edificio_codigo, centro_id: cid, centro_codigo: d.centro_codigo, despachos: 0, despachos_usados: 0,
          despachos_vacios: 0, puestos_disponibles: 0, asignados: 0, puestos_libres: 0, puestos_fijos: 0, ocupacion: 0 };
        ordenEdif.push(k);
      }
      var e = porEdificio[k];
      e.despachos++;
      e.despachos_usados += d.asignados > 0 ? 1 : 0;
      e.despachos_vacios += (bolsa > 0 && d.asignados === 0) ? 1 : 0;
      e.puestos_disponibles += bolsa; e.asignados += d.asignados; e.puestos_libres += d.libres; e.puestos_fijos += d.fijos;
    });

    var total = { codigo: 'TOTAL', nombre: 'Total', demanda: 0, asignados: 0, sin_plaza: 0, puestos_disponibles: 0, puestos_libres: 0, puestos_fijos: 0,
      balance: 0, deficit_puestos: 0, despachos_total: 0, despachos_disponibles: 0, despachos_usados: 0, despachos_vacios: 0, despachos_necesarios: 0,
      despachos_sobrantes: 0, ocupacion: 0 };
    var sumables = Object.keys(total).filter(function (k) { return k !== 'codigo' && k !== 'nombre' && k !== 'ocupacion'; });
    var pc = ordenCentros.map(function (id) {
      var c = porCentro[id];
      c.despachos_necesarios = despachosNecesarios(c._capacidades, c.demanda);
      c.despachos_sobrantes = c.despachos_disponibles - c.despachos_necesarios;
      c.ocupacion = porcentaje(c.asignados, c.puestos_disponibles);
      delete c._capacidades;
      sumables.forEach(function (k) { total[k] += c[k]; });
      return c;
    });
    total.ocupacion = porcentaje(total.asignados, total.puestos_disponibles);
    var pe = ordenEdif.map(function (k) { var e = porEdificio[k]; e.ocupacion = porcentaje(e.asignados, e.puestos_disponibles); return e; });
    pc.sort(function (a, b) { return strcmp(a.codigo, b.codigo); });
    pe.sort(function (a, b) { return strcmp(a.centro_codigo, b.centro_codigo) || strcmp(a.codigo, b.codigo); });
    return { por_centro: pc, total: total, por_edificio: pe, sin_centro: (resumen.totales && resumen.totales.sin_centro) || 0 };
  }

  // ================================================================ comparador

  function filaCentro(c) {
    return { demanda: c.demanda, puestos_disponibles: c.puestos_disponibles, balance: c.balance, asignados: c.asignados, sin_plaza: c.sin_plaza,
      despachos_necesarios: c.despachos_necesarios, despachos_disponibles: c.despachos_disponibles, despachos_usados: c.despachos_usados };
  }
  function diferencias(valores) {
    var base = valores[0], r = [null];
    for (var i = 1; i < valores.length; i++) { r.push(base === null || valores[i] === null ? null : valores[i] - base); }
    return r;
  }

  /** escenarios: [{ cabecera, resultado: { docentes, despachos } }] */
  function comparar(escenarios) {
    var cab = [], tbs = [];
    escenarios.forEach(function (e) {
      var c = e.cabecera;
      cab.push({ id: c.id, nombre: c.nombre, curso_academico: c.curso_academico, politica: c.politica, parametros: c.parametros, creado: c.creado,
        conservado: c.conservado, desactualizado: c.desactualizado });
      tbs.push(tablas(c.resumen, e.resultado.despachos));
    });
    var avisos = [];
    var cursos = [];
    cab.forEach(function (c) { if (cursos.indexOf(c.curso_academico) === -1) { cursos.push(c.curso_academico); } });
    if (cursos.length > 1) {
      avisos.push('Los escenarios son de cursos distintos (' + cursos.join(', ') + '): las diferencias mezclan datos de cursos diferentes.');
    }
    var viejos = cab.filter(function (c) { return c.desactualizado; });
    if (viejos.length) {
      avisos.push('Hay escenarios calculados con datos que han cambiado después (' + viejos.map(function (c) { return c.nombre; }).join(', ') +
        '): vuelva a calcularlos si quiere compararlos con los datos actuales.');
    }
    var indicadores = INDICADORES.map(function (x) {
      var valores = escenarios.map(function (e, i) {
        var t = e.cabecera.resumen.totales;
        return Object.prototype.hasOwnProperty.call(t, x[0]) ? t[x[0]] : tbs[i].total[x[0]];
      });
      return { clave: x[0], nombre: x[1], sentido: x[2], valores: valores, diferencias: diferencias(valores) };
    });
    var centros = {};
    tbs.forEach(function (t, i) {
      t.por_centro.forEach(function (c) {
        if (centros[c.codigo] === undefined) {
          centros[c.codigo] = { centro_id: c.centro_id, codigo: c.codigo, nombre: c.nombre, valores: escenarios.map(function () { return null; }) };
        }
        centros[c.codigo].valores[i] = filaCentro(c);
      });
    });
    var lc = Object.keys(centros).sort(strcmp).map(function (k) { return centros[k]; });
    lc.push({ centro_id: null, codigo: 'TOTAL', nombre: 'Total', valores: tbs.map(function (t) { return filaCentro(t.total); }) });
    var docs = docentes(escenarios);
    var distintos = docs.filter(function (d) { return d.distinto; }).length;
    return { escenarios: cab, avisos: avisos, indicadores: indicadores, por_centro: lc,
      docentes: { total: docs.length, distintos: distintos, iguales: docs.length - distintos } };
  }

  function docentes(escenarios) {
    var n = escenarios.length, filas = {}, orden = [];
    escenarios.forEach(function (e, i) {
      e.resultado.docentes.forEach(function (d) {
        var k = d.docente_id;
        if (filas[k] === undefined) {
          filas[k] = { docente_id: k, identificador: d.identificador, nombre: d.nombre, categoria_codigo: d.categoria_codigo,
            departamento_codigo: d.departamento_codigo, departamento_nombre: d.departamento_nombre, actual: d.actual,
            valores: escenarios.map(function () { return null; }), _orden: d.orden };
          orden.push(k);
        }
        filas[k].valores[i] = { estado: d.estado, cambio: d.cambio, zona_centro_codigo: d.zona_centro_codigo, propuesto: d.propuesto };
      });
    });
    var lista = orden.map(function (k) {
      var f = filas[k], claves = [];
      f.valores.forEach(function (v) {
        var c = v === null ? '-' : v.estado + '|' + (v.propuesto && v.propuesto.puesto_id !== null && v.propuesto.puesto_id !== undefined ? v.propuesto.puesto_id : '');
        if (claves.indexOf(c) === -1) { claves.push(c); }
      });
      f.distinto = claves.length > 1;
      return f;
    });
    lista.sort(function (a, b) { return (a._orden - b._orden) || (a.docente_id - b.docente_id); });
    lista.forEach(function (f, i) { f.orden = i + 1; delete f._orden; });
    return lista;
  }

  function textoPuesto(u) {
    return u === null || u === undefined ? '' : (u.centro_codigo + ' ' + u.edificio_codigo + ' ' + u.despacho_codigo).trim() + ' p.' + u.numero;
  }

  // ================================================================ contenido del informe (igual que Exportador.php)

  function pct(v) { return v.toFixed(1).replace('.', ',') + ' %'; }
  function letra(i) { return String.fromCharCode(65 + i); }
  function signo(v) { if (v === null || v === undefined) { return ''; } return v > 0 ? '+' + v : String(v); }

  function seccionesEscenario(cab, t, docs) {
    var centros = t.por_centro.concat([t.total]).map(function (c) {
      return [c.codigo, c.nombre, c.demanda, c.puestos_disponibles, c.balance, c.deficit_puestos, c.despachos_necesarios, c.despachos_disponibles,
        c.despachos_usados, c.despachos_vacios, c.asignados, c.sin_plaza, pct(c.ocupacion)];
    });
    var edificios = t.por_edificio.map(function (e) {
      return [e.centro_codigo, e.codigo, e.despachos, e.despachos_usados, e.despachos_vacios, e.puestos_disponibles, e.asignados, e.puestos_libres,
        e.puestos_fijos, pct(e.ocupacion)];
    });
    var ds = docs.map(function (d) {
      return [d.orden, d.identificador, d.nombre, d.categoria_codigo, d.departamento_codigo, d.zona_centro_codigo, ESTADOS[d.estado] || d.estado,
        CAMBIOS[d.cambio] || d.cambio, textoPuesto(d.actual), textoPuesto(d.propuesto)];
    });
    return [
      ['Despachos necesarios frente a disponibles por centro',
        ['Centro', 'Nombre', 'Demanda', 'Puestos disp.', 'Balance', 'Déficit', 'Desp. necesarios', 'Desp. disponibles', 'Desp. ocupados',
          'Desp. vacíos', 'Asignados', 'Sin plaza', 'Ocupación'], centros],
      ['Resumen por edificio', ['Centro', 'Edificio', 'Despachos', 'Ocupados', 'Vacíos', 'Puestos disp.', 'Asignados', 'Libres', 'Fijos', 'Ocupación'], edificios],
      ['Asignación por docente', ['Orden', 'Identificador', 'Docente', 'Cat.', 'Dpto.', 'Centro', 'Resultado', 'Cambio', 'Puesto actual', 'Puesto propuesto'], ds]
    ];
  }

  function datosEscenario(cab) {
    var p = cab.parametros;
    return [
      ['Escenario', cab.nombre + ' (id ' + cab.id + ')'],
      ['Curso', cab.curso_academico],
      ['Política', POLITICAS[cab.politica] || cab.politica],
      ['Departamentos aparte', p.departamentos_aparte.length ? p.departamentos_aparte.join(', ') : '—'],
      ['Mantener puestos actuales', p.mantener ? 'Sí' : 'No'],
      ['Calculado', cab.creado]
    ];
  }

  function seccionesComparacion(cmp, docs) {
    var nombres = cmp.escenarios.map(function (e) { return e.nombre; });
    var cabInd = ['Indicador'];
    nombres.forEach(function (n, i) { cabInd.push(letra(i) + '. ' + n); if (i > 0) { cabInd.push('Dif. ' + letra(i) + '−A'); } });
    var ind = cmp.indicadores.map(function (x) {
      var f = [x.nombre];
      x.valores.forEach(function (v, i) { f.push(v); if (i > 0) { f.push(signo(x.diferencias[i])); } });
      return f;
    });
    var metricas = [['demanda', 'Demanda'], ['puestos_disponibles', 'Puestos disponibles'], ['balance', 'Balance'],
      ['despachos_necesarios', 'Despachos necesarios'], ['despachos_disponibles', 'Despachos disponibles'], ['sin_plaza', 'Sin plaza']];
    var cabCen = ['Centro', 'Dato'].concat(nombres.map(function (n, i) { return letra(i); }));
    var cen = [];
    cmp.por_centro.forEach(function (c) {
      metricas.forEach(function (m) {
        cen.push([c.codigo, m[1]].concat(c.valores.map(function (v) { return v === null ? '—' : v[m[0]]; })));
      });
    });
    var cabDoc = ['Identificador', 'Docente', 'Dpto.'];
    nombres.forEach(function (n, i) { cabDoc.push(letra(i) + ' resultado'); cabDoc.push(letra(i) + ' puesto'); });
    var doc = [];
    docs.forEach(function (d) {
      if (!d.distinto) { return; }
      var f = [d.identificador, d.nombre, d.departamento_codigo];
      d.valores.forEach(function (v) {
        f.push(v === null ? '—' : (ESTADOS[v.estado] || v.estado));
        f.push(v === null ? '' : textoPuesto(v.propuesto));
      });
      doc.push(f);
    });
    return [
      ['Indicadores (diferencias respecto a A)', cabInd, ind],
      ['Despachos necesarios frente a disponibles por centro', cabCen, cen],
      ['Docentes con resultado distinto (' + doc.length + ' de ' + docs.length + ')', cabDoc, doc]
    ];
  }

  function datosComparacion(cmp) {
    var r = cmp.escenarios.map(function (e, i) {
      return [letra(i), e.nombre + ' (id ' + e.id + ', ' + (POLITICAS[e.politica] || e.politica) + ', ' + e.curso_academico + ')'];
    });
    cmp.avisos.forEach(function (a) { r.push(['Aviso', a]); });
    return r;
  }

  // ================================================================ CSV

  function campoCsv(v) {
    if (v === null || v === undefined) { return ''; }
    if (typeof v === 'boolean') { return v ? 'Sí' : 'No'; }
    if (typeof v === 'number') { return String(v).replace('.', ','); }
    v = String(v);
    if (v !== '' && '=+-@'.indexOf(v.charAt(0)) !== -1 && !/^[+-]\d+(,\d+)?$/.test(v)) { v = "'" + v; }
    if (/[;"\r\n]/.test(v)) { v = '"' + v.replace(/"/g, '""') + '"'; }
    return v;
  }
  function lineaCsv(campos) { return campos.map(campoCsv).join(';'); }

  function csv(titulo, datos, secciones) {
    var lineas = [lineaCsv(['PODSpace · ' + titulo])];
    datos.forEach(function (d) { lineas.push(lineaCsv(d)); });
    secciones.forEach(function (s) {
      lineas.push('');
      lineas.push(lineaCsv([s[0]]));
      lineas.push(lineaCsv(s[1]));
      s[2].forEach(function (f) { lineas.push(lineaCsv(f)); });
    });
    return '﻿' + lineas.join('\r\n') + '\r\n';
  }

  // ================================================================ informe HTML (sustituye al PDF en el modo demo)

  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function informeHtml(titulo, datos, secciones, pie) {
    var h = '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><title>' + esc('PODSpace · ' + titulo) + '</title><style>' +
      '@page{size:A4 landscape;margin:12mm}body{font:9pt Helvetica,Arial,sans-serif;color:#111;margin:0}' +
      'h1{font-size:13pt;color:#142850;border-bottom:1px solid #142850;padding-bottom:3px;margin:0 0 6px}h2{font-size:11pt;margin:12px 0 4px}' +
      'dl{display:grid;grid-template-columns:max-content 1fr;gap:1px 12px;margin:0}dt{font-weight:bold}dd{margin:0}' +
      'table{border-collapse:collapse;width:auto;max-width:100%}th{background:#142850;color:#fff;text-align:left;padding:2px 5px;font-size:8pt}' +
      'td{padding:2px 5px;border-bottom:1px solid #999;font-size:8pt}tr:nth-child(even) td{background:#f4f6fa}td.n{text-align:right}' +
      'thead{display:table-header-group}tr{break-inside:avoid}footer{margin-top:10px;font-size:7pt;color:#666}</style></head><body>' +
      '<h1>' + esc('PODSpace · ' + titulo) + '</h1><dl>';
    datos.forEach(function (d) { h += '<dt>' + esc(d[0]) + '</dt><dd>' + esc(d[1]) + '</dd>'; });
    h += '</dl>';
    secciones.forEach(function (s) {
      h += '<h2>' + esc(s[0]) + '</h2>';
      if (!s[2].length) { h += '<p><em>Sin filas.</em></p>'; return; }
      h += '<table><thead><tr>' + s[1].map(function (c) { return '<th scope="col">' + esc(c) + '</th>'; }).join('') + '</tr></thead><tbody>';
      s[2].forEach(function (f) {
        var total = f[0] === 'TOTAL';
        h += '<tr>' + f.map(function (v) {
          var num = typeof v === 'number' || /^[+-]?\d+(,\d+)?( %)?$/.test(String(v));
          var t = esc(typeof v === 'number' ? String(v).replace('.', ',') : v);
          return '<td' + (num ? ' class="n"' : '') + '>' + (total ? '<strong>' + t + '</strong>' : t) + '</td>';
        }).join('') + '</tr>';
      });
      h += '</tbody></table>';
    });
    return h + '<footer>' + esc(pie || '') + '</footer></body></html>';
  }

  return {
    INDICADORES: INDICADORES, MIN_ESCENARIOS: MIN_ESCENARIOS, MAX_ESCENARIOS: MAX_ESCENARIOS,
    tablas: tablas, despachosNecesarios: despachosNecesarios, comparar: comparar, docentes: docentes, textoPuesto: textoPuesto,
    seccionesEscenario: seccionesEscenario, datosEscenario: datosEscenario, seccionesComparacion: seccionesComparacion,
    datosComparacion: datosComparacion, csv: csv, campoCsv: campoCsv, lineaCsv: lineaCsv, letra: letra, signo: signo, informeHtml: informeHtml
  };
});
