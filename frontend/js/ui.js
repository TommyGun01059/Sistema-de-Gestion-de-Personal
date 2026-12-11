/*
 * PODSpace · Componentes de interfaz reutilizables (Bootstrap 5, sin frameworks)
 *   toast, confirmar, formulario (modal con validación cliente + errores del servidor),
 *   paginador, barra de ocupación, estados de carga/vacío/error.
 */
(function (PS) {
  'use strict';

  function esc(v) {
    if (v === null || v === undefined) { return ''; }
    return String(v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function crear(html) {
    var t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  // ------------------------------------------------------------ avisos
  function toast(mensaje, tipo) {
    tipo = tipo || 'success';
    var zona = document.getElementById('zona-avisos');
    var icono = { success: 'bi-check-circle-fill', danger: 'bi-exclamation-triangle-fill', info: 'bi-info-circle-fill', warning: 'bi-exclamation-circle-fill' }[tipo];
    var el = crear(
      '<div class="toast align-items-center text-bg-' + tipo + ' border-0" role="status" aria-live="polite" aria-atomic="true">' +
      '<div class="d-flex"><div class="toast-body"><i class="bi ' + icono + ' me-2" aria-hidden="true"></i>' + esc(mensaje) + '</div>' +
      '<button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Cerrar"></button></div></div>');
    zona.appendChild(el);
    var t = new bootstrap.Toast(el, { delay: tipo === 'danger' ? 7000 : 3500 });
    el.addEventListener('hidden.bs.toast', function () { el.remove(); });
    t.show();
  }

  function modal(html) {
    var el = crear(html);
    document.body.appendChild(el);
    var m = new bootstrap.Modal(el);
    el.addEventListener('hidden.bs.modal', function () { m.dispose(); el.remove(); });
    return { el: el, m: m };
  }

  function confirmar(op) {
    return new Promise(function (resolver) {
      var resuelto = false;
      var r = modal(
        '<div class="modal fade" tabindex="-1" aria-labelledby="conf-titulo" aria-hidden="true"><div class="modal-dialog modal-dialog-centered"><div class="modal-content">' +
        '<div class="modal-header"><h2 class="modal-title fs-5" id="conf-titulo">' + esc(op.titulo || 'Confirmar') + '</h2>' +
        '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>' +
        '<div class="modal-body">' + (op.html || '<p class="mb-0">' + esc(op.mensaje) + '</p>') + '</div>' +
        '<div class="modal-footer"><button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancelar</button>' +
        '<button type="button" class="btn ' + (op.peligro ? 'btn-danger' : 'btn-primary') + '" data-accion="aceptar">' + esc(op.aceptar || 'Aceptar') + '</button></div>' +
        '</div></div></div>');
      r.el.querySelector('[data-accion="aceptar"]').addEventListener('click', function () { resuelto = true; r.m.hide(); resolver(true); });
      r.el.addEventListener('hidden.bs.modal', function () { if (!resuelto) { resolver(false); } });
      r.m.show();
    });
  }

  // ------------------------------------------------------------ formulario modal
  /**
   * op = {
   *   titulo, entidad (para PS.validacion), opcionesValidacion,
   *   campos: [{ nombre, etiqueta, tipo: 'text'|'number'|'select'|'textarea', opciones: [{valor, etiqueta}],
   *              requerido, ayuda, ancho, atributos: {}, auxiliar (no se envía), dependeDe, cargarOpciones(valores) }],
   *   valores: {}, textoGuardar, enviar: function (datos) → Promise
   * }
   * Resuelve con el resultado de enviar() o con null si se cancela.
   */
  function formulario(op) {
    return new Promise(function (resolver) {
      var resultado = null;
      var valores = Object.assign({}, op.valores || {});
      var filas = op.campos.map(function (c) {
        var id = 'f-' + c.nombre;
        var req = c.requerido ? ' <span class="text-danger" aria-hidden="true">*</span>' : '';
        var attrs = Object.keys(c.atributos || {}).map(function (k) { return k + '="' + esc(c.atributos[k]) + '"'; }).join(' ');
        var control;
        if (c.tipo === 'select') {
          control = '<select class="form-select" id="' + id + '" name="' + c.nombre + '"' + (c.requerido ? ' required' : '') + ' ' + attrs + '></select>';
        } else if (c.tipo === 'textarea') {
          control = '<textarea class="form-control" id="' + id + '" name="' + c.nombre + '" rows="2" ' + attrs + '></textarea>';
        } else {
          control = '<input class="form-control" type="' + (c.tipo || 'text') + '" id="' + id + '" name="' + c.nombre + '"' + (c.requerido ? ' required' : '') + ' ' + attrs + '>';
        }
        return '<div class="' + (c.ancho || 'col-12') + '"><label class="form-label" for="' + id + '">' + esc(c.etiqueta) + req + '</label>' + control +
          '<div class="invalid-feedback" id="' + id + '-error"></div>' + (c.ayuda ? '<div class="form-text">' + esc(c.ayuda) + '</div>' : '') + '</div>';
      }).join('');

      var r = modal(
        '<div class="modal fade" tabindex="-1" aria-labelledby="form-titulo" aria-hidden="true"><div class="modal-dialog modal-dialog-centered modal-lg"><div class="modal-content">' +
        '<form novalidate><div class="modal-header"><h2 class="modal-title fs-5" id="form-titulo">' + esc(op.titulo) + '</h2>' +
        '<button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button></div>' +
        '<div class="modal-body"><div class="alert alert-danger d-none" role="alert" data-error-general></div><div class="row g-3">' + filas + '</div>' +
        '<p class="small text-body-secondary mt-3 mb-0"><span class="text-danger">*</span> Campo obligatorio</p></div>' +
        '<div class="modal-footer"><button type="button" class="btn btn-outline-secondary" data-bs-dismiss="modal">Cancelar</button>' +
        '<button type="submit" class="btn btn-primary"><span class="spinner-border spinner-border-sm me-2 d-none" aria-hidden="true"></span>' + esc(op.textoGuardar || 'Guardar') + '</button></div>' +
        '</form></div></div></div>');
      var form = r.el.querySelector('form');
      var general = r.el.querySelector('[data-error-general]');
      var boton = form.querySelector('button[type="submit"]');

      function control(nombre) { return form.elements[nombre]; }

      function rellenarSelect(c, opciones) {
        var sel = control(c.nombre);
        var actual = valores[c.nombre];
        sel.innerHTML = '<option value="">' + esc(c.marcador || 'Seleccione…') + '</option>' + (opciones || []).map(function (o) {
          return '<option value="' + esc(o.valor) + '">' + esc(o.etiqueta) + '</option>';
        }).join('');
        if (actual !== undefined && actual !== null) { sel.value = String(actual); }
        sel.disabled = c.dependeDe ? !valores[c.dependeDe] : false;
      }

      function cargarDependientes(c) {
        if (!c.cargarOpciones) { rellenarSelect(c, c.opciones); return Promise.resolve(); }
        if (c.dependeDe && !valores[c.dependeDe]) { rellenarSelect(c, []); return Promise.resolve(); }
        control(c.nombre).disabled = true;
        return c.cargarOpciones(valores).then(function (ops) { rellenarSelect(c, ops); });
      }

      // Valores iniciales y desplegables (en orden: los dependientes después de su padre)
      var cadena = Promise.resolve();
      op.campos.forEach(function (c) {
        if (c.tipo === 'select') {
          cadena = cadena.then(function () { return cargarDependientes(c); });
        } else if (valores[c.nombre] !== undefined && valores[c.nombre] !== null) {
          control(c.nombre).value = valores[c.nombre];
        }
      });
      cadena.catch(function (e) { mostrarError(e); });

      // Cascadas: al cambiar un desplegable se recargan los que dependen de él
      op.campos.forEach(function (c) {
        control(c.nombre).addEventListener('change', function () {
          valores[c.nombre] = control(c.nombre).value || null;
          limpiarError(c.nombre);
          var hijos = op.campos.filter(function (h) { return h.dependeDe === c.nombre; });
          hijos.forEach(function (h) {
            valores[h.nombre] = null;
            cargarDependientes(h).then(function () {
              // Propaga el borrado a los nietos
              op.campos.filter(function (n) { return n.dependeDe === h.nombre; }).forEach(function (n) { valores[n.nombre] = null; rellenarSelect(n, []); });
            });
          });
        });
      });

      function limpiarError(nombre) {
        var el = control(nombre);
        if (el) { el.classList.remove('is-invalid'); el.removeAttribute('aria-invalid'); }
      }
      function mostrarErrores(errores) {
        var primero = null;
        Object.keys(errores || {}).forEach(function (nombre) {
          var el = control(nombre);
          if (!el) { return; }
          el.classList.add('is-invalid');
          el.setAttribute('aria-invalid', 'true');
          el.setAttribute('aria-describedby', 'f-' + nombre + '-error');
          r.el.querySelector('#f-' + nombre + '-error').textContent = errores[nombre];
          if (!primero) { primero = el; }
        });
        if (primero) { primero.focus(); }
        return !!primero;
      }
      function mostrarError(e) {
        general.textContent = (e && (e.mensaje || e.message)) || 'Error inesperado.';
        general.classList.remove('d-none');
      }

      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        general.classList.add('d-none');
        op.campos.forEach(function (c) { limpiarError(c.nombre); });
        var datos = {};
        op.campos.forEach(function (c) {
          if (!c.auxiliar) { datos[c.nombre] = control(c.nombre).value; }
        });
        if (op.entidad) {
          var v = PS.validacion.validar(op.entidad, Object.assign({}, op.fijos || {}, datos), op.opcionesValidacion);
          var visibles = {};
          Object.keys(v.errores).forEach(function (k) { if (control(k)) { visibles[k] = v.errores[k]; } });
          if (Object.keys(visibles).length) {
            mostrarErrores(visibles);
            mostrarError({ mensaje: 'Revise los campos marcados.' });
            return;
          }
        }
        boton.disabled = true;
        boton.querySelector('.spinner-border').classList.remove('d-none');
        op.enviar(Object.assign({}, op.fijos || {}, datos)).then(function (res) {
          resultado = res;
          r.m.hide();
        }, function (e) {
          mostrarError(e);
          if (e && e.errores) { mostrarErrores(e.errores); }
        }).then(function () {
          boton.disabled = false;
          boton.querySelector('.spinner-border').classList.add('d-none');
        });
      });

      r.el.addEventListener('shown.bs.modal', function () {
        var primero = form.querySelector('input:not([disabled]), select:not([disabled]), textarea');
        if (primero) { primero.focus(); }
      });
      r.el.addEventListener('hidden.bs.modal', function () { resolver(resultado); });
      r.m.show();
    });
  }

  // ------------------------------------------------------------ paginador
  function paginador(p, alCambiar) {
    var nav = document.createElement('nav');
    nav.setAttribute('aria-label', 'Paginación');
    nav.className = 'd-flex flex-wrap align-items-center justify-content-between gap-2 mt-3';
    var botones = PS.paginacion.rango(p.pagina, p.paginas, 1).map(function (n) {
      if (n === null) { return '<li class="page-item disabled"><span class="page-link">…</span></li>'; }
      return '<li class="page-item' + (n === p.pagina ? ' active' : '') + '"><button type="button" class="page-link" data-pagina="' + n + '"' +
        (n === p.pagina ? ' aria-current="page"' : '') + '>' + n + '</button></li>';
    }).join('');
    nav.innerHTML = '<span class="small text-body-secondary">' + esc(PS.paginacion.resumen(p)) + '</span>' +
      '<ul class="pagination pagination-sm mb-0">' +
      '<li class="page-item' + (p.pagina <= 1 ? ' disabled' : '') + '"><button type="button" class="page-link" data-pagina="' + (p.pagina - 1) + '" aria-label="Anterior">‹</button></li>' +
      botones +
      '<li class="page-item' + (p.pagina >= p.paginas ? ' disabled' : '') + '"><button type="button" class="page-link" data-pagina="' + (p.pagina + 1) + '" aria-label="Siguiente">›</button></li></ul>';
    nav.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-pagina]');
      if (b && !b.closest('.disabled') && !b.closest('.active')) { alCambiar(parseInt(b.getAttribute('data-pagina'), 10)); }
    });
    return nav;
  }

  // ------------------------------------------------------------ fragmentos
  function barraOcupacion(ocupados, reservados, capacidad) {
    capacidad = capacidad || 0;
    var po = capacidad ? Math.round(100 * ocupados / capacidad) : 0;
    var pr = capacidad ? Math.round(100 * reservados / capacidad) : 0;
    var libres = Math.max(0, capacidad - ocupados - reservados);
    var titulo = ocupados + ' ocupado(s), ' + reservados + ' reservado(s), ' + libres + ' libre(s) de ' + capacidad;
    return '<div class="ocupacion" title="' + esc(titulo) + '">' +
      '<div class="progress" role="img" aria-label="' + esc(titulo) + '">' +
      '<div class="progress-bar bg-ocupado" style="width:' + po + '%"></div>' +
      '<div class="progress-bar bg-reservado" style="width:' + pr + '%"></div></div>' +
      '<span class="ocupacion-texto">' + ocupados + '/' + capacidad + (reservados ? ' <span class="text-body-secondary">(+' + reservados + ' res.)</span>' : '') + '</span></div>';
  }

  function cargando(texto) {
    return '<div class="estado-vista" role="status"><div class="spinner-border text-primary" aria-hidden="true"></div><p class="mt-3 mb-0">' + esc(texto || 'Cargando…') + '</p></div>';
  }

  function vacio(icono, texto) {
    return '<div class="estado-vista"><i class="bi ' + icono + ' fs-1 text-body-tertiary" aria-hidden="true"></i><p class="mt-2 mb-0">' + esc(texto) + '</p></div>';
  }

  function error(e, reintentar) {
    var id = 'reintentar-' + Math.random().toString(36).slice(2);
    var html = '<div class="alert alert-danger d-flex align-items-start gap-2" role="alert"><i class="bi bi-exclamation-octagon-fill mt-1" aria-hidden="true"></i><div>' +
      '<strong>No se ha podido completar la operación.</strong><br>' + esc((e && (e.mensaje || e.message)) || 'Error inesperado.') +
      (reintentar ? '<div class="mt-2"><button type="button" class="btn btn-sm btn-outline-danger" id="' + id + '">Reintentar</button></div>' : '') + '</div></div>';
    if (reintentar) {
      setTimeout(function () { var b = document.getElementById(id); if (b) { b.addEventListener('click', reintentar); } }, 0);
    }
    return html;
  }

  function etiquetaDe(lista, valor) {
    for (var i = 0; i < (lista || []).length; i++) { if (lista[i].valor === valor) { return lista[i].etiqueta; } }
    return valor || '';
  }

  /** 1234.5 → «1.234,5» */
  function numero(n, decimales) {
    var v = Number(n || 0);
    return v.toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: decimales === undefined ? 2 : decimales });
  }

  /** «2026-11-20T16:05:00» → «20/11/2026 16:05» */
  function fecha(iso) {
    if (!iso) { return ''; }
    var m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(String(iso));
    return m ? m[3] + '/' + m[2] + '/' + m[1] + ' ' + m[4] + ':' + m[5] : String(iso);
  }

  /** Ofrece un texto para descargar como fichero. */
  function descargar(nombre, texto, tipo) {
    var url = URL.createObjectURL(new Blob([texto], { type: tipo || 'text/csv;charset=utf-8' }));
    var a = document.createElement('a');
    a.href = url; a.download = nombre;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  }

  function debounce(fn, ms) {
    var t;
    return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); };
  }

  /** Une con « · » las partes que tienen valor (los códigos nulos de tablas compartidas no salen como «null»). */
  function unir() {
    return Array.prototype.filter.call(arguments, function (x) { return x !== null && x !== undefined && x !== ''; }).join(' · ');
  }

  PS.ui = {
    esc: esc, crear: crear, toast: toast, confirmar: confirmar, formulario: formulario, paginador: paginador,
    barraOcupacion: barraOcupacion, cargando: cargando, vacio: vacio, error: error, etiquetaDe: etiquetaDe, debounce: debounce,
    numero: numero, fecha: fecha, descargar: descargar, unir: unir
  };
})(window.PS = window.PS || {});
