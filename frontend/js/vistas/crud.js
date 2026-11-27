/*
 * PODSpace · Vista genérica de listado CRUD
 *
 * Tabla con filtros (SEARCH_BY), sin filtros (SEARCH), ordenación por
 * columnas, paginación y acciones de alta (ADD), edición (EDIT) y borrado
 * (DELETE). Cada pantalla del inventario solo declara sus columnas, filtros
 * y formulario.
 */
(function (PS) {
  'use strict';
  var ui = PS.ui;
  var estados = {}; // filtros y página de cada listado, para conservarlos al volver

  // ------------------------------------------------------------ opciones de desplegables
  PS.opciones = {
    centros: function () {
      return PS.api.todos('centro').then(function (l) {
        return l.map(function (c) { return { valor: c.id, etiqueta: c.codigo + ' · ' + c.nombre }; });
      });
    },
    edificios: function (centroId) {
      return PS.api.todos('edificio', centroId ? { centro_id: centroId } : null).then(function (l) {
        return l.map(function (e) { return { valor: e.id, etiqueta: (centroId ? '' : e.centro_codigo + ' · ') + e.codigo + ' · ' + e.nombre }; });
      });
    },
    plantas: function (edificioId) {
      return PS.api.todos('planta', { edificio_id: edificioId }).then(function (l) {
        return l.map(function (p) { return { valor: p.id, etiqueta: 'Planta ' + p.numero + ' · ' + p.nombre }; });
      });
    }
  };

  /** Pide confirmación y borra un registro. Devuelve Promise<boolean> (true si se borró). */
  PS.borrarConConfirmacion = function (controlador, id, descripcion) {
    return ui.confirmar({
      titulo: 'Borrar ' + descripcion,
      html: '<p>¿Seguro que quiere borrar <strong>' + ui.esc(descripcion) + '</strong>?</p><p class="mb-0 small text-body-secondary">Esta acción no se puede deshacer.</p>',
      aceptar: 'Borrar', peligro: true
    }).then(function (si) {
      if (!si) { return false; }
      return PS.api.llamar(controlador, 'DELETE', { id: id }).then(function () {
        ui.toast('Se ha borrado ' + descripcion + '.');
        return true;
      }, function (e) {
        ui.toast(e.mensaje, 'danger');
        return false;
      });
    });
  };

  PS.crud = {
    /**
     * def = { controlador, titulo, descripcion, icono, textoNuevo, columnas, filtros, formulario(fila),
     *         entidad, nombreFila(fila), enlaceFila(fila), ordenDefecto }
     * Opciones (E3):
     *   soloLectura   sin alta, edición ni borrado (solo el enlace al detalle, si lo hay)
     *   accionLista   acción fija para listar (p. ej. 'PUESTOS') en vez de SEARCH / SEARCH_BY
     *   botones       HTML de los botones de la cabecera (sustituye a «Nuevo …»)
     *   antesDeTabla  HTML que va entre los filtros y la tabla (p. ej. un resumen)
     *   alCargar(respuesta, filtros, cont)  se llama tras cada carga
     */
    crearVista: function (def) {
      return {
        titulo: def.titulo,
        render: function (cont, ruta) {
          var claveEstado = def.clave || def.controlador;
          var est = estados[claveEstado] || (estados[claveEstado] = { pagina: 1, orden: def.ordenDefecto || null, dir: 'asc', filtros: {} });
          // Filtros que llegan en la URL (#/despachos?edificio_id=3) mandan sobre los guardados
          var q = ruta.query || {};
          if (Object.keys(q).length) {
            est.filtros = {};
            Object.keys(q).forEach(function (k) { est.filtros[k] = q[k]; });
            est.pagina = 1;
          }

          cont.innerHTML =
            '<div class="cabecera-vista"><div><h1 class="h3 mb-1"><i class="bi ' + def.icono + ' me-2" aria-hidden="true"></i>' + ui.esc(def.titulo) + '</h1>' +
            '<p class="text-body-secondary mb-0">' + ui.esc(def.descripcion || '') + '</p></div>' +
            (def.soloLectura ? '<div class="d-flex flex-wrap gap-2">' + (def.botones || '') + '</div>'
              : '<button type="button" class="btn btn-primary" data-accion="nuevo"><i class="bi bi-plus-lg me-1" aria-hidden="true"></i>' + ui.esc(def.textoNuevo) + '</button>') + '</div>' +
            (def.antesDeTabla || '') +
            '<div class="card shadow-sm"><div class="card-body">' +
            ((def.filtros || []).length ? '<button type="button" class="btn btn-sm btn-outline-secondary w-100 mb-3 d-md-none" data-accion="ver-filtros" aria-controls="filtros-' + def.controlador + '" aria-expanded="false"><i class="bi bi-funnel me-1" aria-hidden="true"></i>Filtros</button>' : '') +
            '<form id="filtros-' + def.controlador + '" class="row g-2 align-items-end mb-3 filtros' + (Object.keys(est.filtros).some(function (k) { return est.filtros[k]; }) ? '' : ' cerrados') + '" role="search" aria-label="Filtros de ' + ui.esc(def.titulo) + '"></form>' +
            '<div data-zona="tabla"></div><div data-zona="paginador"></div></div></div>';

          var formFiltros = cont.querySelector('.filtros');
          var botonFiltros = cont.querySelector('[data-accion="ver-filtros"]');
          if (botonFiltros) {
            botonFiltros.setAttribute('aria-expanded', String(!formFiltros.classList.contains('cerrados')));
            botonFiltros.addEventListener('click', function () {
              var cerrado = formFiltros.classList.toggle('cerrados');
              botonFiltros.setAttribute('aria-expanded', String(!cerrado));
            });
          }
          var zonaTabla = cont.querySelector('[data-zona="tabla"]');
          var zonaPag = cont.querySelector('[data-zona="paginador"]');

          // ---------------- filtros
          (def.filtros || []).forEach(function (f) {
            var id = 'filtro-' + f.nombre;
            var col = document.createElement('div');
            col.className = f.ancho || 'col-sm-6 col-lg-3';
            if (f.tipo === 'select') {
              col.innerHTML = '<label class="form-label small mb-1" for="' + id + '">' + ui.esc(f.etiqueta) + '</label>' +
                '<select class="form-select form-select-sm" id="' + id + '" name="' + f.nombre + '"><option value="">' + ui.esc(f.todos || 'Todos') + '</option></select>';
            } else {
              col.innerHTML = '<label class="form-label small mb-1" for="' + id + '">' + ui.esc(f.etiqueta) + '</label>' +
                '<div class="input-group input-group-sm"><span class="input-group-text"><i class="bi bi-search" aria-hidden="true"></i></span>' +
                '<input type="search" class="form-control" id="' + id + '" name="' + f.nombre + '" placeholder="' + ui.esc(f.marcador || '') + '"></div>';
            }
            formFiltros.appendChild(col);
          });
          if ((def.filtros || []).length) {
            var colLimpiar = document.createElement('div');
            colLimpiar.className = 'col-auto';
            colLimpiar.innerHTML = '<button type="button" class="btn btn-sm btn-outline-secondary" data-accion="limpiar"><i class="bi bi-x-circle me-1" aria-hidden="true"></i>Limpiar filtros</button>';
            formFiltros.appendChild(colLimpiar);
          }

          function cargarOpcionesFiltro(f) {
            var sel = formFiltros.elements[f.nombre];
            if (f.dependeDe && !est.filtros[f.dependeDe]) {
              sel.innerHTML = '<option value="">' + ui.esc(f.todos || 'Todos') + '</option>';
              sel.disabled = true;
              return Promise.resolve();
            }
            sel.disabled = false;
            var promesa = f.cargarOpciones ? f.cargarOpciones(est.filtros) : Promise.resolve(f.opciones || []);
            return promesa.then(function (ops) {
              sel.innerHTML = '<option value="">' + ui.esc(f.todos || 'Todos') + '</option>' + ops.map(function (o) {
                return '<option value="' + ui.esc(o.valor) + '">' + ui.esc(o.etiqueta) + '</option>';
              }).join('');
              sel.value = est.filtros[f.nombre] || '';
            });
          }

          var cadena = Promise.resolve();
          (def.filtros || []).forEach(function (f) {
            if (f.tipo === 'select') {
              cadena = cadena.then(function () { return cargarOpcionesFiltro(f); });
            } else {
              formFiltros.elements[f.nombre].value = est.filtros[f.nombre] || '';
            }
          });
          cadena.catch(function (e) { ui.toast(e.mensaje || 'No se han podido cargar los filtros.', 'danger'); });

          var recargarDebounce = ui.debounce(function () { est.pagina = 1; cargar(); }, 300);
          formFiltros.addEventListener('input', function (ev) {
            if (ev.target.tagName === 'INPUT') { est.filtros[ev.target.name] = ev.target.value; recargarDebounce(); }
          });
          formFiltros.addEventListener('change', function (ev) {
            if (ev.target.tagName !== 'SELECT') { return; }
            est.filtros[ev.target.name] = ev.target.value;
            // Vacía y recarga los filtros que dependen de este
            (def.filtros || []).filter(function (h) { return h.dependeDe === ev.target.name; }).forEach(function (h) {
              est.filtros[h.nombre] = '';
              cargarOpcionesFiltro(h).then(function () {
                (def.filtros || []).filter(function (n) { return n.dependeDe === h.nombre; }).forEach(function (n) { est.filtros[n.nombre] = ''; cargarOpcionesFiltro(n); });
              });
            });
            est.pagina = 1;
            cargar();
          });
          formFiltros.addEventListener('submit', function (ev) { ev.preventDefault(); });
          formFiltros.addEventListener('click', function (ev) {
            if (!ev.target.closest('[data-accion="limpiar"]')) { return; }
            est.filtros = {};
            est.pagina = 1;
            if (window.location.hash.indexOf('?') !== -1) { window.location.hash = window.location.hash.split('?')[0]; return; }
            PS.app.recargarVista();
          });

          // ---------------- tabla
          function cargar() {
            zonaTabla.innerHTML = ui.cargando();
            zonaPag.innerHTML = '';
            var filtrosActivos = {};
            Object.keys(est.filtros).forEach(function (k) { if (est.filtros[k] !== '' && est.filtros[k] !== null && est.filtros[k] !== undefined) { filtrosActivos[k] = est.filtros[k]; } });
            var hayFiltros = Object.keys(filtrosActivos).length > 0;
            var params = Object.assign({}, filtrosActivos, { pagina: est.pagina, tam_pagina: (window.PODSPACE_CONFIG || {}).TAM_PAGINA || 10 });
            if (est.orden) { params.orden = est.orden; params.dir = est.dir; }
            return PS.api.llamar(def.controlador, def.accionLista || (hayFiltros ? 'SEARCH_BY' : 'SEARCH'), params).then(function (r) {
              if (r.paginacion.pagina > r.paginacion.paginas && r.paginacion.total > 0) { est.pagina = r.paginacion.paginas; return cargar(); }
              pintar(r.datos, r.paginacion, hayFiltros);
              if (def.alCargar) { def.alCargar(r, filtrosActivos, cont); }
            }, function (e) {
              zonaTabla.innerHTML = ui.error(e, cargar);
            });
          }

          function pintar(filas, pag, hayFiltros) {
            if (!filas.length) {
              zonaTabla.innerHTML = ui.vacio(hayFiltros ? 'bi-funnel' : def.icono, hayFiltros ? 'Ningún resultado con estos filtros.'
                : def.soloLectura ? (def.textoVacio || 'No hay datos.') : 'Todavía no hay registros. Use «' + def.textoNuevo + '» para crear el primero.');
              return;
            }
            var ordenActual = est.orden || def.ordenDefecto;
            var cab = def.columnas.map(function (c) {
              if (!c.orden) { return '<th scope="col" class="' + (c.clase || '') + '">' + ui.esc(c.etiqueta) + '</th>'; }
              var activo = ordenActual === c.orden;
              var aria = activo ? (est.dir === 'desc' ? 'descending' : 'ascending') : 'none';
              var icono = activo ? (est.dir === 'desc' ? 'bi-sort-down' : 'bi-sort-up') : 'bi-arrow-down-up text-body-tertiary';
              return '<th scope="col" class="' + (c.clase || '') + '" aria-sort="' + aria + '"><button type="button" class="btn-orden" data-orden="' + c.orden + '">' +
                ui.esc(c.etiqueta) + ' <i class="bi ' + icono + '" aria-hidden="true"></i></button></th>';
            }).join('') + (def.soloLectura && !def.enlaceFila ? '' : '<th scope="col" class="text-end">' + (def.soloLectura ? '<span class="visually-hidden">Detalle</span>' : 'Acciones') + '</th>');
            var cuerpo = filas.map(function (f) {
              var acciones = '';
              if (def.enlaceFila) {
                acciones += '<a class="btn btn-sm btn-outline-primary" href="' + def.enlaceFila(f) + '" title="Ver detalle" aria-label="Ver detalle de ' + ui.esc(def.nombreFila(f)) + '"><i class="bi bi-eye" aria-hidden="true"></i></a>';
              }
              if (!def.soloLectura) {
                acciones += '<button type="button" class="btn btn-sm btn-outline-secondary" data-editar="' + f.id + '" title="Editar" aria-label="Editar ' + ui.esc(def.nombreFila(f)) + '"><i class="bi bi-pencil" aria-hidden="true"></i></button>' +
                  '<button type="button" class="btn btn-sm btn-outline-danger" data-borrar="' + f.id + '" title="Borrar" aria-label="Borrar ' + ui.esc(def.nombreFila(f)) + '"><i class="bi bi-trash" aria-hidden="true"></i></button>';
              }
              return '<tr>' + def.columnas.map(function (c) { return '<td class="' + (c.clase || '') + '">' + c.render(f) + '</td>'; }).join('') +
                (acciones ? '<td class="text-end text-nowrap"><div class="btn-group" role="group">' + acciones + '</div></td>' : '') + '</tr>';
            }).join('');
            zonaTabla.innerHTML = '<div class="table-responsive"><table class="table table-hover align-middle mb-0"><thead class="table-light"><tr>' + cab + '</tr></thead><tbody>' + cuerpo + '</tbody></table></div>';
            zonaPag.innerHTML = '';
            zonaPag.appendChild(ui.paginador(pag, function (n) { est.pagina = n; cargar(); }));

            zonaTabla.querySelectorAll('[data-orden]').forEach(function (b) {
              b.addEventListener('click', function () {
                var o = b.getAttribute('data-orden');
                if ((est.orden || def.ordenDefecto) === o) { est.dir = est.dir === 'asc' ? 'desc' : 'asc'; } else { est.orden = o; est.dir = 'asc'; }
                cargar();
              });
            });
            zonaTabla.querySelectorAll('[data-editar]').forEach(function (b) {
              b.addEventListener('click', function () {
                var fila = filas.filter(function (x) { return String(x.id) === b.getAttribute('data-editar'); })[0];
                abrirFormulario(fila);
              });
            });
            zonaTabla.querySelectorAll('[data-borrar]').forEach(function (b) {
              b.addEventListener('click', function () {
                var fila = filas.filter(function (x) { return String(x.id) === b.getAttribute('data-borrar'); })[0];
                PS.borrarConConfirmacion(def.controlador, fila.id, def.nombreFila(fila)).then(function (borrado) { if (borrado) { cargar(); } });
              });
            });
          }

          function abrirFormulario(fila) {
            def.formulario(fila || null, est.filtros).then(function (f) {
              return ui.formulario({
                titulo: fila ? 'Editar ' + def.nombreFila(fila) : def.textoNuevo,
                entidad: def.entidad, opcionesValidacion: f.opcionesValidacion, campos: f.campos, valores: f.valores, fijos: f.fijos,
                textoGuardar: fila ? 'Guardar cambios' : 'Crear',
                enviar: function (datos) {
                  if (fila) { datos.id = fila.id; }
                  return PS.api.llamar(def.controlador, fila ? 'EDIT' : 'ADD', datos);
                }
              });
            }).then(function (r) {
              if (r) {
                ui.toast(fila ? 'Cambios guardados.' : 'Se ha creado ' + def.nombreFila(r.datos) + '.');
                cargar();
              }
            }, function (e) { ui.toast(e.mensaje || 'No se ha podido abrir el formulario.', 'danger'); });
          }

          if (!def.soloLectura) { cont.querySelector('[data-accion="nuevo"]').addEventListener('click', function () { abrirFormulario(null); }); }
          cadena.then(cargar, cargar);
        }
      };
    }
  };
})(window.PS = window.PS || {});
