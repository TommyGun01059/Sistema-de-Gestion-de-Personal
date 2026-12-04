/* Motor de asignación (E4): mismos casos de referencia que backend/tests/AsignacionTest.php */
const A = require('../js/asignacion.js');
const rg = (extra = {}) => A.reglas({ asignacion: Object.assign({ prioridad: A.PRIORIDAD_DEFECTO }, extra), ocupacion: { categorias_investigador: ['INV'] } });
const doc = (id, cat, horas, centro, dep = 1, tit = 'GII', tutorias = true, actuales = []) => ({
  id, identificador: 'D' + String(id).padStart(3, '0'), nombre: 'Docente ' + id, categoria: cat, departamento_id: dep,
  departamento_codigo: dep === 1 ? 'INF' : 'MAT', departamento_nombre: dep === 1 ? 'Informática' : 'Matemáticas',
  horas, centro_mayoria_id: centro, titulacion_codigo: tit, tutorias, puestos_actuales: actuales
});
const despacho = (id, centro, cap, primero, codigo, estados = {}) => Array.from({ length: cap }, (_, i) => {
  const n = i + 1; const [estado, d] = estados[n] || ['libre', null];
  return { id: primero + i, despacho_id: id, despacho_codigo: codigo, capacidad: cap, centro_id: centro, edificio_id: centro,
    edificio_codigo: centro === 1 ? 'POL' : 'FAC', planta_numero: 0, numero: n, estado, docente_id: d, ocupante: d ? 'Docente ' + d : (estado === 'libre' ? null : 'Otra persona') };
});
const calc = (docentes, puestos, param = {}, reglas = {}) => {
  const r = A.calcular({ docentes, puestos, centros: { 1: 'ESEI', 2: 'FCIEN' } }, Object.assign({ politica: 'titulacion', departamentos_aparte: [], mantener: true }, param), rg(reglas));
  const porId = { _r: r }; r.docentes.forEach(d => { porId[d.docente_id] = d; });
  return porId;
};

test('prioridad Catedrático > Titular > Investigador con escasez', () => {
  const r = calc([doc(1, 'INV', 300, 1), doc(2, 'TU', 250, 1), doc(3, 'CU', 10, 1)], despacho(1, 1, 1, 100, '0.01'));
  expect([r[3].estado, r[2].estado, r[1].estado]).toEqual(['asignado', 'sin_plaza', 'sin_plaza']);
  expect([r[3].orden, r[2].orden, r[1].orden]).toEqual([1, 2, 3]);
});
test('empate de categoría: más horas y después identificador', () => {
  const r = calc([doc(5, 'TU', 100, 1), doc(4, 'TU', 100, 1), doc(6, 'TU', 150, 1)], despacho(1, 1, 2, 100, '0.01'));
  expect([r[6].orden, r[4].orden, r[5].estado]).toEqual([1, 2, 'sin_plaza']);
});
test('invitado sin tutorías excluido; su puesto queda libre', () => {
  const p = despacho(1, 1, 1, 100, '0.01', { 1: ['ocupado', 1] });
  let r = calc([doc(1, 'VIS', 200, 1, 1, 'GII', false, [100]), doc(2, 'PAD', 50, 1)], p);
  expect([r[1].estado, r[1].cambio, r[2].puesto_id]).toEqual(['excluido', 'pierde', 100]);
  r = calc([doc(1, 'VIS', 200, 1, 1, 'GII', true, [100]), doc(2, 'PAD', 50, 1)], p);
  expect([r[1].cambio, r[2].estado]).toEqual(['mantiene', 'sin_plaza']);
});
test('capacidad y puestos fijos', () => {
  const p = despacho(1, 1, 3, 100, '0.01', { 1: ['reservado', null], 2: ['ocupado', null] });
  p.push(Object.assign({}, p[2], { id: 103, numero: 4 }));
  const r = calc([doc(1, 'CU', 10, 1), doc(2, 'TU', 10, 1)], p);
  expect(r._r.puestos_bolsa).toEqual([102]);
  expect(r._r.puestos_fijos).toEqual([100, 101]);
  expect([r[1].puesto_id, r[2].estado]).toEqual([102, 'sin_plaza']);
});
test('política por departamento, departamentos aparte y centro fijado', () => {
  const docs = [doc(1, 'TU', 100, 1, 2, 'GII'), doc(2, 'TU', 90, 2, 2, 'GCA'), doc(3, 'TU', 80, 2, 2, 'GCA'), doc(4, 'TU', 70, 1, 1, 'GII')];
  const p = despacho(1, 1, 4, 100, '0.01').concat(despacho(2, 2, 4, 200, '1.01'));
  expect(calc(docs, p)[1].zona_centro_id).toBe(1);
  const dep = calc(docs, p, { politica: 'departamento' });
  expect([dep[1].zona_centro_id, dep[1].reparto, dep[1].desajuste_escenario]).toEqual([2, 'departamento', true]);
  const mix = calc(docs, p, { departamentos_aparte: ['MAT'] });
  expect([mix[1].reparto, mix[4].reparto]).toEqual(['departamento', 'titulacion']);
  expect(calc(docs, p, { politica: 'departamento' }, { centro_departamento: { MAT: 'ESEI' } })[2].zona_centro_id).toBe(1);
});
test('agrupa por titulación y da los despachos pequeños a los primeros', () => {
  const p = despacho(1, 1, 3, 100, '0.01').concat(despacho(2, 1, 1, 200, '0.02'));
  const r = calc([doc(1, 'CU', 10, 1, 1, 'GII'), doc(2, 'TU', 10, 1, 1, 'MII'), doc(3, 'TU', 9, 1, 1, 'MII')], p);
  expect([r[1].puesto_id, r[2].puesto_id, r[3].puesto_id]).toEqual([200, 100, 101]);
});
test('mantener puesto, sin mantener y prioridad sobre el puesto de otro', () => {
  const p = despacho(1, 1, 1, 100, '0.01').concat(despacho(2, 1, 2, 200, '0.02', { 2: ['ocupado', 1] }));
  const docs = [doc(1, 'TU', 10, 1, 1, 'GII', true, [201])];
  expect([calc(docs, p)[1].cambio, calc(docs, p, { mantener: false })[1].puesto_id]).toEqual(['mantiene', 100]);
  const r = calc([doc(2, 'CU', 10, 1), doc(1, 'TU', 10, 1, 1, 'GII', true, [100])], despacho(1, 1, 1, 100, '0.01', { 1: ['ocupado', 1] }));
  expect([r[2].cambio, r[1].cambio]).toEqual(['nuevo', 'pierde']);
});
test('determinista: el orden de la entrada no cambia el resultado', () => {
  const docs = Array.from({ length: 30 }, (_, k) => { const i = k + 1; return doc(i, ['CU', 'TU', 'PCD', 'INV', 'XX'][i % 5], (i * 37) % 200, (i % 3) ? 1 : 2, (i % 2) + 1, ['GII', 'MII', 'GCA'][i % 3]); });
  const p = despacho(1, 1, 4, 100, '0.01').concat(despacho(2, 1, 1, 200, '0.02'), despacho(3, 2, 3, 300, '1.01'), despacho(4, 2, 6, 400, '1.02'));
  expect(calc(docs.slice().reverse(), p.slice().reverse())._r).toEqual(calc(docs, p)._r);
  calc(docs, p)._r.docentes.filter(d => d.docente_id % 5 === 4).forEach(d => expect(d.nivel).toBe(4));
});
