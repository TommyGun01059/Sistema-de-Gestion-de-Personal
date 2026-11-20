const v = require('../js/validacion.js');

describe('validacion · despacho', () => {
  const base = { planta_id: 3, codigo: '1.05', capacidad: 2, tipologia: 'compartido' };

  test('datos correctos pasan y se normalizan', () => {
    const r = v.validar('despacho', { ...base, codigo: ' 1.05 ', capacidad: '2' });
    expect(r.valido).toBe(true);
    expect(r.limpios.codigo).toBe('1.05');
    expect(r.limpios.capacidad).toBe(2);
  });

  test('capacidad 0 no es válida', () => {
    const r = v.validar('despacho', { ...base, capacidad: 0 });
    expect(r.valido).toBe(false);
    expect(r.errores.capacidad).toMatch(/entre 1 y 12/);
  });

  test('capacidad respeta el máximo de configuración', () => {
    expect(v.validar('despacho', { ...base, capacidad: 9 }, { capacidadMaxima: 8 }).errores.capacidad).toMatch(/entre 1 y 8/);
    expect(v.validar('despacho', { ...base, capacidad: 8 }, { capacidadMaxima: 8 }).valido).toBe(true);
  });

  test('tipología fuera del catálogo', () => {
    const r = v.validar('despacho', { ...base, tipologia: 'sala' });
    expect(r.errores.tipologia).toBeDefined();
  });

  test('obligatorios ausentes en ADD', () => {
    const r = v.validar('despacho', {});
    expect(Object.keys(r.errores).sort()).toEqual(['capacidad', 'codigo', 'planta_id', 'tipologia']);
  });

  test('puesto ocupado exige ocupante y tipo; libre los vacía', () => {
    const oc = v.validar('puesto', { despacho_id: 1, numero: 1, estado: 'ocupado' });
    expect(Object.keys(oc.errores).sort()).toEqual(['ocupante', 'tipo_ocupante']);
    const li = v.validar('puesto', { despacho_id: 1, numero: 1, estado: 'libre', ocupante: 'X', tipo_ocupante: 'pas' });
    expect(li.valido).toBe(true);
    expect(li.limpios.ocupante).toBeNull();
  });
});

describe('validacion · centro', () => {
  test('el código se pasa a mayúsculas', () => {
    const r = v.validar('centro', { codigo: 'esei', nombre: 'Escola', campus: 'Ourense' });
    expect(r.valido).toBe(true);
    expect(r.limpios.codigo).toBe('ESEI');
  });
  test('código con espacios no es válido', () => {
    const r = v.validar('centro', { codigo: 'E S', nombre: 'x', campus: 'y' });
    expect(r.errores.codigo).toBeDefined();
  });
  test('entidad desconocida lanza error', () => {
    expect(() => v.campos('aula')).toThrow(/desconocida/);
  });
});

describe('validacion · censo (E2)', () => {
  test('docente: identificador en mayúsculas y correo en minúsculas', () => {
    const r = v.validar('docente', { identificador: 'd0001', nombre: 'Ana', email: 'ANA@EJEMPLO.EDU', categoria_id: 1, departamento_id: 2 });
    expect(r.valido).toBe(true);
    expect(r.limpios.identificador).toBe('D0001');
    expect(r.limpios.email).toBe('ana@ejemplo.edu');
    expect(v.validar('docente', { identificador: 'D 1', nombre: 'A', categoria_id: 1, departamento_id: 1 }).errores.identificador).toBeDefined();
  });
  test('docencia: horas con coma y curso consecutivo', () => {
    const ok = v.validar('docencia', { docente_id: 1, asignatura_id: 2, curso_academico: '2026/27', horas: '22,5' });
    expect(ok.valido).toBe(true);
    expect(ok.limpios.horas).toBe(22.5);
    expect(v.validar('docencia', { docente_id: 1, asignatura_id: 2, curso_academico: '2026/28', horas: 1 }).errores.curso_academico).toMatch(/consecutivos/);
    expect(v.validar('docencia', { docente_id: 1, asignatura_id: 2, curso_academico: '2026/27', horas: 0 }).errores.horas).toBeDefined();
  });
});
