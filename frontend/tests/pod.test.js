const fs = require('fs');
const path = require('path');
const pod = require('../js/pod.js');

const CAB = 'curso_academico;identificador;docente;email;categoria;departamento;titulacion;centro;cod_asignatura;asignatura;grupo;horas';
const bytes = (t) => new Uint8Array(Buffer.from(t, 'utf8'));
const fila = (id, asig, horas, extra = {}) => ['2026/27', id, extra.nombre || 'Docente ' + id, '', 'TU', 'Informática', 'Grado en Ingeniería Informática', 'ESEI', asig, 'Asig ' + asig, extra.grupo || 'T1', horas].join(';');

describe('lectura del fichero', () => {
  test('detecta UTF-8, BOM, Windows-1252 y UTF-16', () => {
    const t = CAB + '\r\n' + fila('D1', 'A1', '10', { nombre: 'José Núñez' }) + '\r\n';
    expect(pod.decodificar(bytes(t)).codificacion).toBe('UTF-8');
    expect(pod.decodificar(new Uint8Array([0xEF, 0xBB, 0xBF, ...bytes(t)])).texto.startsWith('curso')).toBe(true);
    const latin = new Uint8Array(Buffer.from(t.replace('é', 'é'), 'latin1'));
    const d = pod.decodificar(latin);
    expect(d.codificacion).toBe('Windows-1252');
    expect(d.texto).toContain('José Núñez');
    const u16 = new Uint8Array([0xFF, 0xFE, ...Buffer.from(t, 'utf16le')]);
    expect(pod.decodificar(u16).codificacion).toBe('UTF-16LE');
  });

  test('elige el separador que más aparece en la cabecera', () => {
    expect(pod.detectarSeparador('a;b;c')).toBe(';');
    expect(pod.detectarSeparador('"x;y",b,c')).toBe(',');
    expect(pod.detectarSeparador('a\tb\tc')).toBe('\t');
    expect(() => pod.detectarSeparador('sin separador')).toThrow(/separador/);
  });

  test('CSV con comillas, separadores y saltos de línea dentro', () => {
    const filas = [];
    pod.recorrerCsv('a,"b, c","d ""e"""\n"línea 1\nlínea 2",x,\n', ',', (f) => { filas.push(f); });
    expect(filas).toEqual([['a', 'b, c', 'd "e"'], ['línea 1\nlínea 2', 'x', '']]);
  });

  test('cabecera, vista previa y mapeo automático con alias', () => {
    const t = 'Horas lectivas;Materia;Código asignatura;NIF;Profesor/a;Categoría profesional;Dpto;Plan de estudios;Otra\n45;Cálculo;A1;d9;Ana;CU;Mat;Grado;x\n';
    const c = pod.leerCabecera(bytes(t), 5);
    expect(c.total_filas).toBe(1);
    const m = pod.mapearColumnas(c.cabecera, {});
    expect(m.horas).toBe(0);
    expect(m.docente_identificador).toBe(3);
    expect(m.titulacion).toBe(7);
    expect(m.centro).toBeNull();
    expect(pod.mapearColumnas(c.cabecera, { centro: 'Otra' }).centro).toBe(8);
  });
});

describe('análisis completo', () => {
  test('rechaza filas inválidas con su motivo y avisa de incoherencias', () => {
    const t = [CAB, fila('D1', 'A1', '30'), fila('D1', 'A1', '30'), fila('', 'A2', '5'), fila('D2', 'A3', 'abc'),
      fila('D3', 'A4', '301'), fila('D7', 'A8', '10', { nombre: 'Ana' }), fila('D7', 'A9', '10', { nombre: 'Ana María' })].join('\n');
    const a = pod.analizar(bytes(t), { curso: '2026/27' });
    expect(a.resumen).toMatchObject({ filas_total: 7, filas_validas: 3, filas_rechazadas: 4, avisos: 1 });
    expect(a.inconsistencias.map(i => [i.fila, i.campo, i.nivel])).toEqual([
      [3, 'asignatura_codigo', 'error'], [4, 'docente_identificador', 'error'], [5, 'horas', 'error'], [6, 'horas', 'error'], [8, 'docente_nombre', 'aviso']
    ]);
    expect(a.docentes.D1.horas).toBe(30);
  });

  test('errores de estructura con la cabecera para el mapeo manual', () => {
    try { pod.analizar(bytes('nombre;horas\nAna;3\n'), { curso: '2026/27' }); throw new Error('no falla'); } catch (e) {
      expect(e.codigo).toBe('ESTRUCTURA_INVALIDA');
      expect(e.extra.estructura.cabecera).toEqual(['nombre', 'horas']);
      expect(Object.keys(e.errores)).toContain('docente_identificador');
    }
    expect(() => pod.analizar(bytes(''), {})).toThrow(/vacío/);
    expect(() => pod.analizar(bytes(CAB + '\n'), { curso: '2026/27' })).toThrow(/solo tiene la cabecera/);
  });

  test('los ficheros de ejemplo dan lo esperado', () => {
    const leer = (f) => new Uint8Array(fs.readFileSync(path.join(__dirname, '..', 'plantillas', f)));
    const demo = pod.analizar(leer('pod_ejemplo.csv'), {});
    expect(demo.curso).toBe('2026/27');
    expect(demo.resumen).toMatchObject({ filas_validas: 433, filas_rechazadas: 0, docentes: 96, horas_totales: 16927.5 });
    const err = pod.analizar(leer('pod_ejemplo_con_errores.csv'), { curso: '2026/27' });
    expect(err.estructura.codificacion).toBe('Windows-1252');
    expect(err.resumen).toMatchObject({ filas_total: 73, filas_validas: 65, filas_rechazadas: 8, avisos: 2 });
  });

  test('tabla extensa (20.000 filas) en poco tiempo', () => {
    const l = [CAB];
    for (let i = 0; i < 20000; i++) { l.push(fila('D' + (i % 2500), 'A' + (i % 900), '7,5', { grupo: 'G' + Math.floor(i / 2500) })); }
    const t0 = Date.now();
    const a = pod.analizar(bytes(l.join('\n')), { curso: '2026/27' });
    expect(a.resumen.filas_validas).toBe(20000);
    expect(a.resumen.horas_totales).toBe(150000);
    expect(Date.now() - t0).toBeLessThan(5000);
  });
});

describe('texto', () => {
  test('normalizar, códigos y parecido (como Texto.php)', () => {
    expect(pod.normalizar('  Dpto. de Informática ')).toBe('dpto de informatica');
    expect(pod.codigoDesde('Ingeniería de Sistemas y Automática')).toBe('ISA');
    expect(pod.codigoDesde('inf')).toBe('INF');
    expect(pod.codigoDesde('Informática')).toBe('INFORMATICA');
    expect(pod.parecido('Dpto. de Informática', 'Informática')).toBe(90);
    expect(pod.parecido('Matemáticas', 'Matemáticas')).toBe(100);
    expect(pod.parecido('Física', 'Química')).toBeLessThan(85);
  });
  test('curso académico', () => {
    expect(pod.cursoValido('2026/27')).toBe(true);
    expect(pod.cursoValido('2099/00')).toBe(true);
    expect(pod.cursoValido('2026/28')).toBe(false);
    expect(pod.cursoValido('26/27')).toBe(false);
  });
  test('informe CSV con BOM y comillas', () => {
    const c = pod.inconsistenciasCsv([{ fila: 2, nivel: 'error', campo: 'horas', valor: 'a;b', motivo: 'x "y"' }]);
    expect(c.charCodeAt(0)).toBe(0xFEFF);
    expect(c).toContain('2;error;horas;"a;b";"x ""y"""');
  });
});
