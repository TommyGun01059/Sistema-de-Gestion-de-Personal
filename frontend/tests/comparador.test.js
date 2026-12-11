/* Comparador y exportación (E5): mismos casos que backend/tests/ComparadorTest.php */
const C = require('../js/comparador.js');

const despacho = (id, centro, cc, edif, ec, asignados, libres, fijos = 0) => ({
  despacho_id: id, codigo: 'D' + id, capacidad: asignados + libres + fijos, centro_id: centro, centro_codigo: cc, edificio_id: edif, edificio_codigo: ec,
  planta_numero: 0, asignados, fijos, libres, fuera: 0, puestos: []
});
const resumen = (centros, totales = {}) => ({
  totales: Object.assign({ alcance: 0, asignados: 0, sin_plaza: 0, excluidos: 0, mantienen: 0, cambian: 0, nuevos: 0, pierden: 0, puestos_bolsa: 0,
    puestos_fijos: 0, puestos_libres: 0, puestos_fuera: 0, desajuste_actual: 0, desajuste_escenario: 0, sin_centro: 0 }, totales),
  por_centro: centros.map(([id, cod, demanda, asig, sin, bolsa, libres, fijos]) => ({ centro_id: id, codigo: cod, nombre: 'Centro ' + cod, demanda,
    asignados: asig, sin_plaza: sin, puestos_bolsa: bolsa, puestos_libres: libres, puestos_fijos: fijos, balance: bolsa - demanda })),
  por_nivel: []
});
const docente = (id, estado, puesto, orden = 1) => ({
  docente_id: id, identificador: 'D' + String(id).padStart(4, '0'), nombre: 'Docente ' + id, categoria_codigo: 'TU', departamento_codigo: 'DEP',
  departamento_nombre: 'Departamento', orden, estado, cambio: estado === 'asignado' ? 'nuevo' : 'sin_cambio', zona_centro_codigo: 'C1', actual: null,
  propuesto: puesto === null ? null : { puesto_id: puesto, numero: 1, despacho_id: puesto, despacho_codigo: 'D' + puesto, edificio_codigo: 'E', centro_id: 1, centro_codigo: 'C1' }
});
const escenario = (id, res, desp, docs, curso = '2026/27', viejo = false) => ({
  cabecera: { id, nombre: 'Esc ' + id, curso_academico: curso, politica: 'titulacion', parametros: { politica: 'titulacion', departamentos_aparte: [], mantener: true },
    creado: '2026-12-01 10:00:00', conservado: false, desactualizado: viejo, resumen: res },
  resultado: { docentes: docs, despachos: desp }
});

test('despachos necesarios: primero los que más puestos tienen', () => {
  expect(C.despachosNecesarios([3, 2], 0)).toBe(0);
  expect(C.despachosNecesarios([1, 3, 2], 3)).toBe(1);
  expect(C.despachosNecesarios([1, 3, 2], 4)).toBe(2);
  expect(C.despachosNecesarios([1, 3, 2], 6)).toBe(3);
  expect(C.despachosNecesarios([1, 3, 2], 50)).toBe(3);
  expect(C.despachosNecesarios([], 4)).toBe(0);
});

test('tablas por centro, total y edificio', () => {
  const t = C.tablas(resumen([[1, 'C1', 4, 4, 0, 6, 2, 1], [2, 'C2', 5, 3, 2, 3, 0, 0]]), [
    despacho(1, 1, 'C1', 10, 'E1', 3, 0, 1), despacho(2, 1, 'C1', 10, 'E1', 1, 1), despacho(3, 1, 'C1', 11, 'E2', 0, 1),
    despacho(4, 2, 'C2', 20, 'E3', 3, 0), despacho(5, 2, 'C2', 20, 'E3', 0, 0, 2)
  ]);
  const [c1, c2] = t.por_centro;
  expect(c1).toMatchObject({ codigo: 'C1', despachos_total: 3, despachos_disponibles: 3, despachos_usados: 2, despachos_vacios: 1, despachos_necesarios: 2,
    despachos_sobrantes: 1, deficit_puestos: 0, ocupacion: 66.7 });
  expect(c2).toMatchObject({ despachos_total: 2, despachos_disponibles: 1, despachos_necesarios: 1, deficit_puestos: 2, balance: -2 });
  expect(t.total).toMatchObject({ codigo: 'TOTAL', demanda: 9, puestos_disponibles: 9, despachos_necesarios: 3, deficit_puestos: 2, ocupacion: 77.8 });
  expect(t.por_edificio.map(e => e.codigo)).toEqual(['E1', 'E2', 'E3']);
  expect(t.por_edificio.map(e => e.puestos_disponibles)).toEqual([5, 1, 3]);
});

test('comparar: diferencias respecto a A, avisos y docentes distintos', () => {
  const desp = [despacho(1, 1, 'C1', 10, 'E1', 1, 1)];
  const a = escenario(10, resumen([[1, 'C1', 2, 1, 1, 2, 1, 0]], { asignados: 1, sin_plaza: 1 }), desp,
    [docente(1, 'asignado', 100, 1), docente(2, 'sin_plaza', null, 2), docente(3, 'asignado', 101, 3)]);
  const b = escenario(11, resumen([[1, 'C1', 2, 2, 0, 2, 0, 0]], { asignados: 2, sin_plaza: 0 }), desp,
    [docente(1, 'asignado', 100, 1), docente(2, 'asignado', 102, 2), docente(3, 'asignado', 101, 3)]);
  const c = escenario(12, resumen([[1, 'C1', 2, 1, 1, 2, 1, 0]], { asignados: 1, sin_plaza: 1 }), desp,
    [docente(1, 'asignado', 100, 1), docente(2, 'sin_plaza', null, 2)], '2025/26', true);
  const r = C.comparar([a, b, c]);
  const ind = Object.fromEntries(r.indicadores.map(x => [x.clave, x]));
  expect(r.indicadores.map(x => x.clave)).toEqual(C.INDICADORES.map(x => x[0]));
  expect(ind.asignados.valores).toEqual([1, 2, 1]);
  expect(ind.asignados.diferencias).toEqual([null, 1, 0]);
  expect(ind.sin_plaza.diferencias).toEqual([null, -1, 0]);
  expect(ind.despachos_necesarios.sentido).toBe(0);
  expect(r.avisos).toHaveLength(2);
  expect(r.docentes).toEqual({ total: 3, distintos: 2, iguales: 1 });
  const docs = C.docentes([a, b, c]);
  expect(docs.map(d => d.distinto)).toEqual([false, true, true]);
  expect(docs[2].valores[2]).toBeNull();
});

test('CSV con BOM, «;», comillas y fórmulas neutralizadas (igual que en PHP)', () => {
  const csv = C.csv('Prueba', [['Clave', 'valor']], [
    ['Sección', ['A', 'B', 'C', 'D', 'E', 'F'], [['=SUMA(A1)', 'texto; con "comillas"', -3, '+2', 69.8, '@x'], ['-', null, true, '', 0, 'línea\ndos']]]
  ]);
  const l = csv.split('\r\n');
  expect(csv.startsWith('﻿PODSpace · Prueba\r\n')).toBe(true);
  expect(l[5]).toBe("'=SUMA(A1);\"texto; con \"\"comillas\"\"\";-3;+2;69,8;'@x");
  expect(l[6].startsWith("'-;;Sí;;0;\"línea\ndos\"")).toBe(true);
});

test('informe HTML del modo demo: escapa el contenido y marca el total', () => {
  const h = C.informeHtml('Prueba <x>', [['Clave', '<b>']], [['Tabla', ['Centro', 'N'], [['ESEI', 3], ['TOTAL', 3]]], ['Vacía', ['X'], []]], 'pie');
  expect(h).toContain('&lt;b&gt;');
  expect(h).not.toContain('<b>');
  expect(h).toContain('<strong>TOTAL</strong>');
  expect(h).toContain('Sin filas.');
  expect(h).toContain('size:A4 landscape');
});
