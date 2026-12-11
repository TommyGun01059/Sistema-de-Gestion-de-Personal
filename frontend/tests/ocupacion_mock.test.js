/* Modo demo · E3: informe de ocupación, mayoría y vínculo puesto–docente en el servidor simulado */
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

const CLASES = ['docente_pod', 'investigador', 'sin_pod', 'reservado', 'libre'];
describe.each([{}, { centro_id: '1' }, { edificio_id: '2' }, { titulacion_id: '1' }, { estado: 'parcial' }, { clase: 'libre' }, { desajustes: 'si' }, { q: 'docente' }])(
  'resumen = detalle con %j', (f) => {
    test('totales, centros, edificios y desajustes cuadran', () => {
      const r = llamar('ocupacion', 'RESUMEN', f).cuerpo.datos;
      const t = r.totales;
      const puestos = todas('ocupacion', 'PUESTOS', f);
      expect(puestos.length).toBe(t.puestos);
      CLASES.forEach(c => expect(puestos.filter(x => x.clase === c).length).toBe(t[c]));
      expect(CLASES.reduce((s, c) => s + t[c], 0)).toBe(t.puestos);
      ['puestos', 'despachos', 'ocupados', 'con_desajuste'].concat(CLASES).forEach(k => {
        expect(r.por_centro.reduce((s, x) => s + x[k], 0)).toBe(t[k]);
        expect(r.por_edificio.reduce((s, x) => s + x[k], 0)).toBe(t[k]);
      });
      expect(todas('ocupacion', 'DESPACHOS', f).length).toBe(t.despachos);
      expect(todas('ocupacion', 'DESAJUSTES', f).length).toBe(Object.values(r.desajustes).reduce((a, b) => a + b, 0));
    });
  });

test('los datos demo muestran todas las clases y todos los desajustes', () => {
  const r = llamar('ocupacion', 'RESUMEN').cuerpo.datos;
  ['docente_pod', 'investigador', 'sin_pod', 'reservado', 'libre'].forEach(c => expect(r.totales[c]).toBeGreaterThan(0));
  Object.keys(r.desajustes).forEach(k => expect(r.desajustes[k]).toBeGreaterThan(0));
});

test('mayoría: población por centro coherente y filtro de empates', () => {
  const c = llamar('mayoria', 'CENTROS').cuerpo.datos;
  const lista = todas('mayoria', 'SEARCH');
  expect(c.docentes_con_pod).toBe(lista.length);
  expect(c.centros.reduce((s, x) => s + x.docentes_adscritos, 0) + c.docentes_sin_centro).toBe(lista.length);
  const emp = todas('mayoria', 'SEARCH_BY', { empate: 'si' });
  expect(emp.length).toBeGreaterThan(0);
  emp.forEach(d => expect(d.empate_titulacion || d.empate_centro).toBe(true));
  expect(llamar('mayoria', 'SEARCH_BY', { centro_id: 'x' }).estado).toBe(422);
});

test('vínculo puesto–docente como en la API', () => {
  const libre = llamar('puesto', 'SEARCH_BY', { estado: 'libre', tam_pagina: '1' }).cuerpo.datos[0];
  const doc = todas('mayoria', 'SEARCH')[0];
  let r = llamar('puesto', 'EDIT', { id: libre.id, estado: 'ocupado', docente_id: doc.id });
  expect(r.estado).toBe(200);
  expect([r.cuerpo.datos.ocupante, r.cuerpo.datos.tipo_ocupante, r.cuerpo.datos.docente_id]).toEqual([doc.nombre, 'docente', doc.id]);
  r = llamar('puesto', 'EDIT', { id: libre.id, ocupante: 'Persona externa' });
  expect(r.cuerpo.datos.docente_id).toBeNull();
  llamar('puesto', 'EDIT', { id: libre.id, ocupante: doc.nombre.toUpperCase() });
  expect(llamar('ocupacion', 'VINCULAR').cuerpo.datos.vinculados).toBeGreaterThanOrEqual(1);
  const o = llamar('despacho', 'OCUPACION', { id: libre.despacho_id }).cuerpo.datos.puestos.find(p => p.id === libre.id);
  expect([o.docente_id, o.clase]).toEqual([doc.id, 'docente_pod']);
  expect(llamar('puesto', 'EDIT', { id: libre.id, docente_id: 99999 }).estado).toBe(422);
  r = llamar('puesto', 'EDIT', { id: libre.id, estado: 'libre' });
  expect(r.cuerpo.datos.docente_id).toBeNull();
});

test('PING informa de la versión en curso (E5)', () => {
  expect(mock.atender('sistema', 'PING', {}, null).cuerpo.datos).toMatchObject({ entrega: 'E5', version: '5.0.0', esquema: 4 });
});
