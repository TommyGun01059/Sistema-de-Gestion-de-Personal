/* Modo demo · E5: tablas, comparador y exportación en el servidor simulado */
const fs = require('fs');
const path = require('path');
const mock = require('../js/mock/servidor_mock.js');
const C = require('../js/comparador.js');
let token, ids;
const llamar = (c, a, p) => mock.atender(c, a, p || {}, token);

beforeEach(() => {
  mock._reiniciarMemoria();
  token = mock.atender('auth', 'LOGIN', mock.credenciales, null).cuerpo.datos.token;
  ids = [{ politica: 'titulacion' }, { politica: 'departamento' }, { politica: 'titulacion', departamentos_aparte: 'MATEMATICAS', mantener: 'no' }]
    .map(p => llamar('asignacion', 'CALCULAR', p).cuerpo.datos.id);
});

test('TABLAS cuadra con el resumen del escenario', () => {
  const r = llamar('escenario', 'TABLAS', { id: String(ids[0]) });
  expect(r.estado).toBe(200);
  const sc = llamar('escenario', 'SHOWCURRENT', { id: String(ids[0]) }).cuerpo.datos.resumen.totales;
  const t = r.cuerpo.datos;
  expect(t.total.puestos_disponibles).toBe(sc.puestos_bolsa);
  expect(t.total.asignados).toBe(sc.asignados);
  t.por_centro.forEach(c => {
    expect(c.despachos_necesarios).toBeLessThanOrEqual(c.despachos_disponibles);
    expect(c.deficit_puestos).toBe(Math.max(0, c.demanda - c.puestos_disponibles));
  });
  expect(t.total.deficit_puestos).toBeGreaterThan(0);
});

test('COMPARAR y COMPARAR_DOCENTES', () => {
  const r = llamar('escenario', 'COMPARAR', { ids: ids.join(',') });
  expect(r.estado).toBe(200);
  const c = r.cuerpo.datos;
  expect(c.escenarios.map(e => e.id)).toEqual(ids);
  c.indicadores.forEach(x => x.valores.forEach((v, i) => { if (i) { expect(x.diferencias[i]).toBe(v - x.valores[0]); } }));
  const d = llamar('escenario', 'COMPARAR_DOCENTES', { ids: ids.join(','), tam_pagina: '100' });
  expect(d.cuerpo.paginacion.total).toBe(c.docentes.distintos);
  const todos = llamar('escenario', 'COMPARAR_DOCENTES', { ids: ids.join(','), tam_pagina: '100', solo_distintos: 'no' });
  expect(todos.cuerpo.paginacion.total).toBe(c.docentes.total);
});

test.each(['', '1', '1,2,3,4,5', '1,a', '0,1'])('ids no válidos: %p', (v) => {
  const r = llamar('escenario', 'COMPARAR', { ids: v });
  expect(r.estado).toBe(422);
  expect(r.cuerpo.errores).toHaveProperty('ids');
});

test('EXPORTAR: CSV del escenario y de la comparación; PDF como informe imprimible', () => {
  const e = llamar('escenario', 'EXPORTAR', { id: String(ids[0]), formato: 'csv' });
  expect(e.estado).toBe(200);
  expect(e.archivo.nombre).toBe('escenario_' + ids[0] + '.csv');
  expect(e.archivo.contenido.startsWith('﻿PODSpace · Escenario de asignación')).toBe(true);
  const c = llamar('escenario', 'EXPORTAR', { ids: ids.join(','), formato: 'csv' });
  expect(c.archivo.nombre).toBe('comparacion_' + ids.join('-') + '.csv');
  expect(c.archivo.contenido).toContain(';Dif. C−A');
  const p = llamar('escenario', 'EXPORTAR', { ids: ids.join(','), formato: 'pdf' });
  expect(p.archivo.imprimir).toBe(true);
  expect(p.archivo.contenido).toContain('<h2>Indicadores (diferencias respecto a A)</h2>');
  expect(llamar('escenario', 'EXPORTAR', { id: String(ids[0]), formato: 'xls' }).estado).toBe(422);
  expect(mock.atender('escenario', 'EXPORTAR', { id: String(ids[0]), formato: 'csv' }, null).estado).toBe(401);
});

test('el CSV del modo demo es el que produce el comparador con los mismos datos', () => {
  const sc = llamar('escenario', 'SHOWCURRENT', { id: String(ids[1]) }).cuerpo.datos;
  const docs = [];
  for (let n = 1; ; n++) {
    const r = llamar('escenario', 'DOCENTES', { id: String(ids[1]), pagina: String(n), tam_pagina: '100' });
    docs.push(...r.cuerpo.datos);
    if (r.cuerpo.paginacion.pagina >= r.cuerpo.paginacion.paginas) { break; }
  }
  const t = llamar('escenario', 'TABLAS', { id: String(ids[1]) }).cuerpo.datos;
  const esperado = C.csv('Escenario de asignación', C.datosEscenario(sc), C.seccionesEscenario(sc, t, docs));
  expect(llamar('escenario', 'EXPORTAR', { id: String(ids[1]), formato: 'csv' }).archivo.contenido).toBe(esperado);
});

test('la interfaz no muestra un número de entrega fijo', () => {
  const raiz = path.join(__dirname, '..');
  const ficheros = ['index.html'].concat(fs.readdirSync(path.join(raiz, 'js/vistas')).map(f => 'js/vistas/' + f), ['js/app.js', 'js/ui.js']);
  ficheros.forEach(f => expect([f, fs.readFileSync(path.join(raiz, f), 'utf8').match(/Entrega\s+\d/g)]).toEqual([f, null]));
});
