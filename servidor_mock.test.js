const mock = require('../js/mock/servidor_mock.js');

let token;
const llamar = (c, a, params) => mock.atender(c, a, params || {}, token);

beforeEach(() => {
  mock._reiniciarMemoria();
  const r = mock.atender('auth', 'LOGIN', mock.credenciales, null);
  expect(r.estado).toBe(200);
  token = r.cuerpo.datos.token;
});

describe('autenticación', () => {
  test('sin token → 401 TOKEN_AUSENTE', () => {
    const r = mock.atender('centro', 'SEARCH', {}, null);
    expect(r.estado).toBe(401);
    expect(r.cuerpo.codigo).toBe('TOKEN_AUSENTE');
  });
  test('token inválido → 401', () => {
    expect(mock.atender('centro', 'SEARCH', {}, 'xxx').estado).toBe(401);
  });
  test('clave incorrecta → 401', () => {
    expect(mock.atender('auth', 'LOGIN', { login: 'demo', clave: 'mal' }, null).estado).toBe(401);
  });
  test('tras LOGOUT el token deja de valer', () => {
    llamar('auth', 'LOGOUT');
    expect(llamar('centro', 'SEARCH').estado).toBe(401);
  });
});

describe('inventario', () => {
  test('SEARCH paginada de despachos (datos demo)', () => {
    const r = llamar('despacho', 'SEARCH', { pagina: 2, tam_pagina: 10 });
    expect(r.estado).toBe(200);
    expect(r.cuerpo.ok).toBe(true);
    expect(r.cuerpo.datos).toHaveLength(10);
    expect(r.cuerpo.paginacion).toMatchObject({ pagina: 2, total: 47, paginas: 5 });
  });

  test('ADD de centro con código duplicado → 409', () => {
    const r = llamar('centro', 'ADD', { codigo: 'esei', nombre: 'Otro', campus: 'Ourense' });
    expect(r.estado).toBe(409);
  });

  test('ADD con datos no válidos → 422 con errores por campo', () => {
    const r = llamar('despacho', 'ADD', { planta_id: 1, codigo: '9.99', capacidad: 0, tipologia: 'individual' });
    expect(r.estado).toBe(422);
    expect(r.cuerpo.errores.capacidad).toBeDefined();
  });

  test('ADD con planta inexistente → error de referencia', () => {
    const r = llamar('despacho', 'ADD', { planta_id: 99999, codigo: '9.99', capacidad: 1, tipologia: 'individual' });
    expect([404, 422]).toContain(r.estado);
  });

  test('DELETE de centro con edificios → 409 TIENE_DEPENDENCIAS', () => {
    const c = llamar('centro', 'SEARCH').cuerpo.datos[0];
    const r = llamar('centro', 'DELETE', { id: c.id });
    expect(r.estado).toBe(409);
    expect(r.cuerpo.codigo).toBe('TIENE_DEPENDENCIAS');
  });

  test('nuevo despacho crea tantos puestos como capacidad', () => {
    const planta = llamar('planta', 'SEARCH', { tam_pagina: 1 }).cuerpo.datos[0];
    const d = llamar('despacho', 'ADD', { planta_id: planta.id, codigo: 'T.01', capacidad: 3, tipologia: 'compartido' });
    expect(d.estado).toBe(201);
    const oc = llamar('despacho', 'OCUPACION', { id: d.cuerpo.datos.id });
    expect(oc.cuerpo.datos.puestos).toHaveLength(3);
  });

  test('reglas de capacidad y puestos', () => {
    const planta = llamar('planta', 'SEARCH', { tam_pagina: 1 }).cuerpo.datos[0];
    const id = llamar('despacho', 'ADD', { planta_id: planta.id, codigo: 'T.02', capacidad: 2, tipologia: 'compartido' }).cuerpo.datos.id;
    const puestos = llamar('despacho', 'OCUPACION', { id }).cuerpo.datos.puestos;

    // ocupado sin ocupante no vale
    expect(llamar('puesto', 'EDIT', { id: puestos[0].id, estado: 'ocupado' }).estado).toBe(422);
    // ocupar los dos
    puestos.forEach((p, i) => {
      expect(llamar('puesto', 'EDIT', { id: p.id, estado: 'ocupado', ocupante: 'Docente ' + i, tipo_ocupante: 'docente' }).estado).toBe(200);
    });
    // no se puede bajar la capacidad por debajo de lo ocupado
    const bajar = llamar('despacho', 'EDIT', { id, capacidad: 1 });
    expect(bajar.estado).toBe(409);
    expect(bajar.cuerpo.codigo).toBe('CAPACIDAD_INSUFICIENTE');
    // despacho lleno no admite más puestos
    expect(llamar('puesto', 'ADD', { despacho_id: id, numero: 3, estado: 'libre' }).cuerpo.codigo).toBe('CAPACIDAD_COMPLETA');
    // ni se puede borrar con puestos en uso
    expect(llamar('despacho', 'DELETE', { id }).cuerpo.codigo).toBe('DESPACHO_OCUPADO');
    // un puesto en uso no se borra
    expect(llamar('puesto', 'DELETE', { id: puestos[0].id }).cuerpo.codigo).toBe('PUESTO_EN_USO');
    // subir capacidad añade un puesto libre
    expect(llamar('despacho', 'EDIT', { id, capacidad: 3 }).estado).toBe(200);
    expect(llamar('despacho', 'OCUPACION', { id }).cuerpo.datos.puestos).toHaveLength(3);
  });

  test('SEARCH_BY con filtro de ocupación', () => {
    const r = llamar('despacho', 'SEARCH_BY', { ocupacion: 'libre', tam_pagina: 100 });
    expect(r.estado).toBe(200);
    r.cuerpo.datos.forEach(d => expect(Number(d.puestos_ocupados || 0)).toBe(0));
  });

  test('acción desconocida → 400', () => {
    expect([400, 404, 405]).toContain(llamar('centro', 'VOLAR').estado);
  });
});
