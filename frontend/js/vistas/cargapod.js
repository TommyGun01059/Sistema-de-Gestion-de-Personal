/*
 * PODSpace · Carga del POD (RF-02)
 *
 * Asistente en cuatro pasos:
 *   1. Fichero    curso, CSV y asignación de columnas (con vista previa, en el navegador)
 *   2. Validación informe de inconsistencias del servidor (fila, campo, valor, motivo)
 *   3. Conciliación valores nuevos, centros desconocidos, docentes con datos distintos y modo de carga
 *   4. Resultado  lo que se ha guardado
 * Más el historial de cargas (#/cargas) y su detalle (#/cargas/:id), desde el que se
 * puede retomar una carga validada.
 */
(function (PS) {
  'use strict';
  var ui = PS.ui;
  var pod = PS.pod;
  var TIEMPO_CARGA = 180000;
  var PASOS = ['Fichero', 'Validación', 'Conciliación', 'Resultado'];
  var ENTIDADES = { categoria: 'Categoría', departamento: 'Departamento', titulacion: 'Titulación', centro: 'Centro', docente: 'Docente' };
  var CAMPOS_CAMBIO = { nombre: 'Nombre', email: 'Correo', categoria: 'Categoría', departamento: 'Departamento', centro: 'Centro' };

  function bytesABase64(bytes) {
    var bin = '';
    for (var i = 0; i < bytes.length; i += 0x8000) { bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); }
    return btoa(bin);
  }
  function tamano(n) { return n < 1024 ? n + ' B' : n < 1048576 ? ui.numero(n / 1024, 1) + ' KB' : ui.numero(n / 1048576, 1) + ' MB'; }
  function kpi(valor, etiqueta, clase) {
    return '<div class="col-6 col-md-4 col-xl-2"><div class="kpi ' + (clase || '') + '"><span class="kpi-valor">' + valor + '</span><span class="kpi-etiqueta">' + etiqueta + '</span></div></div>';
  }
  function badgeNivel(n) {
    return n === 'error'
      ? '<span class="badge text-bg-danger"><i class="bi bi-x-octagon me-1" aria-hidden="true"></i>Error</span>'
      : '<span class="badge text-bg-warning"><i class="bi bi-exclamation-triangle me-1" aria-hidden="true"></i>Aviso</span>';
  }
  function badgeEstado(e) {
    var m = { validada: ['text-bg-warning', 'bi-hourglass-split', 'Pendiente de aplicar'], aplicada: ['text-bg-success', 'bi-check2-circle', 'Aplicada'], descartada: ['text-bg-secondary', 'bi-x-circle', 'Descartada'] }[e];
    return '<span class="badge ' + m[0] + '"><i class="bi ' + m[1] + ' me-1" aria-hidden="true"></i>' + m[2] + '</span>';
  }

  // ------------------------------------------------------------ tabla de inconsistencias (paso 2 y detalle)
  function tablaInconsistencias(zona, lista, omitidas, nombreFichero) {
    var filtro = 'todas', pagina = 1, TAM = 25;
    function pintar() {
      var visibles = lista.filter(function (i) { return filtro === 'todas' || i.nivel === filtro; });
      var paginas = Math.max(1, Math.ceil(visibles.length / TAM));
      if (pagina > paginas) { pagina = paginas; }
      var trozo = visibles.slice((pagina - 1) * TAM, pagina * TAM);
      var nErr = lista.filter(function (i) { return i.nivel === 'error'; }).length;
      var nAv = lista.length - nErr;
      zona.innerHTML =
        '<div class="d-flex flex-wrap gap-2 justify-content-between align-items-center mb-2">' +
        '<div class="btn-group btn-group-sm" role="group" aria-label="Filtrar inconsistencias">' +
        [['todas', 'Todas (' + lista.length + ')'], ['error', 'Errores (' + nErr + ')'], ['aviso', 'Avisos (' + nAv + ')']].map(function (b) {
          return '<button type="button" class="btn ' + (filtro === b[0] ? 'btn-primary' : 'btn-outline-primary') + '" data-filtro="' + b[0] + '" aria-pressed="' + (filtro === b[0]) + '">' + b[1] + '</button>';
        }).join('') + '</div>' +
        (lista.length ? '<button type="button" class="btn btn-sm btn-outline-secondary" data-accion="descargar"><i class="bi bi-download me-1" aria-hidden="true"></i>Descargar informe (CSV)</button>' : '') + '</div>' +
        (trozo.length ? '<div class="table-responsive"><table class="table table-sm align-middle mb-0"><thead class="table-light"><tr>' +
          '<th scope="col" class="text-end">Fila</th><th scope="col">Nivel</th><th scope="col">Campo</th><th scope="col">Valor</th><th scope="col">Motivo</th></tr></thead><tbody>' +
          trozo.map(function (i) {
            return '<tr><td class="text-end font-monospace">' + i.fila + '</td><td>' + badgeNivel(i.nivel) + '</td><td>' + ui.esc(pod.etiquetaCampo(i.campo)) + '</td>' +
              '<td class="text-break">' + (i.valor === null || i.valor === '' ? '<span class="text-body-tertiary">(vacío)</span>' : '<code>' + ui.esc(i.valor) + '</code>') + '</td><td>' + ui.esc(i.motivo) + '</td></tr>';
          }).join('') + '</tbody></table></div>' : '<p class="text-body-secondary mb-0">' + (lista.length ? 'Ninguna con este filtro.' : 'No hay inconsistencias.') + '</p>') +
        (omitidas ? '<p class="small text-body-secondary mt-2 mb-0">Hay ' + omitidas + ' inconsistencias más que no se muestran (límite de config.php → pod.max_inconsistencias).</p>' : '') +
        '<div data-zona="pag"></div>';
      if (visibles.length > TAM) {
        zona.querySelector('[data-zona="pag"]').appendChild(ui.paginador({ pagina: pagina, paginas: paginas, tam_pagina: TAM, total: visibles.length }, function (n) { pagina = n; pintar(); }));
      }
      zona.querySelectorAll('[data-filtro]').forEach(function (b) { b.addEventListener('click', function () { filtro = b.getAttribute('data-filtro'); pagina = 1; pintar(); }); });
      var d = zona.querySelector('[data-accion="descargar"]');
      if (d) { d.addEventListener('click', function () { ui.descargar('inconsistencias_' + String(nombreFichero || 'pod').replace(/\.[^.]+$/, '') + '.csv', pod.inconsistenciasCsv(lista)); }); }
    }
    pintar();
  }

  function resumenValidacion(v) {
    var r = v.resumen;
    var e = v.estructura || {};
    return '<div class="row g-3 mb-3">' +
      kpi(ui.numero(r.filas_total, 0), 'Filas leídas') + kpi(ui.numero(r.filas_validas, 0), 'Filas válidas', 'kpi-libre') +
      kpi(ui.numero(r.filas_rechazadas, 0), 'Filas rechazadas', r.filas_rechazadas ? 'kpi-error' : '') + kpi(ui.numero(r.avisos, 0), 'Avisos', r.avisos ? 'kpi-reservado' : '') +
      kpi(ui.numero(r.docentes, 0), 'Docentes') + kpi(ui.numero(r.horas_totales), 'Horas') + '</div>' +
      '<p class="small text-body-secondary">Curso <strong>' + ui.esc(r.curso_academico) + '</strong> · codificación ' + ui.esc(e.codificacion) + ' · separador ' + ui.esc(e.separador) +
      ' · ' + r.asignaturas + ' asignaturas de ' + r.titulaciones + ' titulaciones' +
      ((e.columnas_ignoradas || []).length ? ' · columnas no usadas: ' + e.columnas_ignoradas.map(ui.esc).join(', ') : '') + '</p>';
  }

  function resultadoHtml(r) {
    var filas = [
      ['Modo de carga', r.modo === 'actualizar' ? 'Actualizar solo los docentes del fichero' : 'Sustituir todo el POD del curso'],
      ['Filas del POD sustituidas', ui.numero(r.filas_reemplazadas, 0)],
      ['Docentes nuevos / actualizados / conservados', r.docentes_nuevos + ' / ' + r.docentes_actualizados + ' / ' + r.docentes_conservados],
      ['Categorías creadas', r.categorias_creadas], ['Departamentos creados', r.departamentos_creados],
      ['Titulaciones creadas / con centro actualizado', r.titulaciones_creadas + ' / ' + r.titulaciones_actualizadas],
      ['Asignaturas creadas / actualizadas', r.asignaturas_creadas + ' / ' + r.asignaturas_actualizadas],
      ['Valores asignados a registros existentes', r.valores_asignados], ['Centros que quedan sin asignar', r.centros_sin_asignar]
    ];
    return '<div class="row g-3 mb-3">' + kpi(ui.numero(r.filas_cargadas, 0), 'Filas cargadas', 'kpi-libre') + kpi(ui.numero(r.filas_rechazadas, 0), 'Filas rechazadas', r.filas_rechazadas ? 'kpi-error' : '') +
      kpi(ui.numero(r.docentes, 0), 'Docentes en el fichero') + kpi(ui.numero(r.horas_totales), 'Horas cargadas') + '</div>' +
      '<table class="table table-sm mb-0"><tbody>' + filas.map(function (f) { return '<tr><th scope="row" class="fw-normal">' + f[0] + '</th><td class="text-end fw-semibold">' + ui.esc(f[1]) + '</td></tr>'; }).join('') + '</tbody></table>';
  }

  // ================================================================ asistente
  function asistente(cont, inicial) {
    var st = Object.assign({ paso: 1, plantilla: null, curso: '', fichero: null, mapeo: {}, validacion: null, decisiones: {}, modo: 'sustituir', resultado: null, listas: {} }, inicial || {});

    function cabecera() {
      return '<div class="cabecera-vista"><div><h1 class="h3 mb-1"><i class="bi bi-cloud-upload me-2" aria-hidden="true"></i>Carga del POD</h1>' +
        '<p class="text-body-secondary mb-0">Importa el Plan de Ordenación Docente desde un CSV y actualiza el censo docente.</p></div>' +
        '<a class="btn btn-outline-secondary" href="#/cargas"><i class="bi bi-clock-history me-1" aria-hidden="true"></i>Historial de cargas</a></div>' +
        '<ol class="pasos mb-4" aria-label="Pasos de la carga">' + PASOS.map(function (p, i) {
          var n = i + 1;
          var clase = n < st.paso ? 'hecho' : n === st.paso ? 'actual' : '';
          return '<li class="' + clase + '"' + (n === st.paso ? ' aria-current="step"' : '') + '><span class="pasos-num">' + (n < st.paso ? '<i class="bi bi-check-lg" aria-hidden="true"></i><span class="visually-hidden">Hecho: </span>' : n) + '</span>' + p + '</li>';
        }).join('') + '</ol>';
    }

    function render() {
      cont.innerHTML = cabecera() + '<div data-zona="paso"></div>';
      var z = cont.querySelector('[data-zona="paso"]');
      [null, paso1, paso2, paso3, paso4][st.paso](z);
      window.scrollTo(0, 0);
    }

    // ------------------------------------------------------------ paso 1: fichero y columnas
    function paso1(z) {
      var p = st.plantilla;
      var max = p.limites.max_bytes;
      z.innerHTML =
        '<div class="card shadow-sm mb-3"><div class="card-body">' +
        '<div class="row g-3 align-items-end mb-3">' +
        '<div class="col-sm-4 col-lg-2"><label class="form-label" for="curso">Curso académico <span class="text-danger" aria-hidden="true">*</span></label>' +
        '<input class="form-control" id="curso" list="cursos-lista" value="' + ui.esc(st.curso) + '" placeholder="2026/27" maxlength="7" required aria-describedby="curso-error">' +
        '<datalist id="cursos-lista">' + p.cursos.map(function (c) { return '<option value="' + ui.esc(c) + '">'; }).join('') + '</datalist>' +
        '<div class="invalid-feedback" id="curso-error">Use el formato AAAA/AA, p. ej. 2026/27.</div></div>' +
        '<div class="col-sm-8 col-lg-10 d-flex flex-wrap gap-2 justify-content-sm-end">' +
        '<a class="btn btn-sm btn-outline-secondary" href="plantillas/plantilla_pod.csv" download><i class="bi bi-filetype-csv me-1" aria-hidden="true"></i>Descargar plantilla</a>' +
        '<button type="button" class="btn btn-sm btn-outline-secondary" data-ejemplo="pod_ejemplo.csv"><i class="bi bi-file-earmark-check me-1" aria-hidden="true"></i>Probar con el POD de ejemplo</button>' +
        '<button type="button" class="btn btn-sm btn-outline-secondary" data-ejemplo="pod_ejemplo_con_errores.csv"><i class="bi bi-file-earmark-x me-1" aria-hidden="true"></i>Probar con un POD con errores</button></div></div>' +
        '<label class="zona-fichero" for="fichero"><i class="bi bi-file-earmark-arrow-up fs-2" aria-hidden="true"></i>' +
        '<span class="fw-semibold">Arrastre aquí el CSV del POD o pulse para elegirlo</span>' +
        '<span class="small text-body-secondary">CSV separado por punto y coma, coma o tabulador, en UTF-8 o en el formato de Excel. Máximo ' + tamano(max) + '.</span>' +
        '<input type="file" id="fichero" accept=".csv,.txt,text/csv" class="visually-hidden"></label>' +
        '<div data-zona="lectura" class="mt-3"></div></div></div>' +
        '<div data-zona="mapeo"></div>' +
        '<div class="d-flex justify-content-end gap-2"><button type="button" class="btn btn-primary" data-accion="validar" disabled>' +
        '<span class="spinner-border spinner-border-sm me-2 d-none" aria-hidden="true"></span>Validar el fichero <i class="bi bi-arrow-right ms-1" aria-hidden="true"></i></button></div>';

      var inCurso = z.querySelector('#curso');
      var inFichero = z.querySelector('#fichero');
      var zonaLectura = z.querySelector('[data-zona="lectura"]');
      var zonaMapeo = z.querySelector('[data-zona="mapeo"]');
      var botonValidar = z.querySelector('[data-accion="validar"]');
      var etiqueta = z.querySelector('.zona-fichero');

      function comprobar() {
        var cursoOk = pod.cursoValido(inCurso.value.trim());
        inCurso.classList.toggle('is-invalid', inCurso.value.trim() !== '' && !cursoOk);
        var faltan = st.fichero ? p.campos.filter(function (c) { return c.requerido && (st.mapeo[c.campo] === '' || st.mapeo[c.campo] === undefined); }) : [];
        botonValidar.disabled = !(cursoOk && st.fichero && !faltan.length);
      }
      inCurso.addEventListener('input', function () { st.curso = inCurso.value.trim(); comprobar(); });

      function cargarBytes(nombre, bytes) {
        if (bytes.length > max) {
          zonaLectura.innerHTML = '<div class="alert alert-danger mb-0" role="alert">El fichero ocupa ' + tamano(bytes.length) + ' y el máximo es ' + tamano(max) + '.</div>';
          return;
        }
        try {
          var cab = pod.leerCabecera(bytes, 5);
          var alias = {};
          p.campos.forEach(function (c) { alias[c.campo] = c.alias; });
          var auto = pod.mapearColumnas(cab.cabecera, {}, alias);
          st.fichero = { nombre: nombre, bytes: bytes, cab: cab };
          st.mapeo = {};
          Object.keys(auto).forEach(function (k) { st.mapeo[k] = auto[k] === null ? '' : String(auto[k]); });
          // Curso: si el fichero lo trae y no se ha escrito otro, se propone
          var iCurso = auto.curso_academico;
          if (iCurso !== null && cab.filas[0] && pod.cursoValido(String(cab.filas[0][iCurso] || '').trim()) && !inCurso.value.trim()) {
            inCurso.value = st.curso = String(cab.filas[0][iCurso]).trim();
          }
          zonaLectura.innerHTML = '<div class="alert alert-success d-flex gap-2 mb-0" role="status"><i class="bi bi-file-earmark-check-fill mt-1" aria-hidden="true"></i><div>' +
            '<strong>' + ui.esc(nombre) + '</strong> (' + tamano(bytes.length) + ') · ' + ui.numero(cab.total_filas, 0) + ' filas de datos · ' + cab.cabecera.length + ' columnas · ' +
            ui.esc(cab.codificacion) + ' · separador ' + ui.esc(cab.separador) + '</div></div>';
          pintarMapeo();
        } catch (e) {
          st.fichero = null;
          zonaLectura.innerHTML = '<div class="alert alert-danger mb-0" role="alert">' + ui.esc(e.mensaje || e.message) + '</div>';
          zonaMapeo.innerHTML = '';
        }
        comprobar();
      }

      function pintarMapeo() {
        var cab = st.fichero.cab;
        var opciones = function (sel) {
          return '<option value="">— No usar —</option>' + cab.cabecera.map(function (h, i) {
            return '<option value="' + i + '"' + (String(i) === sel ? ' selected' : '') + '>' + ui.esc(h || '(columna ' + (i + 1) + ' sin nombre)') + '</option>';
          }).join('');
        };
        var usados = p.campos.filter(function (c) { return st.mapeo[c.campo] !== ''; });
        zonaMapeo.innerHTML =
          '<div class="card shadow-sm mb-3"><div class="card-header bg-body"><h2 class="h6 mb-0">Columnas del fichero</h2></div><div class="card-body">' +
          '<p class="small text-body-secondary">Se han asignado automáticamente por el nombre de la cabecera. Corrija las que no cuadren; las marcadas con <span class="text-danger">*</span> son obligatorias.</p>' +
          '<div class="row g-2">' + p.campos.map(function (c) {
            var sel = st.mapeo[c.campo];
            var ejemplo = sel !== '' && cab.filas[0] ? String(cab.filas[0][parseInt(sel, 10)] || '') : '';
            var falta = c.requerido && sel === '';
            return '<div class="col-md-6 col-xl-4"><label class="form-label small mb-1" for="map-' + c.campo + '">' + ui.esc(c.etiqueta) + (c.requerido ? ' <span class="text-danger" aria-hidden="true">*</span>' : '') + '</label>' +
              '<select class="form-select form-select-sm' + (falta ? ' is-invalid' : '') + '" id="map-' + c.campo + '" data-campo="' + c.campo + '"' + (falta ? ' aria-describedby="map-' + c.campo + '-error"' : '') + '>' + opciones(sel) + '</select>' +
              (falta ? '<div class="invalid-feedback" id="map-' + c.campo + '-error">Elija la columna que contiene este dato.</div>' : '<div class="form-text text-truncate">' + (ejemplo ? 'Ej.: ' + ui.esc(ejemplo) : '&nbsp;') + '</div>') + '</div>';
          }).join('') + '</div></div></div>' +
          '<div class="card shadow-sm mb-3"><div class="card-header bg-body"><h2 class="h6 mb-0">Vista previa (primeras filas)</h2></div><div class="card-body"><div class="table-responsive"><table class="table table-sm mb-0"><thead class="table-light"><tr>' +
          usados.map(function (c) { return '<th scope="col" class="text-nowrap">' + ui.esc(c.etiqueta) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          cab.filas.map(function (f) { return '<tr>' + usados.map(function (c) { return '<td class="text-nowrap">' + ui.esc(f[parseInt(st.mapeo[c.campo], 10)]) + '</td>'; }).join('') + '</tr>'; }).join('') +
          '</tbody></table></div></div></div>';
        zonaMapeo.querySelectorAll('[data-campo]').forEach(function (s) {
          s.addEventListener('change', function () {
            var campo = s.getAttribute('data-campo');
            // Una columna solo puede ir a un campo
            if (s.value !== '') { Object.keys(st.mapeo).forEach(function (k) { if (k !== campo && st.mapeo[k] === s.value) { st.mapeo[k] = ''; } }); }
            st.mapeo[campo] = s.value;
            pintarMapeo();
            comprobar();
            var foco = zonaMapeo.querySelector('#map-' + campo);
            if (foco) { foco.focus(); }
          });
        });
      }

      function leerFichero(f) {
        if (!f) { return; }
        if (f.size > max) { zonaLectura.innerHTML = '<div class="alert alert-danger mb-0" role="alert">El fichero ocupa ' + tamano(f.size) + ' y el máximo es ' + tamano(max) + '.</div>'; return; }
        var lector = new FileReader();
        lector.onload = function () { cargarBytes(f.name, new Uint8Array(lector.result)); };
        lector.onerror = function () { zonaLectura.innerHTML = '<div class="alert alert-danger mb-0" role="alert">No se ha podido leer el fichero.</div>'; };
        lector.readAsArrayBuffer(f);
      }
      inFichero.addEventListener('change', function () { leerFichero(inFichero.files[0]); });
      ['dragenter', 'dragover'].forEach(function (t) { etiqueta.addEventListener(t, function (ev) { ev.preventDefault(); etiqueta.classList.add('arrastrando'); }); });
      ['dragleave', 'drop'].forEach(function (t) { etiqueta.addEventListener(t, function () { etiqueta.classList.remove('arrastrando'); }); });
      etiqueta.addEventListener('drop', function (ev) { ev.preventDefault(); leerFichero(ev.dataTransfer.files[0]); });
      z.querySelectorAll('[data-ejemplo]').forEach(function (b) {
        b.addEventListener('click', function () {
          var nombre = b.getAttribute('data-ejemplo');
          fetch('plantillas/' + nombre).then(function (r) { if (!r.ok) { throw new Error('HTTP ' + r.status); } return r.arrayBuffer(); })
            .then(function (buf) { cargarBytes(nombre, new Uint8Array(buf)); }, function () { ui.toast('No se ha podido cargar el fichero de ejemplo.', 'danger'); });
        });
      });

      botonValidar.addEventListener('click', function () {
        botonValidar.disabled = true;
        botonValidar.querySelector('.spinner-border').classList.remove('d-none');
        PS.api.llamar('importacion', 'VALIDAR', {
          nombre_fichero: st.fichero.nombre, curso_academico: st.curso, mapeo: st.mapeo, contenido_base64: bytesABase64(st.fichero.bytes)
        }, { tiempoEspera: TIEMPO_CARGA }).then(function (r) {
          st.validacion = r.datos;
          st.decisiones = {};
          st.paso = 2;
          render();
        }, function (e) {
          var detalle = e.errores ? '<ul class="mb-0 mt-1">' + Object.keys(e.errores).map(function (k) { return '<li>' + ui.esc(e.errores[k]) + '</li>'; }).join('') + '</ul>' : '';
          zonaLectura.insertAdjacentHTML('beforeend', '<div class="alert alert-danger mt-2 mb-0" role="alert"><strong>' + ui.esc(e.mensaje) + '</strong>' + detalle + '</div>');
          zonaLectura.lastElementChild.scrollIntoView({ block: 'center' });
          botonValidar.querySelector('.spinner-border').classList.add('d-none');
          comprobar();
        });
      });

      if (st.fichero) { cargarBytes(st.fichero.nombre, st.fichero.bytes); }
      comprobar();
    }

    // ------------------------------------------------------------ paso 2: validación
    function paso2(z) {
      var v = st.validacion;
      var r = v.resumen;
      var hay = r.filas_validas > 0;
      var aviso = !hay
        ? '<div class="alert alert-danger" role="alert"><i class="bi bi-x-octagon-fill me-1" aria-hidden="true"></i>Ninguna fila es válida: corrija el fichero y vuelva a subirlo.</div>'
        : r.filas_rechazadas
          ? '<div class="alert alert-warning" role="alert"><i class="bi bi-exclamation-triangle-fill me-1" aria-hidden="true"></i>Se cargarán <strong>' + ui.numero(r.filas_validas, 0) + '</strong> filas. Las <strong>' + ui.numero(r.filas_rechazadas, 0) +
            '</strong> rechazadas no se cargan: puede corregirlas en el fichero y volver a subirlo, o continuar sin ellas.</div>'
          : '<div class="alert alert-success" role="status"><i class="bi bi-check-circle-fill me-1" aria-hidden="true"></i>Todas las filas son válidas' + (r.avisos ? ' (hay ' + r.avisos + ' avisos que conviene revisar)' : '') + '.</div>';
      z.innerHTML = aviso + resumenValidacion(v) +
        '<div class="card shadow-sm mb-3"><div class="card-header bg-body"><h2 class="h6 mb-0">Informe de inconsistencias</h2></div><div class="card-body" data-zona="inc"></div></div>' +
        '<details class="card shadow-sm mb-3"><summary class="card-header bg-body">Vista previa del censo (' + Math.min(25, r.docentes) + ' de ' + r.docentes + ' docentes)</summary><div class="card-body"><div class="table-responsive"><table class="table table-sm mb-0">' +
        '<thead class="table-light"><tr><th scope="col">Identificador</th><th scope="col">Docente</th><th scope="col">Categoría</th><th scope="col">Departamento</th><th scope="col" class="text-end">Filas</th><th scope="col" class="text-end">Horas</th></tr></thead><tbody>' +
        (v.vista_previa || []).map(function (d) {
          return '<tr><td>' + ui.esc(d.identificador) + '</td><td>' + ui.esc(d.nombre) + '</td><td>' + ui.esc(d.categoria) + '</td><td>' + ui.esc(d.departamento) + '</td><td class="text-end">' + d.filas + '</td><td class="text-end">' + ui.numero(d.horas) + '</td></tr>';
        }).join('') + '</tbody></table></div></div></details>' +
        '<div class="d-flex flex-wrap justify-content-between gap-2"><div class="d-flex gap-2">' +
        '<button type="button" class="btn btn-outline-secondary" data-accion="otro"><i class="bi bi-arrow-left me-1" aria-hidden="true"></i>Subir otro fichero</button>' +
        '<button type="button" class="btn btn-outline-danger" data-accion="descartar">Descartar esta carga</button></div>' +
        '<button type="button" class="btn btn-primary" data-accion="seguir"' + (hay ? '' : ' disabled') + '>Continuar <i class="bi bi-arrow-right ms-1" aria-hidden="true"></i></button></div>';
      tablaInconsistencias(z.querySelector('[data-zona="inc"]'), v.inconsistencias || [], v.inconsistencias_omitidas, v.fichero);
      z.querySelector('[data-accion="otro"]').addEventListener('click', function () {
        descartar(true).then(function () { st.validacion = null; st.paso = 1; render(); });
      });
      z.querySelector('[data-accion="descartar"]').addEventListener('click', function () {
        ui.confirmar({ titulo: 'Descartar la carga', mensaje: 'El fichero validado se descarta y el censo no cambia.', aceptar: 'Descartar', peligro: true }).then(function (si) {
          if (si) { descartar(false).then(function () { ui.toast('Carga descartada.'); window.location.hash = '#/cargas'; }); }
        });
      });
      z.querySelector('[data-accion="seguir"]').addEventListener('click', function () { st.paso = 3; render(); });
    }

    function descartar(silencioso) {
      return PS.api.llamar('importacion', 'DESCARTAR', { id: st.validacion.id }).catch(function (e) { if (!silencioso) { ui.toast(e.mensaje, 'danger'); } });
    }

    // ------------------------------------------------------------ paso 3: conciliación
    function paso3(z) {
      var c = st.validacion.conciliacion;
      var items = c.items || [];
      var entidades = [];
      items.forEach(function (it) { if (it.tipo !== 'cambios' && entidades.indexOf(it.entidad) === -1 && !st.listas[it.entidad]) { entidades.push(it.entidad); } });
      z.innerHTML = ui.cargando('Preparando la conciliación…');
      Promise.all(entidades.map(function (e) { return PS.api.todos(e).then(function (l) { st.listas[e] = l; }); })).then(function () { pintar3(z, c, items); }, function (e) { z.innerHTML = ui.error(e); });
    }

    function decision(it) { return st.decisiones[it.clave] || it.propuesta; }

    function pintar3(z, c, items) {
      var re = c.reemplazo;
      var nuevos = items.filter(function (i) { return i.tipo === 'nuevo'; });
      var centros = items.filter(function (i) { return i.tipo === 'desconocido'; });
      var cambios = items.filter(function (i) { return i.tipo === 'cambios'; });

      function selectorCatalogo(it) {
        var d = decision(it);
        var actual = d.accion === 'asignar' ? 'asignar:' + d.id : d.accion;
        var cand = (it.candidatos || []).map(function (x) { return x.id; });
        var otros = (st.listas[it.entidad] || []).filter(function (x) { return cand.indexOf(x.id) === -1; });
        var op = it.tipo === 'nuevo'
          ? '<option value="crear"' + (actual === 'crear' ? ' selected' : '') + '>Crear «' + ui.esc(it.codigo_propuesto) + '»</option>'
          : '<option value="ninguno"' + (actual === 'ninguno' ? ' selected' : '') + '>Dejar sin centro</option>';
        if ((it.candidatos || []).length) {
          op += '<optgroup label="Parecidos">' + it.candidatos.map(function (x) {
            return '<option value="asignar:' + x.id + '"' + (actual === 'asignar:' + x.id ? ' selected' : '') + '>Es ' + ui.esc(x.codigo) + ' · ' + ui.esc(x.nombre) + ' (' + ui.numero(x.parecido, 0) + ' %)</option>';
          }).join('') + '</optgroup>';
        }
        if (otros.length) {
          op += '<optgroup label="Otros">' + otros.map(function (x) {
            return '<option value="asignar:' + x.id + '"' + (actual === 'asignar:' + x.id ? ' selected' : '') + '>Es ' + ui.esc(x.codigo) + ' · ' + ui.esc(x.nombre) + '</option>';
          }).join('') + '</optgroup>';
        }
        return '<select class="form-select form-select-sm" data-clave="' + ui.esc(it.clave) + '" aria-label="Decisión para ' + ui.esc(it.valor) + '">' + op + '</select>';
      }

      var bloqueNuevos = nuevos.length ? '<div class="card shadow-sm mb-3"><div class="card-header bg-body"><h2 class="h6 mb-0">Valores que no están en el censo (' + nuevos.length + ')</h2></div><div class="card-body">' +
        '<p class="small text-body-secondary">Si es un valor escrito de otra forma (p. ej. «Dpto. de Informática»), asígnelo al existente; si es nuevo, se crea con el código propuesto (se puede cambiar después).</p>' +
        '<div class="table-responsive"><table class="table align-middle mb-0"><thead class="table-light"><tr><th scope="col">Tipo</th><th scope="col">Valor en el POD</th><th scope="col" class="text-end">Filas</th><th scope="col" style="min-width:18rem">Decisión</th></tr></thead><tbody>' +
        nuevos.map(function (it) {
          return '<tr><td>' + ENTIDADES[it.entidad] + '</td><td class="fw-semibold">' + ui.esc(it.valor) + '</td><td class="text-end">' + it.filas + '</td><td>' + selectorCatalogo(it) + '</td></tr>';
        }).join('') + '</tbody></table></div></div></div>' : '';

      var bloqueCentros = centros.length ? '<div class="card shadow-sm mb-3"><div class="card-header bg-body"><h2 class="h6 mb-0">Centros que no están en el inventario (' + centros.length + ')</h2></div><div class="card-body">' +
        '<p class="small text-body-secondary">Los centros se gestionan en el inventario (E1) y no se crean desde el POD. Elija el centro equivalente o deje la titulación sin centro.</p>' +
        '<div class="table-responsive"><table class="table align-middle mb-0"><thead class="table-light"><tr><th scope="col">Centro en el POD</th><th scope="col" class="text-end">Filas</th><th scope="col" style="min-width:18rem">Decisión</th></tr></thead><tbody>' +
        centros.map(function (it) { return '<tr><td class="fw-semibold">' + ui.esc(it.valor) + '</td><td class="text-end">' + it.filas + '</td><td>' + selectorCatalogo(it) + '</td></tr>'; }).join('') +
        '</tbody></table></div></div></div>' : '';

      var bloqueCambios = cambios.length ? '<div class="card shadow-sm mb-3"><div class="card-header bg-body d-flex flex-wrap justify-content-between align-items-center gap-2"><h2 class="h6 mb-0">Datos distintos de los del censo (' + cambios.length + ')</h2>' +
        '<div class="btn-group btn-group-sm" role="group"><button type="button" class="btn btn-outline-primary" data-todos="actualizar">Actualizar todos</button><button type="button" class="btn btn-outline-primary" data-todos="conservar">Conservar todos</button></div></div><div class="card-body">' +
        '<div class="table-responsive"><table class="table align-middle mb-0"><thead class="table-light"><tr><th scope="col">Registro</th><th scope="col">Cambios</th><th scope="col" style="min-width:12rem">Decisión</th></tr></thead><tbody>' +
        cambios.map(function (it) {
          var d = decision(it).accion;
          return '<tr><td><span class="small text-body-secondary">' + ENTIDADES[it.entidad] + '</span><div class="fw-semibold">' + ui.esc(it.valor) + (it.nombre && it.nombre !== it.valor ? ' · ' + ui.esc(it.nombre) : '') + '</div></td><td>' +
            Object.keys(it.cambios).map(function (k) {
              var x = it.cambios[k];
              return '<div class="small"><span class="text-body-secondary">' + (CAMPOS_CAMBIO[k] || k) + ':</span> <del>' + ui.esc(x.actual || '—') + '</del> <i class="bi bi-arrow-right" aria-hidden="true"></i><span class="visually-hidden"> pasa a </span> <ins>' + ui.esc(x.nuevo) + '</ins></div>';
            }).join('') + '</td><td><select class="form-select form-select-sm" data-clave="' + ui.esc(it.clave) + '" aria-label="Decisión para ' + ui.esc(it.valor) + '">' +
            '<option value="actualizar"' + (d === 'actualizar' ? ' selected' : '') + '>Actualizar con el POD</option><option value="conservar"' + (d === 'conservar' ? ' selected' : '') + '>Conservar lo del censo</option></select></td></tr>';
        }).join('') + '</tbody></table></div></div></div>' : '';

      var salen = re.lista_docentes_que_salen || [];
      var bloqueModo = '<div class="card shadow-sm mb-3"><div class="card-header bg-body"><h2 class="h6 mb-0">Qué hacer con el POD que ya hay del curso ' + ui.esc(re.curso_academico) + '</h2></div><div class="card-body">' +
        (re.filas_actuales === 0 ? '<p class="mb-0">No hay POD cargado de este curso: se carga entero.</p>' :
          '<div class="row g-3">' +
          '<div class="col-md-6"><div class="form-check opcion-modo"><input class="form-check-input" type="radio" name="modo" id="modo-sustituir" value="sustituir"' + (st.modo === 'sustituir' ? ' checked' : '') + '>' +
          '<label class="form-check-label" for="modo-sustituir"><strong>Sustituir todo el POD del curso</strong><span class="d-block small text-body-secondary">Para el POD completo de la universidad. Se sustituyen las ' + ui.numero(re.filas_actuales, 0) + ' filas actuales (' + ui.numero(re.horas_actuales) + ' h de ' + re.docentes_actuales + ' docentes).' +
          (re.docentes_que_salen ? ' <span class="text-danger-emphasis"><i class="bi bi-exclamation-triangle-fill" aria-hidden="true"></i> ' + re.docentes_que_salen + ' docentes que no vienen en el fichero se quedarán sin horas (' + ui.numero(re.horas_que_salen) + ' h).</span>' : '') + '</span></label></div></div>' +
          '<div class="col-md-6"><div class="form-check opcion-modo"><input class="form-check-input" type="radio" name="modo" id="modo-actualizar" value="actualizar"' + (st.modo === 'actualizar' ? ' checked' : '') + '>' +
          '<label class="form-check-label" for="modo-actualizar"><strong>Actualizar solo los docentes del fichero</strong><span class="d-block small text-body-secondary">Para un POD parcial (p. ej. de un departamento). Solo cambian las horas de los ' + st.validacion.resumen.docentes + ' docentes del fichero (ahora ' + ui.numero(re.horas_actuales_de_los_docentes_del_fichero) + ' h); el resto se conserva.</span></label></div></div></div>' +
          (salen.length ? '<details class="mt-3"><summary class="small">Ver los docentes que se quedarían sin horas al sustituir (' + re.docentes_que_salen + ')</summary><ul class="small columnas-lista mt-2 mb-0">' +
            salen.map(function (d) { return '<li>' + ui.esc(d.nombre) + ' <span class="text-body-secondary">(' + ui.esc(d.identificador) + ', ' + ui.numero(d.horas) + ' h)</span></li>'; }).join('') + '</ul></details>' : '')) +
        '</div></div>';

      z.innerHTML =
        (items.length ? '<div class="alert alert-info" role="note"><i class="bi bi-info-circle-fill me-1" aria-hidden="true"></i>Revise las propuestas. Ya vienen elegidas las opciones más probables; solo tiene que cambiar las que no sean correctas.</div>'
          : '<div class="alert alert-success" role="status"><i class="bi bi-check-circle-fill me-1" aria-hidden="true"></i>Nada que conciliar: todos los valores existen o son docentes nuevos (' + c.docentes_nuevos + ').</div>') +
        bloqueNuevos + bloqueCentros + bloqueCambios + bloqueModo +
        '<div class="d-flex flex-wrap justify-content-between gap-2"><button type="button" class="btn btn-outline-secondary" data-accion="atras"><i class="bi bi-arrow-left me-1" aria-hidden="true"></i>Volver al informe</button>' +
        '<button type="button" class="btn btn-primary" data-accion="aplicar"><span class="spinner-border spinner-border-sm me-2 d-none" aria-hidden="true"></span><i class="bi bi-cloud-check me-1" aria-hidden="true"></i>Cargar el POD</button></div>';

      z.querySelectorAll('select[data-clave]').forEach(function (s) {
        s.addEventListener('change', function () {
          var v = s.value;
          st.decisiones[s.getAttribute('data-clave')] = v.indexOf('asignar:') === 0 ? { accion: 'asignar', id: parseInt(v.slice(8), 10) } : { accion: v };
        });
      });
      z.querySelectorAll('[data-todos]').forEach(function (b) {
        b.addEventListener('click', function () {
          var a = b.getAttribute('data-todos');
          cambios.forEach(function (it) { st.decisiones[it.clave] = { accion: a }; });
          pintar3(z, c, items);
        });
      });
      z.querySelectorAll('input[name="modo"]').forEach(function (r) { r.addEventListener('change', function () { st.modo = r.value; }); });
      z.querySelector('[data-accion="atras"]').addEventListener('click', function () { st.paso = 2; render(); });
      var boton = z.querySelector('[data-accion="aplicar"]');
      boton.addEventListener('click', function () {
        var modo = re.filas_actuales === 0 ? 'sustituir' : st.modo;
        var texto = '<p>Se cargarán <strong>' + ui.numero(st.validacion.resumen.filas_validas, 0) + ' filas</strong> (' + ui.numero(st.validacion.resumen.horas_totales) + ' h) en el curso <strong>' + ui.esc(re.curso_academico) + '</strong>.</p>' +
          (re.filas_actuales ? '<p class="mb-0">' + (modo === 'sustituir' ? 'Se <strong>sustituye todo el POD</strong> que había de este curso.' : 'Solo se sustituyen las horas de los docentes del fichero.') + '</p>' : '');
        ui.confirmar({ titulo: 'Cargar el POD', html: texto, aceptar: 'Cargar' }).then(function (si) {
          if (!si) { return; }
          boton.disabled = true;
          boton.querySelector('.spinner-border').classList.remove('d-none');
          PS.api.llamar('importacion', 'APLICAR', { id: st.validacion.id, modo: modo, decisiones: st.decisiones }, { tiempoEspera: TIEMPO_CARGA }).then(function (r) {
            st.resultado = r.datos;
            st.paso = 4;
            render();
          }, function (e) {
            boton.disabled = false;
            boton.querySelector('.spinner-border').classList.add('d-none');
            var det = e.errores ? ' ' + Object.keys(e.errores).map(function (k) { return e.errores[k]; }).join(' ') : '';
            ui.toast(e.mensaje + det, 'danger');
          });
        });
      });
    }

    // ------------------------------------------------------------ paso 4: resultado
    function paso4(z) {
      var r = st.resultado;
      z.innerHTML = '<div class="alert alert-success" role="status"><i class="bi bi-check-circle-fill me-1" aria-hidden="true"></i><strong>POD del curso ' + ui.esc(r.curso_academico) + ' cargado.</strong> El censo docente ya está actualizado.</div>' +
        '<div class="card shadow-sm mb-3"><div class="card-body">' + resultadoHtml(r) + '</div></div>' +
        '<div class="d-flex flex-wrap gap-2 justify-content-end"><a class="btn btn-outline-secondary" href="#/cargas/' + r.id + '">Ver el informe</a>' +
        '<button type="button" class="btn btn-outline-secondary" data-accion="nueva">Nueva carga</button>' +
        '<a class="btn btn-primary" href="#/docentes?curso_academico=' + encodeURIComponent(r.curso_academico) + '"><i class="bi bi-people me-1" aria-hidden="true"></i>Ver el censo docente</a></div>';
      z.querySelector('[data-accion="nueva"]').addEventListener('click', function () { PS.app.recargarVista(); });
    }

    // Arranque: la plantilla trae columnas, alias, límites y cursos
    cont.innerHTML = ui.cargando('Preparando el asistente…');
    return PS.api.llamar('importacion', 'PLANTILLA').then(function (r) {
      st.plantilla = r.datos;
      if (!st.curso) { st.curso = r.datos.curso_defecto; }
      render();
    }, function (e) { cont.innerHTML = ui.error(e, function () { asistente(cont, inicial); }); });
  }

  // ================================================================ vistas
  PS.vistas = PS.vistas || {};
  PS.vistas.cargaPod = { titulo: 'Carga del POD', render: function (cont) { return asistente(cont, null); } };

  PS.vistas.cargas = {
    titulo: 'Historial de cargas',
    render: function (cont) {
      var pagina = 1;
      cont.innerHTML = '<div class="cabecera-vista"><div><h1 class="h3 mb-1"><i class="bi bi-clock-history me-2" aria-hidden="true"></i>Historial de cargas del POD</h1>' +
        '<p class="text-body-secondary mb-0">Ficheros validados, aplicados o descartados, con su informe.</p></div>' +
        '<a class="btn btn-primary" href="#/pod"><i class="bi bi-cloud-upload me-1" aria-hidden="true"></i>Nueva carga</a></div>' +
        '<div class="card shadow-sm"><div class="card-body"><div data-zona="tabla"></div><div data-zona="pag"></div></div></div>';
      var zt = cont.querySelector('[data-zona="tabla"]'), zp = cont.querySelector('[data-zona="pag"]');
      function cargar() {
        zt.innerHTML = ui.cargando(); zp.innerHTML = '';
        return PS.api.llamar('importacion', 'SEARCH', { pagina: pagina, tam_pagina: 10, orden: 'reciente' }).then(function (r) {
          if (!r.datos.length) { zt.innerHTML = ui.vacio('bi-inbox', 'Todavía no se ha cargado ningún POD.'); return; }
          zt.innerHTML = '<div class="table-responsive"><table class="table table-hover align-middle mb-0"><thead class="table-light"><tr>' +
            '<th scope="col">Fecha</th><th scope="col">Fichero</th><th scope="col">Curso</th><th scope="col">Estado</th><th scope="col" class="text-end">Válidas</th><th scope="col" class="text-end">Rechazadas</th>' +
            '<th scope="col" class="text-end">Docentes</th><th scope="col" class="text-end">Horas</th><th scope="col" class="text-end">Informe</th></tr></thead><tbody>' +
            r.datos.map(function (i) {
              return '<tr><td class="text-nowrap">' + ui.esc(ui.fecha(i.creada)) + '<div class="small text-body-secondary">' + ui.esc(i.usuario || '') + '</div></td>' +
                '<td class="text-break">' + ui.esc(i.fichero) + '<div class="small text-body-secondary">' + ui.esc(i.codificacion) + ' · ' + ui.esc(i.separador) + '</div></td>' +
                '<td>' + ui.esc(i.curso_academico) + '</td><td>' + badgeEstado(i.estado) + '</td>' +
                '<td class="text-end">' + ui.numero(i.filas_validas, 0) + '</td><td class="text-end">' + (i.filas_rechazadas ? '<span class="text-danger-emphasis fw-semibold">' + ui.numero(i.filas_rechazadas, 0) + '</span>' : '0') + '</td>' +
                '<td class="text-end">' + i.docentes + '</td><td class="text-end">' + ui.numero(i.horas_totales) + '</td>' +
                '<td class="text-end"><a class="btn btn-sm btn-outline-primary" href="#/cargas/' + i.id + '" aria-label="Ver informe de ' + ui.esc(i.fichero) + '"><i class="bi bi-eye" aria-hidden="true"></i></a></td></tr>';
            }).join('') + '</tbody></table></div>';
          zp.appendChild(ui.paginador(r.paginacion, function (n) { pagina = n; cargar(); }));
        }, function (e) { zt.innerHTML = ui.error(e, cargar); });
      }
      return cargar();
    }
  };

  PS.vistas.carga = {
    titulo: 'Informe de carga',
    render: function (cont, ruta) {
      var id = parseInt(ruta.params.id, 10);
      cont.innerHTML = ui.cargando('Cargando informe…');
      return PS.api.llamar('importacion', 'SHOWCURRENT', { id: id }).then(function (r) {
        var d = r.datos;
        if (d.estado === 'validada') {
          // Se retoma el asistente en el paso 2
          return asistente(cont, { paso: 2, curso: d.curso_academico, validacion: d });
        }
        cont.innerHTML = '<nav aria-label="Ruta"><ol class="breadcrumb small"><li class="breadcrumb-item"><a href="#/cargas">Historial de cargas</a></li>' +
          '<li class="breadcrumb-item active" aria-current="page">' + ui.esc(d.fichero) + '</li></ol></nav>' +
          '<div class="cabecera-vista"><div><h1 class="h3 mb-1"><i class="bi bi-file-earmark-text me-2" aria-hidden="true"></i>' + ui.esc(d.fichero) + '</h1>' +
          '<p class="text-body-secondary mb-0">' + badgeEstado(d.estado) + ' · curso ' + ui.esc(d.curso_academico) + ' · validada el ' + ui.esc(ui.fecha(d.creada)) +
          (d.finalizada ? ' · ' + (d.estado === 'aplicada' ? 'aplicada' : 'descartada') + ' el ' + ui.esc(ui.fecha(d.finalizada)) : '') + (d.usuario ? ' por ' + ui.esc(d.usuario) : '') + '</p></div></div>' +
          (d.resultado ? '<div class="card shadow-sm mb-3"><div class="card-header bg-body"><h2 class="h6 mb-0">Resultado de la carga</h2></div><div class="card-body">' + resultadoHtml(d.resultado) + '</div></div>' : '') +
          '<div class="card shadow-sm mb-3"><div class="card-header bg-body"><h2 class="h6 mb-0">Validación</h2></div><div class="card-body">' + resumenValidacion(d) + '<div data-zona="inc"></div></div></div>';
        tablaInconsistencias(cont.querySelector('[data-zona="inc"]'), d.inconsistencias || [], d.inconsistencias_omitidas, d.fichero);
      }, function (e) { cont.innerHTML = ui.error(e); });
    }
  };
})(window.PS = window.PS || {});
