/*
 * PODSpace · Paginación (lógica pura, probada con Jest)
 */
(function (raiz, fabrica) {
  var modulo = fabrica();
  if (typeof module !== 'undefined' && module.exports) { module.exports = modulo; }
  raiz.PS = raiz.PS || {};
  raiz.PS.paginacion = modulo;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  /** Recorta una lista y devuelve los datos de la página y su paginación (formato de la API). */
  function paginar(lista, pagina, tam) {
    var total = lista.length;
    var paginas = Math.max(1, Math.ceil(total / tam));
    var inicio = (pagina - 1) * tam;
    return {
      datos: lista.slice(inicio, inicio + tam),
      paginacion: { pagina: pagina, tam_pagina: tam, total: total, paginas: paginas }
    };
  }

  /**
   * Números de página que muestra el paginador, con null donde va «…».
   * Ej.: (7, 20) → [1, null, 6, 7, 8, null, 20]
   */
  function rango(actual, paginas, alrededor) {
    alrededor = alrededor === undefined ? 1 : alrededor;
    if (paginas <= 1) { return [1]; }
    var r = [];
    var desde = Math.max(2, actual - alrededor);
    var hasta = Math.min(paginas - 1, actual + alrededor);
    r.push(1);
    if (desde > 2) { r.push(null); }
    for (var i = desde; i <= hasta; i++) { r.push(i); }
    if (hasta < paginas - 1) { r.push(null); }
    r.push(paginas);
    return r;
  }

  /** Texto «Mostrando 11–20 de 47». */
  function resumen(p) {
    if (!p || p.total === 0) { return 'Sin resultados'; }
    var desde = (p.pagina - 1) * p.tam_pagina + 1;
    var hasta = Math.min(p.total, p.pagina * p.tam_pagina);
    if (desde > p.total) { return 'Página fuera de rango (' + p.total + ' resultados)'; }
    return 'Mostrando ' + desde + '–' + hasta + ' de ' + p.total;
  }

  return { paginar: paginar, rango: rango, resumen: resumen };
});
