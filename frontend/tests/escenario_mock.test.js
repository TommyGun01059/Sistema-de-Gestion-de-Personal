/* Modo demo · E4: asignación y escenarios en el servidor simulado */
const mock = require('../js/mock/servidor_mock.js');
let token;
const llamar = (c, a, p) => mock.atender(c, a, p || {}, token);
const todas = (c, a, p) => {
  let l = [];
  for (let n = 1; ; n++) {
    const r = llamar(c, a, Object.assign({}, p, { pagina: String(n), tam_pagina: '100' }));
    expect(r.estado).toBe(200);
    l = l.concat(r.cuerpo.datos);
    if (r.cuerpo.paginacion.pagina >= r.cuerpo.paginacion.paginas) { return l; }
  }
};
beforeEach(() => {
  mock._reiniciarMemoria();
  token = mock.atender('auth', 'LOGIN', mock.credenciales, null).cuerpo.datos.token;
});

describe.each([{ politica: 'titulacion' }, { politica: 'departamento' }, { politica: 'titulacion', departamentos_aparte: 'MATEMATICAS' }, { politica: 'titulacion', mantener: 'no' }])(
  'ninguna regla violada con %j', (p) => {
    test('exclusión, capacidad, centro y prioridad', () => {
      const c = llamar('asignacion', 'CALCULAR', p);
      expect(c.estado).toBe(201);
      const t = c.cuerpo.datos.resumen.totales;
      const docs = todas('escenario', 'DOCENTES', { id: String(c.cuerpo.datos.id) });
      const desp = todas('escenario', 'DESPACHOS', { id: String(c.cuerpo.datos.id) });
      expect(t.excluidos).toBe(4);
      expect(t.asignados + t.sin_plaza + t.excluidos).toBe(docs.length);
      docs.forEach(d => expect(d.estado === 'excluido').toBe(d.categoria_codigo === 'VIS' && !d.tutorias));
      desp.forEach(d => expect(d.asignados + d.fijos).toBeLessThanOrEqual(d.capacidad));
      docs.filter(d => d.propuesto).forEach(d => expect(d.propuesto.centro_id).toBe(d.zona_centro_id));
      const ultimo = {}, primero = {};
      docs.forEach(d => {
        if (d.estado === 'asignado') { ultimo[d.zona_centro_id] = Math.max(ultimo[d.zona_centro_id] || 0, d.orden); }
        if (d.estado === 'sin_plaza') { primero[d.zona_centro_id] = Math.min(primero[d.zona_centro_id] || 1e9, d.orden); }
      });
      Object.keys(primero).forEach(z => expect(ultimo[z] || 0).toBeLessThan(primero[z]));
    });
  });

test('mismo resultado que la API real en los datos demo (por titulación: 69 asignados, 23 sin plaza, desajuste 52 → 23)', () => {
  const t = llamar('asignacion', 'CALCULAR', { politica: 'titulacion' }).cuerpo.datos.resumen.totales;
  expect(t).toMatchObject({ alcance: 96, asignados: 69, sin_plaza: 23, excluidos: 4, desajuste_actual: 52, desajuste_escenario: 23 });
});

test('cambio de política, vuelta exacta al anterior y aviso de desactualizado', () => {
  const a = llamar('asignacion', 'CALCULAR', { politica: 'titulacion' }).cuerpo.datos;
  const docsA = todas('escenario', 'DOCENTES', { id: String(a.id) });
  const b = llamar('asignacion', 'CALCULAR', { politica: 'departamento' }).cuerpo.datos;
  expect(b.resumen).not.toEqual(a.resumen);
  const libre = llamar('puesto', 'SEARCH_BY', { estado: 'libre', tam_pagina: '1' }).cuerpo.datos[0];
  llamar('puesto', 'EDIT', { id: libre.id, estado: 'reservado' });
  const vuelta = llamar('escenario', 'SHOWCURRENT', { id: String(a.id) }).cuerpo.datos;
  expect(vuelta.desactualizado).toBe(true);
  expect(vuelta.resumen).toEqual(a.resumen);
  expect(todas('escenario', 'DOCENTES', { id: String(a.id) })).toEqual(docsA);
});

test('historial: conservar, podar a 20 y borrar', () => {
  const c = llamar('asignacion', 'CALCULAR', { nombre: 'Junta' }).cuerpo.datos;
  expect(llamar('escenario', 'EDIT', { id: String(c.id), conservado: 'si' }).cuerpo.datos.conservado).toBe(true);
  for (let i = 0; i < 22; i++) { llamar('asignacion', 'CALCULAR', { politica: i % 2 ? 'titulacion' : 'departamento' }); }
  const l = todas('escenario', 'SEARCH');
  expect(l.length).toBe(21);
  expect(l.map(x => x.id)).toEqual(l.map(x => x.id).slice().sort((x, y) => y - x));
  expect(llamar('escenario', 'DELETE', { id: String(c.id) }).estado).toBe(200);
  expect(llamar('escenario', 'SHOWCURRENT', { id: String(c.id) }).estado).toBe(404);
});

test('tutorías en el censo y validaciones', () => {
  expect(todas('docente', 'SEARCH_BY', { tutorias: 'no' }).map(d => d.identificador)).toEqual(['D0002', 'D0060', 'D0090', 'D0095']);
  expect(llamar('docente', 'EDIT', { id: 2, tutorias: '2' }).estado).toBe(422);
  expect(llamar('asignacion', 'CALCULAR', { politica: 'otra' }).estado).toBe(422);
  expect(llamar('asignacion', 'CALCULAR', { departamentos_aparte: 'NO' }).estado).toBe(422);
});
