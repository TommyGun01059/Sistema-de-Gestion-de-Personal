/*
 * PODSpace · Validación en cliente (RNF-06, 1.1.3.4)
 *
 * Mismas reglas y mensajes que el backend (nucleo/Validador.php y los
 * controladores), para avisar antes de enviar. El servidor vuelve a validar
 * siempre: esta capa solo mejora la experiencia.
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module !== 'undefined' && module.exports) { module.exports = modulo; }
  raiz.PS = raiz.PS || {};
  raiz.PS.validacion = modulo;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  var PATRON_CODIGO = /^[A-Z0-9_-]+$/;
  var PATRON_CODIGO_DESPACHO = /^[A-Z0-9_.-]+$/;
  var MSG_CODIGO = 'El código solo admite letras sin tilde, números, guion y guion bajo.';
  var MSG_CODIGO_DESPACHO = 'El código solo admite letras sin tilde, números, punto, guion y guion bajo.';
  var PATRON_IDENTIFICADOR = /^[A-Z0-9._\/-]{1,30}$/;
  var MSG_IDENTIFICADOR = 'El identificador solo admite letras sin tilde, números, punto, guion y barra.';
  var PATRON_CODIGO_LIBRE = /^[A-Z0-9._\/-]+$/;
  var MSG_CODIGO_LIBRE = 'El código solo admite letras sin tilde, números, punto, guion y barra.';

  /** Definición de campos por entidad. `op` = opciones dinámicas (catálogos). */
  function campos(entidad, op) {
    op = op || {};
    var capMax = op.capacidadMaxima || 12;
    var defs = {
      centro: {
        codigo: { tipo: 'texto', etiqueta: 'Código', requerido: true, max: 20, mayusculas: true, patron: PATRON_CODIGO, mensajePatron: MSG_CODIGO },
        nombre: { tipo: 'texto', etiqueta: 'Nombre', requerido: true, max: 150 },
        campus: { tipo: 'texto', etiqueta: 'Campus', requerido: true, max: 80 },
        direccion: { tipo: 'texto', etiqueta: 'Dirección', max: 200 }
      },
      edificio: {
        centro_id: { tipo: 'fk', etiqueta: 'Centro', requerido: true },
        codigo: { tipo: 'texto', etiqueta: 'Código', requerido: true, max: 20, mayusculas: true, patron: PATRON_CODIGO, mensajePatron: MSG_CODIGO },
        nombre: { tipo: 'texto', etiqueta: 'Nombre', requerido: true, max: 150 },
        direccion: { tipo: 'texto', etiqueta: 'Dirección', max: 200 }
      },
      planta: {
        edificio_id: { tipo: 'fk', etiqueta: 'Edificio', requerido: true },
        numero: { tipo: 'entero', etiqueta: 'Número de planta', requerido: true, min: -5, max: 30 },
        nombre: { tipo: 'texto', etiqueta: 'Nombre', requerido: true, max: 60 }
      },
      despacho: {
        planta_id: { tipo: 'fk', etiqueta: 'Planta', requerido: true },
        codigo: { tipo: 'texto', etiqueta: 'Código', requerido: true, max: 20, mayusculas: true, patron: PATRON_CODIGO_DESPACHO, mensajePatron: MSG_CODIGO_DESPACHO },
        capacidad: { tipo: 'entero', etiqueta: 'Capacidad', requerido: true, min: 1, max: capMax },
        tipologia: { tipo: 'opcion', etiqueta: 'Tipología', requerido: true, valores: op.tipologias || ['individual', 'compartido', 'investigacion', 'visitantes'] },
        superficie_m2: { tipo: 'decimal', etiqueta: 'Superficie (m²)', min: 1, max: 500 },
        observaciones: { tipo: 'texto', etiqueta: 'Observaciones', max: 255 }
      },
      puesto: {
        despacho_id: { tipo: 'fk', etiqueta: 'Despacho', requerido: true },
        numero: { tipo: 'entero', etiqueta: 'Número de puesto', requerido: true, min: 1, max: capMax },
        estado: { tipo: 'opcion', etiqueta: 'Estado', requerido: true, valores: ['libre', 'ocupado', 'reservado'] },
        ocupante: { tipo: 'texto', etiqueta: 'Ocupante', max: 150 },
        tipo_ocupante: { tipo: 'opcion', etiqueta: 'Tipo de ocupante', valores: op.tiposOcupante || ['docente', 'investigador', 'pas', 'otro'] },
        docente_id: { tipo: 'fk', etiqueta: 'Docente del censo' }   // E3: vínculo del ocupante con el censo
      },
      // ---- E2: censo docente
      departamento: {
        codigo: { tipo: 'texto', etiqueta: 'Código', requerido: true, max: 20, mayusculas: true, patron: PATRON_CODIGO, mensajePatron: MSG_CODIGO },
        nombre: { tipo: 'texto', etiqueta: 'Nombre', requerido: true, max: 150 }
      },
      categoria: {
        codigo: { tipo: 'texto', etiqueta: 'Código', requerido: true, max: 20, mayusculas: true, patron: PATRON_CODIGO, mensajePatron: MSG_CODIGO },
        nombre: { tipo: 'texto', etiqueta: 'Nombre', requerido: true, max: 120 }
      },
      titulacion: {
        codigo: { tipo: 'texto', etiqueta: 'Código', requerido: true, max: 20, mayusculas: true, patron: PATRON_CODIGO_DESPACHO, mensajePatron: MSG_CODIGO_DESPACHO },
        nombre: { tipo: 'texto', etiqueta: 'Nombre', requerido: true, max: 200 },
        centro_id: { tipo: 'fk', etiqueta: 'Centro' }
      },
      asignatura: {
        codigo: { tipo: 'texto', etiqueta: 'Código', requerido: true, max: 30, mayusculas: true, patron: PATRON_CODIGO_LIBRE, mensajePatron: MSG_CODIGO_LIBRE },
        nombre: { tipo: 'texto', etiqueta: 'Nombre', requerido: true, max: 200 },
        titulacion_id: { tipo: 'fk', etiqueta: 'Titulación', requerido: true }
      },
      docente: {
        identificador: { tipo: 'texto', etiqueta: 'Identificador', requerido: true, max: 30, mayusculas: true, patron: PATRON_IDENTIFICADOR, mensajePatron: MSG_IDENTIFICADOR },
        nombre: { tipo: 'texto', etiqueta: 'Nombre', requerido: true, max: 150 },
        email: { tipo: 'texto', etiqueta: 'Correo', max: 150, patron: /^[^@\s]+@[^@\s]+\.[^@\s]+$/, mensajePatron: 'El correo no tiene un formato válido.' },
        categoria_id: { tipo: 'fk', etiqueta: 'Categoría', requerido: true },
        departamento_id: { tipo: 'fk', etiqueta: 'Departamento', requerido: true },
        tutorias: { tipo: 'entero', etiqueta: 'Tutorías', min: 0, max: 1 }   // E4: los invitados sin tutorías no reciben despacho
      },
      docencia: {
        docente_id: { tipo: 'fk', etiqueta: 'Docente', requerido: true },
        asignatura_id: { tipo: 'fk', etiqueta: 'Asignatura', requerido: true },
        curso_academico: { tipo: 'texto', etiqueta: 'Curso académico', requerido: true, max: 7, patron: /^\d{4}\/\d{2}$/, mensajePatron: 'Use el formato AAAA/AA, p. ej. 2026/27.' },
        grupo: { tipo: 'texto', etiqueta: 'Grupo', max: 20 },
        horas: { tipo: 'decimal', etiqueta: 'Horas', requerido: true, min: 0.01, max: op.horasMaximasFila || 300 }
      }
    };
    if (!defs[entidad]) { throw new Error('Entidad desconocida: ' + entidad); }
    return defs[entidad];
  }

  function validarCampo(def, valor) {
    var e = '«' + def.etiqueta + '»';
    if (typeof valor === 'string') {
      valor = valor.trim();
      if (valor === '') { valor = null; }
    }
    if (valor === null || valor === undefined) {
      return { valor: null, error: def.requerido ? 'El campo ' + e + ' es obligatorio.' : null };
    }
    switch (def.tipo) {
      case 'texto':
        valor = String(valor);
        if (def.mayusculas) { valor = valor.toUpperCase(); }
        if (def.max && valor.length > def.max) { return { valor: valor, error: e + ' admite como máximo ' + def.max + ' caracteres.' }; }
        if (def.patron && !def.patron.test(valor)) { return { valor: valor, error: def.mensajePatron || e + ' tiene un formato no válido.' }; }
        return { valor: valor, error: null };

      case 'entero':
      case 'fk':
        if (!/^-?\d+$/.test(String(valor))) { return { valor: valor, error: e + ' debe ser un número entero.' }; }
        valor = parseInt(valor, 10);
        if (def.tipo === 'fk') {
          return { valor: valor, error: valor < 1 ? 'Seleccione un valor válido para ' + e + '.' : null };
        }
        if (def.min !== undefined && def.max !== undefined && (valor < def.min || valor > def.max)) {
          return { valor: valor, error: e + ' debe estar entre ' + def.min + ' y ' + def.max + '.' };
        }
        return { valor: valor, error: null };

      case 'decimal':
        var texto = String(valor).replace(',', '.');
        if (!/^-?\d+(\.\d+)?$/.test(texto)) { return { valor: valor, error: e + ' debe ser un número.' }; }
        valor = Math.round(parseFloat(texto) * 100) / 100;
        if (def.min !== undefined && valor < def.min) { return { valor: valor, error: e + ' debe ser como mínimo ' + def.min + '.' }; }
        if (def.max !== undefined && valor > def.max) { return { valor: valor, error: e + ' debe ser como máximo ' + def.max + '.' }; }
        return { valor: valor, error: null };

      case 'opcion':
        valor = String(valor);
        if (def.valores.indexOf(valor) === -1) { return { valor: valor, error: e + ' debe ser uno de: ' + def.valores.join(', ') + '.' }; }
        return { valor: valor, error: null };
    }
    return { valor: valor, error: null };
  }

  /**
   * Valida los datos de una entidad.
   * @returns {{limpios: Object, errores: Object, valido: boolean}}
   */
  function validar(entidad, datos, op) {
    var defs = campos(entidad, op);
    var limpios = {};
    var errores = {};
    Object.keys(defs).forEach(function (nombre) {
      var r = validarCampo(defs[nombre], datos[nombre]);
      limpios[nombre] = r.valor;
      if (r.error) { errores[nombre] = r.error; }
    });
    // Curso académico: los dos años deben ser consecutivos (2026/27)
    if (entidad === 'docencia' && !errores.curso_academico && limpios.curso_academico !== null && !cursoValido(limpios.curso_academico)) {
      errores.curso_academico = 'Los dos años del curso deben ser consecutivos, p. ej. 2026/27.';
    }
    if (entidad === 'docente' && limpios.email) { limpios.email = limpios.email.toLowerCase(); }
    // Reglas propias del puesto
    if (entidad === 'puesto' && !errores.estado) {
      if (limpios.estado === 'libre') {
        limpios.ocupante = null;
        limpios.tipo_ocupante = null;
        limpios.docente_id = null;
      } else if (limpios.estado === 'ocupado' && !limpios.docente_id) {
        // Con docente del censo, el servidor toma el nombre y el tipo del censo
        if (limpios.ocupante === null && !errores.ocupante) { errores.ocupante = 'Indique quién ocupa el puesto.'; }
        if (limpios.tipo_ocupante === null && !errores.tipo_ocupante) { errores.tipo_ocupante = 'Indique el tipo de ocupante.'; }
      }
    }
    return { limpios: limpios, errores: errores, valido: Object.keys(errores).length === 0 };
  }

  function cursoValido(c) {
    var m = /^(\d{4})\/(\d{2})$/.exec(String(c || ''));
    return !!m && (parseInt(m[1], 10) + 1) % 100 === parseInt(m[2], 10);
  }

  return { campos: campos, validar: validar, validarCampo: validarCampo, cursoValido: cursoValido };
});
