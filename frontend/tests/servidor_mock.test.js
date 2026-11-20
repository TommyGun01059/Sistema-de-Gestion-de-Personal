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

describe('censo docente (E2) en modo demo', () => {
  const fs = require('fs');
  const path = require('path');
  const b64 = (f) => fs.readFileSync(path.join(__dirname, '..', 'plantillas', f)).toString('base64');

  test('la semilla trae el POD de ejemplo cargado', () => {
    const r = llamar('censo', 'RESUMEN');
    expect(r.cuerpo.datos).toMatchObject({ curso_academico: '2026/27', docentes: 96, docentes_con_pod: 96, horas_totales: 16927.5 });
    expect(llamar('docente', 'SEARCH').cuerpo.paginacion.total).toBe(96);
  });

  test('VALIDAR → conciliación → APLICAR (modo actualizar)', () => {
    const v = llamar('importacion', 'VALIDAR', { contenido_base64: b64('pod_ejemplo_con_errores.csv'), nombre_fichero: 'e.csv', curso_academico: '2026/27' });
    expect(v.estado).toBe(201);
    const c = v.cuerpo.datos.conciliacion;
    const dpto = c.items.find(i => i.clave === 'departamento:dpto de informatica');
    expect(dpto.propuesta).toEqual({ accion: 'asignar', id: expect.any(Number) });
    expect(c.items.find(i => i.entidad === 'docente')).toBeUndefined();
    const a = llamar('importacion', 'APLICAR', { id: v.cuerpo.datos.id, modo: 'actualizar' });
    expect(a.cuerpo.datos).toMatchObject({ filas_cargadas: 65, horas_totales: 2782.5, docentes_nuevos: 2, categorias_creadas: 1 });
    expect(llamar('censo', 'RESUMEN').cuerpo.datos.horas_totales).toBe(17167.5);
    expect(llamar('importacion', 'APLICAR', { id: v.cuerpo.datos.id }).cuerpo.codigo).toBe('IMPORTACION_NO_PENDIENTE');
  });

  test('modo sustituir deja sin horas a los que no vienen en el fichero', () => {
    const v = llamar('importacion', 'VALIDAR', { contenido_base64: b64('pod_ejemplo_con_errores.csv'), curso_academico: '2026/27' });
    const a = llamar('importacion', 'APLICAR', { id: v.cuerpo.datos.id, modo: 'sustituir' });
    expect(a.cuerpo.datos.filas_reemplazadas).toBe(433);
    expect(llamar('censo', 'RESUMEN').cuerpo.datos.docentes_con_pod).toBe(15);
    expect(llamar('docente', 'SEARCH_BY', { con_pod: 'no' }).cuerpo.paginacion.total).toBe(83);
  });

  test('decisión no válida y estructura incorrecta', () => {
    const v = llamar('importacion', 'VALIDAR', { contenido_base64: b64('pod_ejemplo_con_errores.csv'), curso_academico: '2026/27' });
    const r = llamar('importacion', 'APLICAR', { id: v.cuerpo.datos.id, decisiones: { 'centro:facultad de derecho': { accion: 'crear' } } });
    expect(r.estado).toBe(422);
    expect(r.cuerpo.codigo).toBe('DECISION_NO_VALIDA');
    const e = llamar('importacion', 'VALIDAR', { contenido: 'nombre;horas\nAna;1\n', curso_academico: '2026/27' });
    expect(e.cuerpo.codigo).toBe('ESTRUCTURA_INVALIDA');
    expect(e.cuerpo.estructura.cabecera).toEqual(['nombre', 'horas']);
  });

  test('filtros, detalle y dependencias del censo', () => {
    const tit = llamar('titulacion', 'SEARCH_BY', { q: 'GEI' }).cuerpo.datos[0];
    llamar('docente', 'SEARCH_BY', { titulacion_id: tit.id, tam_pagina: 100 }).cuerpo.datos.forEach(d => expect(d.titulaciones).toContain('GEI'));
    const d = llamar('docente', 'SHOWCURRENT', { id: 1 }).cuerpo.datos;
    expect(d.desglose.reduce((s, x) => s + x.horas, 0)).toBeCloseTo(d.horas);
    expect(llamar('docente', 'DELETE', { id: 1 }).estado).toBe(409);
    expect(llamar('departamento', 'DELETE', { id: 1 }).cuerpo.codigo).toBe('TIENE_DEPENDENCIAS');
    const centro = llamar('centro', 'SEARCH_BY', { codigo: 'FCED' }).cuerpo.datos[0];
    expect(llamar('centro', 'DELETE', { id: centro.id }).cuerpo.mensaje).toMatch(/titulación/);
    const base = { docente_id: 1, asignatura_id: 1, curso_academico: '2026/27', horas: '7,5' };
    expect(llamar('docencia', 'ADD', base).estado).toBe(201);
    expect(llamar('docencia', 'ADD', base).cuerpo.codigo).toBe('DUPLICADO');
    expect(llamar('docencia', 'ADD', Object.assign({}, base, { curso_academico: '2026/28' })).estado).toBe(422);
  });
});
