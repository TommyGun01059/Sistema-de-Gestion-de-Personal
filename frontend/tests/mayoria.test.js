/* Mayoría docente (E3): mismos casos de referencia que backend/tests/MayoriaTest.php */
const M = require('../js/mayoria.js');
const A = [1, 'ESEI'], B = [2, 'FCED'], C = [3, 'FCIEN'];
const fila = (doc, tit, cod, centro, horas, asig = 1) => [doc, tit, cod, centro ? centro[0] : null, centro ? centro[1] : null, horas, asig];
const calc = (filas, desp = {}, cfg = {}) => M.calcular(filas, desp, M.reglas(cfg));

test('una sola titulación', () => {
  const m = calc([fila(7, 10, 'GII', A, 120)])[7];
  expect([m.titulacion_id, m.centro_id, m.titulacion_porcentaje, m.regla_titulacion, m.regla_centro]).toEqual([10, 1, 100, 'horas', 'horas']);
});
test('un céntimo de hora decide', () => {
  expect(calc([fila(1, 10, 'GII', A, 60), fila(1, 20, 'GEP', B, 60.01)])[1].titulacion_codigo).toBe('GEP');
});
test('centro por suma de horas aunque la titulación mayoritaria sea de otro', () => {
  const f = [fila(1, 20, 'GEP', B, 50), fila(1, 10, 'GII', A, 40), fila(1, 11, 'MII', A, 30)];
  const m = calc(f)[1];
  expect([m.titulacion_codigo, m.centro_codigo, m.centro_horas, m.titulacion_en_otro_centro]).toEqual(['GEP', 'ESEI', 70, true]);
  const t = calc(f, {}, { centro: 'titulacion' })[1];
  expect([t.centro_codigo, t.regla_centro]).toEqual(['FCED', 'titulacion']);
});
test('empates: centro del despacho, centro mayoritario, asignaturas y código', () => {
  let m = calc([fila(1, 10, 'GII', A, 30), fila(1, 20, 'GEP', B, 30)], { 1: [2] })[1];
  expect([m.titulacion_codigo, m.regla_titulacion, m.centro_codigo, m.regla_centro]).toEqual(['GEP', 'centro_despacho', 'FCED', 'centro_despacho']);
  m = calc([fila(1, 10, 'GII', A, 30), fila(1, 20, 'GEP', B, 30), fila(1, 11, 'MII', A, 10)])[1];
  expect([m.titulacion_codigo, m.regla_titulacion]).toEqual(['GII', 'centro_mayoritario']);
  m = calc([fila(1, 10, 'GII', A, 30, 1), fila(1, 11, 'MII', A, 30, 3)])[1];
  expect([m.titulacion_codigo, m.regla_titulacion]).toEqual(['MII', 'mas_asignaturas']);
  const f = [fila(1, 11, 'MII', A, 30), fila(1, 20, 'GEP', B, 30), fila(1, 30, 'GCTA', C, 30)];
  m = calc(f)[1];
  expect([m.titulacion_codigo, m.regla_titulacion, m.centro_codigo, m.regla_centro]).toEqual(['GCTA', 'codigo', 'FCIEN', 'centro_titulacion']);
  expect(calc(f.slice().reverse())[1]).toEqual(m);
});
test('reglas configurables y saneadas', () => {
  const f = [fila(1, 10, 'GII', A, 30, 1), fila(1, 20, 'GEP', B, 30, 4)];
  expect(calc(f, { 1: [1] })[1].titulacion_codigo).toBe('GII');
  expect(calc(f, { 1: [1] }, { desempate_titulacion: ['mas_asignaturas', 'centro_despacho'] })[1].titulacion_codigo).toBe('GEP');
  const r = M.reglas({ desempate_titulacion: ['inventada', 'codigo', 'mas_asignaturas'], centro: 'raro' });
  expect(r.desempate_titulacion).toEqual(['mas_asignaturas', 'codigo']);
  expect(r.centro).toBe('horas_centro');
});
test('titulación sin centro y totales exactos', () => {
  const m = calc([fila(1, 40, 'MOOC', null, 50), fila(1, 10, 'GII', A, 10)])[1];
  expect([m.titulacion_codigo, m.centro_codigo, m.centro_horas]).toEqual(['MOOC', 'ESEI', 10]);
  expect(calc([fila(2, 40, 'MOOC', null, 50)])[2].centro_id).toBeNull();
  const t = calc([fila(1, 10, 'GII', A, 22.5), fila(1, 20, 'GEP', B, 7.25), fila(1, 11, 'MII', A, 0.1)])[1];
  const cent = x => Math.round(x * 100);
  expect(cent(t.horas)).toBe(2985);
  expect(t.por_titulacion.reduce((s, x) => s + cent(x.horas), 0)).toBe(2985);
  expect(t.por_centro.reduce((s, x) => s + cent(x.horas), 0)).toBe(2985);
});
test('explicar', () => {
  const m = calc([fila(1, 10, 'GII', A, 30, 1), fila(1, 11, 'MII', A, 30, 3)])[1];
  expect(M.explicar(m).titulacion).toMatch(/más asignaturas/);
});
