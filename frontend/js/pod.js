/*
 * PODSpace · Lectura y validación del POD en el navegador (E2)
 *
 * Réplica de backend/nucleo/ImportadorPod.php (analizar) y de backend/nucleo/Texto.php:
 *   · el asistente de carga la usa para la vista previa y el mapeo de columnas
 *     ANTES de subir el fichero (lectura de cabecera, separador y codificación);
 *   · el modo demo la usa para validar el POD entero sin servidor.
 * Los mensajes son los mismos que los del servidor. El servidor vuelve a validar siempre.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module !== 'undefined' && module.exports) { module.exports = modulo; }
  raiz.PS = raiz.PS || {};
  raiz.PS.pod = modulo;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var CAMPOS = [
    { campo: 'curso_academico', etiqueta: 'Curso académico', requerido: false, max: 7 },
    { campo: 'docente_identificador', etiqueta: 'Identificador del docente', requerido: true, max: 30 },
    { campo: 'docente_nombre', etiqueta: 'Docente', requerido: true, max: 150 },
    { campo: 'email', etiqueta: 'Correo', requerido: false, max: 150 },
    { campo: 'categoria', etiqueta: 'Categoría', requerido: true, max: 120 },
    { campo: 'departamento', etiqueta: 'Departamento', requerido: true, max: 150 },
    { campo: 'titulacion', etiqueta: 'Titulación', requerido: true, max: 200 },
    { campo: 'centro', etiqueta: 'Centro', requerido: false, max: 150 },
    { campo: 'asignatura_codigo', etiqueta: 'Código de asignatura', requerido: true, max: 30 },
    { campo: 'asignatura_nombre', etiqueta: 'Asignatura', requerido: false, max: 200 },
    { campo: 'grupo', etiqueta: 'Grupo', requerido: false, max: 20 },
    { campo: 'horas', etiqueta: 'Horas', requerido: true }
  ];
  var DEF = {};
  CAMPOS.forEach(function (c) { DEF[c.campo] = c; });

  /** Alias por defecto (los mismos que config.ejemplo.php → pod.columnas). */
  var ALIAS = {
    curso_academico: ['curso_academico', 'curso academico', 'ano academico', 'anio academico', 'academic year'],
    docente_identificador: ['identificador', 'id_docente', 'docente_id', 'codigo_docente', 'cod_docente', 'nif', 'dni', 'id_profesor'],
    docente_nombre: ['docente', 'nombre_docente', 'profesor', 'profesora', 'profesor_a', 'nombre', 'apellidos_nombre', 'apellidos y nombre', 'nombre completo'],
    email: ['email', 'correo', 'correo_electronico', 'e_mail'],
    categoria: ['categoria', 'categoria_profesional', 'figura', 'categoria docente', 'cuerpo'],
    departamento: ['departamento', 'dpto', 'depto', 'departamento_codigo', 'area_departamento'],
    titulacion: ['titulacion', 'grado', 'estudio', 'estudios', 'titulacion_codigo', 'plan', 'plan_estudios', 'plan de estudios'],
    centro: ['centro', 'codigo_centro', 'centro_codigo', 'facultad', 'escuela'],
    asignatura_codigo: ['cod_asignatura', 'codigo_asignatura', 'asignatura_codigo', 'id_asignatura', 'codigo'],
    asignatura_nombre: ['asignatura', 'nombre_asignatura', 'materia'],
    grupo: ['grupo', 'tipo_grupo', 'grupo_docencia'],
    horas: ['horas', 'horas_lectivas', 'horas_impartidas', 'h', 'horas_docencia']
  };
  var SEPARADORES = [[';', 'punto y coma'], [',', 'coma'], ['\t', 'tabulador'], ['|', 'barra vertical']];
  var PATRON_IDENTIFICADOR = /^[A-Z0-9._\/-]{1,30}$/;
  var PATRON_ASIGNATURA = /^[A-Z0-9._\/-]{1,30}$/;
  var PATRON_EMAIL = /^[^@\s"(),:;<>\[\]\\]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

  function ErrorPod(estado, codigo, mensaje, errores, extra) {
    this.estado = estado; this.codigo = codigo; this.mensaje = mensaje; this.message = mensaje;
    this.errores = errores || null; this.extra = extra || null;
  }

  // ================================================================ texto (como Texto.php)
  var SIN_TILDES = {
    'á': 'a', 'é': 'e', 'í': 'i', 'ó': 'o', 'ú': 'u', 'à': 'a', 'è': 'e', 'ì': 'i', 'ò': 'o', 'ù': 'u',
    'ä': 'a', 'ë': 'e', 'ï': 'i', 'ö': 'o', 'ü': 'u', 'â': 'a', 'ê': 'e', 'î': 'i', 'ô': 'o', 'û': 'u', 'ñ': 'n', 'ç': 'c',
    'Á': 'a', 'É': 'e', 'Í': 'i', 'Ó': 'o', 'Ú': 'u', 'À': 'a', 'È': 'e', 'Ì': 'i', 'Ò': 'o', 'Ù': 'u', 'Ä': 'a', 'Ë': 'e',
    'Ï': 'i', 'Ö': 'o', 'Ü': 'u', 'Â': 'a', 'Ê': 'e', 'Î': 'i', 'Ô': 'o', 'Û': 'u', 'Ñ': 'n', 'Ç': 'c', 'º': 'o', 'ª': 'a'
  };
  var VACIAS = ['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'a', 'o', 'u', 'da', 'do', 'das', 'dos', 'para', 'por', 'con'];

  function normalizar(s) {
    s = String(s === null || s === undefined ? '' : s).replace(/[^\u0000-\u007f]/g, function (c) { return SIN_TILDES[c] !== undefined ? SIN_TILDES[c] : c; });
    return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function clave(s) { return normalizar(s).replace(/ /g, '_'); }
  function trimPhp(s) { return String(s).replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''); }
  function recortar(s, n) { s = String(s); return s.length <= n ? s : s.slice(0, n); }
  function mayusculasAscii(s) { return String(s).replace(/[a-z]+/g, function (x) { return x.toUpperCase(); }); }

  function codigoDesde(valor, max) {
    max = max || 20;
    var limpio = trimPhp(valor);
    if (new RegExp('^[A-Za-z0-9_-]{1,' + max + '}$').test(limpio)) { return limpio.toUpperCase(); }
    var palabras = normalizar(limpio).split(' ').filter(function (p) { return p !== '' && VACIAS.indexOf(p) === -1; });
    var siglas = palabras.map(function (p) { return /^\d+$/.test(p) ? p : p.charAt(0); }).join('');
    if (siglas.length >= 2) { return siglas.toUpperCase().slice(0, max); }
    var base = normalizar(limpio).replace(/ /g, '_').toUpperCase();
    return (base || 'X').slice(0, max);
  }

  /** Port de similar_text() de PHP. */
  function similar(a, b) {
    if (!a.length || !b.length) { return 0; }
    var max = 0, pa = 0, pb = 0;
    for (var i = 0; i < a.length; i++) {
      for (var j = 0; j < b.length; j++) {
        var k = 0;
        while (i + k < a.length && j + k < b.length && a.charAt(i + k) === b.charAt(j + k)) { k++; }
        if (k > max) { max = k; pa = i; pb = j; }
      }
    }
    if (!max) { return 0; }
    return max + similar(a.slice(0, pa), b.slice(0, pb)) + similar(a.slice(pa + max), b.slice(pb + max));
  }
  function parecido(a, b) {
    a = normalizar(a); b = normalizar(b);
    if (!a || !b) { return 0; }
    if (a === b) { return 100; }
    if ((a.length >= 5 && b.indexOf(a) !== -1) || (b.length >= 5 && a.indexOf(b) !== -1)) { return 90; }
    return Math.round(similar(a, b) * 2 * 1000 / (a.length + b.length)) / 10;
  }

  function cursoValido(c) {
    var m = /^(\d{4})\/(\d{2})$/.exec(String(c || ''));
    return !!m && (parseInt(m[1], 10) + 1) % 100 === parseInt(m[2], 10);
  }

  // ================================================================ lectura del fichero
  /** bytes (Uint8Array) → { texto, codificacion } con saltos de línea \n. */
  function decodificar(bytes) {
    var texto, cod;
    function dec(enc, b, fatal) { return new TextDecoder(enc, { fatal: !!fatal }).decode(b); }
    if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
      texto = dec('utf-8', bytes.subarray(3)); cod = 'UTF-8';
    } else if (bytes[0] === 0xFF && bytes[1] === 0xFE) {
      texto = dec('utf-16le', bytes.subarray(2)); cod = 'UTF-16LE';
    } else if (bytes[0] === 0xFE && bytes[1] === 0xFF) {
      texto = dec('utf-16be', bytes.subarray(2)); cod = 'UTF-16BE';
    } else {
      try { texto = dec('utf-8', bytes, true); cod = 'UTF-8'; } catch (e) { texto = dec('windows-1252', bytes); cod = 'Windows-1252'; }
    }
    if (texto.indexOf('\0') !== -1) {
      throw new ErrorPod(422, 'FICHERO_NO_VALIDO', 'El fichero no es un CSV de texto. Guárdelo desde la hoja de cálculo como «CSV».');
    }
    return { texto: texto.replace(/\r\n?/g, '\n'), codificacion: cod };
  }

  function detectarSeparador(texto) {
    var lineas = texto.split('\n', 50);
    var primera = '';
    for (var i = 0; i < lineas.length; i++) { if (lineas[i].trim() !== '') { primera = lineas[i]; break; } }
    var sinComillas = primera.replace(/"[^"]*"/g, '');
    var mejor = null, max = 0;
    SEPARADORES.forEach(function (s) {
      var n = sinComillas.split(s[0]).length - 1;
      if (n > max) { max = n; mejor = s[0]; }
    });
    if (mejor === null) {
      throw new ErrorPod(422, 'ESTRUCTURA_INVALIDA', 'No se reconoce el separador de columnas. El CSV debe usar punto y coma, coma, tabulador o barra vertical.');
    }
    return mejor;
  }
  function nombreSeparador(sep) { for (var i = 0; i < SEPARADORES.length; i++) { if (SEPARADORES[i][0] === sep) { return SEPARADORES[i][1]; } } return sep; }

  /** Lector CSV (RFC 4180, como fgetcsv sin carácter de escape). Llama a fn(fila) por registro; si fn devuelve false, para. */
  function recorrerCsv(texto, sep, fn) {
    var i = 0, n = texto.length;
    while (i < n) {
      var fila = [], campo = '', comillas = false, fin = false;
      while (i < n && !fin) {
        var c = texto.charAt(i);
        if (comillas) {
          if (c === '"') {
            if (texto.charAt(i + 1) === '"') { campo += '"'; i += 2; continue; }
            comillas = false; i++; continue;
          }
          campo += c; i++;
        } else if (c === '"' && campo.trim() === '') {
          comillas = true; campo = ''; i++;
        } else if (c === sep) {
          fila.push(campo); campo = ''; i++;
        } else if (c === '\n') {
          fin = true; i++;
        } else {
          campo += c; i++;
        }
      }
      fila.push(campo);
      if (fn(fila) === false) { return; }
    }
  }

  function filaVacia(fila) { return fila.every(function (v) { return v === null || v === undefined || trimPhp(v) === ''; }); }

  /** Cabecera y primeras filas, para la vista previa del asistente. */
  function leerCabecera(bytes, maxFilas) {
    var d = decodificar(bytes);
    var sep = detectarSeparador(d.texto);
    var cabecera = null, filas = [], total = 0;
    recorrerCsv(d.texto, sep, function (f) {
      if (filaVacia(f)) { return true; }
      if (cabecera === null) { cabecera = f.map(function (x) { return trimPhp(x); }); return true; }
      total++;
      if (filas.length < (maxFilas || 5)) { filas.push(f); }
      return true;
    });
    if (cabecera === null) { throw new ErrorPod(422, 'ESTRUCTURA_INVALIDA', 'El fichero no tiene cabecera ni datos.'); }
    return { codificacion: d.codificacion, separador: nombreSeparador(sep), separador_caracter: sep, cabecera: cabecera, filas: filas, total_filas: total };
  }

  function aliasDe(campo, aliasConfig) {
    var lista = ((aliasConfig && aliasConfig[campo]) || ALIAS[campo] || []).concat([campo]);
    var r = [];
    lista.forEach(function (a) { var k = clave(a); if (r.indexOf(k) === -1) { r.push(k); } });
    return r;
  }

  /** Igual que ImportadorPod::mapearColumnas. manual: campo → cabecera (o índice); '' = no usar. */
  function mapearColumnas(cabecera, manual, aliasConfig) {
    var claves = cabecera.map(clave);
    var mapa = {}, usadas = {};
    Object.keys(manual || {}).forEach(function (campo) {
      if (!DEF[campo]) { return; }
      var col = manual[campo];
      if (col === null || col === undefined || col === '') { mapa[campo] = null; return; }
      var idx = /^\d+$/.test(String(col)) && cabecera[parseInt(col, 10)] !== undefined ? parseInt(col, 10) : claves.indexOf(clave(col));
      if (idx === -1) {
        var e = {}; e[campo] = 'El fichero no tiene la columna «' + col + '».';
        throw new ErrorPod(422, 'ESTRUCTURA_INVALIDA', 'El mapeo de columnas no coincide con el fichero.', e);
      }
      mapa[campo] = idx; usadas[idx] = true;
    });
    CAMPOS.forEach(function (c) {
      if (Object.prototype.hasOwnProperty.call(mapa, c.campo)) { return; }
      mapa[c.campo] = null;
      var alias = aliasDe(c.campo, aliasConfig);
      for (var i = 0; i < claves.length; i++) {
        if (!usadas[i] && alias.indexOf(claves[i]) !== -1) { mapa[c.campo] = i; usadas[i] = true; break; }
      }
    });
    return mapa;
  }

  function describirEstructura(cabecera, mapa, codificacion, sep) {
    var asignadas = {}, mapeo = {};
    Object.keys(mapa).forEach(function (campo) {
      var i = mapa[campo];
      mapeo[campo] = i === null ? null : { indice: i, cabecera: cabecera[i] };
      if (i !== null) { asignadas[i] = true; }
    });
    return {
      codificacion: codificacion, separador: nombreSeparador(sep), separador_caracter: sep, cabecera: cabecera, mapeo: mapeo,
      columnas_ignoradas: cabecera.filter(function (c, i) { return !asignadas[i] && c !== ''; })
    };
  }

  // ================================================================ análisis completo (como ImportadorPod::analizar)
  /**
   * op = { curso, mapeo, alias, maxBytes, maxFilas, maxInconsistencias, horasMaximasFila, horasMaximasDocente }
   */
  function analizar(bytes, op) {
    op = op || {};
    var maxBytes = op.maxBytes || 5 * 1024 * 1024;
    var curso = op.curso ? trimPhp(op.curso) : '';
    var esVacio = true;
    for (var b = 0; b < bytes.length; b++) { if ([32, 9, 10, 13, 0, 11].indexOf(bytes[b]) === -1) { esVacio = false; break; } }
    if (esVacio) { throw new ErrorPod(422, 'FICHERO_VACIO', 'El fichero está vacío.'); }
    if (bytes.length > maxBytes) {
      throw new ErrorPod(422, 'FICHERO_DEMASIADO_GRANDE', 'El fichero ocupa ' + (bytes.length / 1048576).toFixed(1) + ' MB y el máximo es ' + (maxBytes / 1048576).toFixed(1) + ' MB (config.php → pod.max_bytes).');
    }
    if (curso !== '' && !cursoValido(curso)) {
      throw new ErrorPod(422, 'VALIDACION', 'Curso académico no válido.', { curso_academico: 'Use el formato AAAA/AA con años consecutivos, p. ej. 2026/27.' });
    }
    var d = decodificar(bytes);
    var sep = detectarSeparador(d.texto);

    var maxFilas = op.maxFilas || 50000;
    var maxInc = op.maxInconsistencias || 5000;
    var hFila = op.horasMaximasFila || 300;
    var hDocente = op.horasMaximasDocente || 450;
    var r = { docentes: {}, asignaturas: {}, titulaciones: {}, categorias: {}, departamentos: {}, centros: {}, docencias: [] };
    var ordenDocentes = [];
    var vistas = {};
    var inc = [], cuenta = { error: 0, aviso: 0 }, omitidas = 0;
    function anotar(fila, campo, valor, motivo, nivel) {
      cuenta[nivel]++;
      if (inc.length >= maxInc) { omitidas++; return; }
      inc.push({ fila: fila, campo: campo, valor: valor === null ? null : recortar(String(valor), 120), motivo: motivo, nivel: nivel });
    }
    var cabecera = null, mapa = null, estructura = null, nCols = 0;
    var numero = 0, total = 0, validas = 0, rechazadas = 0, vacias = 0;
    var error = null;

    recorrerCsv(d.texto, sep, function (fila) {
      numero++;
      if (cabecera === null) {
        if (filaVacia(fila)) { return true; }
        cabecera = fila.map(function (x) { return trimPhp(x); });
        nCols = cabecera.length;
        try { mapa = mapearColumnas(cabecera, op.mapeo || {}, op.alias); } catch (e) { error = e; return false; }
        estructura = describirEstructura(cabecera, mapa, d.codificacion, sep);
        var faltan = {};
        CAMPOS.forEach(function (c) {
          if (c.requerido && mapa[c.campo] === null) {
            faltan[c.campo] = 'No se encuentra la columna «' + c.etiqueta + '». Cabeceras admitidas: ' + aliasDe(c.campo, op.alias).join(', ') + '.';
          }
        });
        if (Object.keys(faltan).length) {
          error = new ErrorPod(422, 'ESTRUCTURA_INVALIDA', 'Faltan columnas obligatorias: ' + Object.keys(faltan).map(function (k) { return DEF[k].etiqueta; }).join(', ') +
            '. Revise la cabecera o asigne las columnas a mano.', faltan, { estructura: estructura });
          return false;
        }
        return true;
      }
      if (filaVacia(fila)) { vacias++; return true; }
      total++;
      if (total > maxFilas) { error = new ErrorPod(422, 'DEMASIADAS_FILAS', 'El fichero tiene más de ' + maxFilas + ' filas de datos (config.php → pod.max_filas).'); return false; }
      while (fila.length > nCols && trimPhp(fila[fila.length - 1]) === '') { fila.pop(); }
      if (fila.length !== nCols) {
        anotar(numero, '*', null, 'La fila tiene ' + fila.length + ' columnas y la cabecera ' + nCols + '. Revise separadores o comillas.', 'error');
        rechazadas++;
        return true;
      }
      var val = {};
      CAMPOS.forEach(function (c) {
        var i = mapa[c.campo];
        val[c.campo] = i === null ? '' : trimPhp(fila[i] === undefined ? '' : fila[i]).replace(/\s+/g, ' ');
      });
      val.docente_identificador = mayusculasAscii(val.docente_identificador);
      val.asignatura_codigo = mayusculasAscii(val.asignatura_codigo);

      var errores = [];
      CAMPOS.forEach(function (c) {
        if (c.requerido && val[c.campo] === '') {
          errores.push([c.campo, '', 'El campo «' + c.etiqueta + '» está vacío.']);
        } else if (c.max && val[c.campo].length > c.max) {
          errores.push([c.campo, val[c.campo], '«' + c.etiqueta + '» admite como máximo ' + c.max + ' caracteres.']);
        }
      });
      if (val.docente_identificador !== '' && !PATRON_IDENTIFICADOR.test(val.docente_identificador)) {
        errores.push(['docente_identificador', val.docente_identificador, 'El identificador solo admite letras sin tilde, números, punto, guion y barra.']);
      }
      if (val.asignatura_codigo !== '' && !PATRON_ASIGNATURA.test(val.asignatura_codigo)) {
        errores.push(['asignatura_codigo', val.asignatura_codigo, 'El código de asignatura solo admite letras sin tilde, números, punto, guion y barra.']);
      }
      var horas = null;
      if (val.horas !== '') {
        var num = val.horas.replace(/,/g, '.');
        if (!/^\d+(\.\d+)?$/.test(num) || parseFloat(num) <= 0) {
          errores.push(['horas', val.horas, 'Las horas deben ser un número mayor que 0 (p. ej. 45 o 22,5).']);
        } else if (parseFloat(num) > hFila) {
          errores.push(['horas', val.horas, 'Las horas de una fila no pueden pasar de ' + hFila + ' (config.php → censo.horas_maximas_fila).']);
        } else {
          horas = Math.round(parseFloat(num) * 100) / 100;
        }
      }
      if (val.curso_academico !== '') {
        if (!cursoValido(val.curso_academico)) {
          errores.push(['curso_academico', val.curso_academico, 'Curso académico no válido (formato AAAA/AA, p. ej. 2026/27).']);
        } else if (curso === '') {
          curso = val.curso_academico;
        } else if (val.curso_academico !== curso) {
          errores.push(['curso_academico', val.curso_academico, 'La fila es del curso ' + val.curso_academico + ' y se está cargando el ' + curso + '.']);
        }
      }
      if (errores.length) {
        errores.forEach(function (e) { anotar(numero, e[0], e[1], e[2], 'error'); });
        rechazadas++;
        return true;
      }

      var email = val.email !== '' ? val.email.toLowerCase() : null;
      if (email !== null && !PATRON_EMAIL.test(email)) {
        anotar(numero, 'email', val.email, 'Correo no válido: se carga la fila sin el correo.', 'aviso');
        email = null;
      }
      var ident = val.docente_identificador, asig = val.asignatura_codigo, grupo = val.grupo;
      var k = ident + '\u001f' + asig + '\u001f' + mayusculasAscii(grupo);
      if (vistas[k]) {
        anotar(numero, 'asignatura_codigo', asig, 'Fila duplicada: el docente ' + ident + ' ya tiene la asignatura ' + asig +
          (grupo !== '' ? ' (grupo ' + grupo + ')' : '') + ' en la fila ' + vistas[k] + '.', 'error');
        rechazadas++;
        return true;
      }
      vistas[k] = numero;

      if (!r.docentes[ident]) {
        r.docentes[ident] = { nombre: val.docente_nombre, email: email, categoria: val.categoria, departamento: val.departamento, fila: numero, horas: 0, filas: 0 };
        ordenDocentes.push(ident);
      } else {
        var dd = r.docentes[ident];
        [['nombre', 'docente_nombre'], ['categoria', 'categoria'], ['departamento', 'departamento']].forEach(function (p) {
          if (normalizar(dd[p[0]]) !== normalizar(val[p[1]])) {
            anotar(numero, p[1], val[p[1]], 'No coincide con la fila ' + dd.fila + ' («' + dd[p[0]] + '») para el docente ' + ident + ': se usa el valor de esa fila.', 'aviso');
          }
        });
        if (dd.email === null && email !== null) { dd.email = email; }
      }
      r.docentes[ident].horas += horas;
      r.docentes[ident].filas++;

      if (!r.asignaturas[asig]) {
        r.asignaturas[asig] = { nombre: val.asignatura_nombre !== '' ? val.asignatura_nombre : asig, titulacion: val.titulacion, fila: numero };
      } else if (normalizar(r.asignaturas[asig].titulacion) !== normalizar(val.titulacion)) {
        anotar(numero, 'titulacion', val.titulacion, 'La asignatura ' + asig + ' ya aparece en la fila ' + r.asignaturas[asig].fila +
          ' con la titulación «' + r.asignaturas[asig].titulacion + '»: se usa esa.', 'aviso');
      }
      var tk = normalizar(val.titulacion);
      if (!r.titulaciones[tk]) {
        r.titulaciones[tk] = { valor: val.titulacion, centro: val.centro, fila: numero, filas: 0 };
      } else if (val.centro !== '') {
        var t = r.titulaciones[tk];
        if (t.centro === '') { t.centro = val.centro; } else if (normalizar(t.centro) !== normalizar(val.centro)) {
          anotar(numero, 'centro', val.centro, 'La titulación «' + t.valor + '» ya aparece en la fila ' + t.fila + ' con el centro «' + t.centro + '»: se usa ese.', 'aviso');
        }
      }
      r.titulaciones[tk].filas++;
      [['categoria', 'categorias'], ['departamento', 'departamentos'], ['centro', 'centros']].forEach(function (p) {
        if (val[p[0]] === '') { return; }
        var kk = normalizar(val[p[0]]);
        if (!r[p[1]][kk]) { r[p[1]][kk] = { valor: val[p[0]], filas: 0 }; }
        r[p[1]][kk].filas++;
      });
      r.docencias.push([ident, asig, grupo, horas, numero]);
      validas++;
      return true;
    });

    if (error) { throw error; }
    if (cabecera === null) { throw new ErrorPod(422, 'ESTRUCTURA_INVALIDA', 'El fichero no tiene cabecera ni datos.'); }
    if (total === 0) { throw new ErrorPod(422, 'ESTRUCTURA_INVALIDA', 'El fichero solo tiene la cabecera: no hay filas de datos.', null, { estructura: estructura }); }
    if (curso === '') { throw new ErrorPod(422, 'VALIDACION', 'Indique el curso académico: el fichero no lo trae.', { curso_academico: 'Indique el curso que se carga, p. ej. 2026/27.' }); }

    var horasTotales = 0;
    ordenDocentes.forEach(function (ident) {
      var dd = r.docentes[ident];
      dd.horas = Math.round(dd.horas * 100) / 100;
      horasTotales += dd.horas;
      if (dd.horas > hDocente) {
        anotar(dd.fila, 'horas', String(dd.horas), 'El docente ' + ident + ' suma ' + dd.horas + ' horas, más de las ' + hDocente +
          ' previstas (config.php → censo.horas_maximas_docente). Compruébelo.', 'aviso');
      }
    });
    inc.sort(function (a, b) { return (a.fila - b.fila) || (a.nivel < b.nivel ? -1 : a.nivel > b.nivel ? 1 : 0); });

    r.curso = curso;
    r.orden_docentes = ordenDocentes;
    r.estructura = estructura;
    r.inconsistencias = inc;
    r.inconsistencias_omitidas = omitidas;
    r.resumen = {
      curso_academico: curso, filas_total: total, filas_validas: validas, filas_rechazadas: rechazadas, filas_vacias: vacias,
      errores: cuenta.error, avisos: cuenta.aviso, docentes: ordenDocentes.length, asignaturas: Object.keys(r.asignaturas).length,
      titulaciones: Object.keys(r.titulaciones).length, horas_totales: Math.round(horasTotales * 100) / 100
    };
    return r;
  }

  function vistaPreviaDocentes(a, max) {
    var lista = (a.orden_docentes || Object.keys(a.docentes)).map(function (ident) {
      var d = a.docentes[ident];
      return { identificador: ident, nombre: d.nombre, categoria: d.categoria, departamento: d.departamento, horas: d.horas, filas: d.filas };
    });
    lista.sort(function (x, y) { var p = normalizar(x.nombre), q = normalizar(y.nombre); return p < q ? -1 : p > q ? 1 : 0; });
    return lista.slice(0, max || 25);
  }

  /** CSV de inconsistencias para descargar (punto y coma, con BOM para Excel). */
  function inconsistenciasCsv(lista) {
    function celda(v) { v = v === null || v === undefined ? '' : String(v); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
    var lineas = ['fila;nivel;campo;valor;motivo'];
    lista.forEach(function (i) { lineas.push([i.fila, i.nivel, i.campo, i.valor, i.motivo].map(celda).join(';')); });
    return '﻿' + lineas.join('\r\n') + '\r\n';
  }

  function etiquetaCampo(campo) { return campo === '*' ? 'Fila completa' : (DEF[campo] ? DEF[campo].etiqueta : campo); }

  return {
    CAMPOS: CAMPOS, ALIAS: ALIAS, ErrorPod: ErrorPod,
    normalizar: normalizar, clave: clave, codigoDesde: codigoDesde, parecido: parecido, cursoValido: cursoValido,
    decodificar: decodificar, detectarSeparador: detectarSeparador, recorrerCsv: recorrerCsv, leerCabecera: leerCabecera,
    aliasDe: aliasDe, mapearColumnas: mapearColumnas, analizar: analizar, vistaPreviaDocentes: vistaPreviaDocentes,
    inconsistenciasCsv: inconsistenciasCsv, etiquetaCampo: etiquetaCampo
  };
});
