const p = require('../js/paginacion.js');

test('paginar corta la lista y calcula páginas', () => {
  const lista = Array.from({ length: 47 }, (_, i) => i + 1);
  const r = p.paginar(lista, 2, 10);
  expect(r.datos).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  expect(r.paginacion).toEqual({ pagina: 2, tam_pagina: 10, total: 47, paginas: 5 });
});

test('lista vacía tiene 1 página', () => {
  expect(p.paginar([], 1, 10).paginacion.paginas).toBe(1);
});

test('rango con puntos suspensivos', () => {
  expect(p.rango(7, 20)).toEqual([1, null, 6, 7, 8, null, 20]);
  expect(p.rango(1, 5)).toEqual([1, 2, null, 5]);
  expect(p.rango(1, 1)).toEqual([1]);
  expect(p.rango(2, 3)).toEqual([1, 2, 3]);
});

test('resumen', () => {
  expect(p.resumen({ pagina: 2, tam_pagina: 10, total: 47 })).toBe('Mostrando 11–20 de 47');
  expect(p.resumen({ pagina: 5, tam_pagina: 10, total: 47 })).toBe('Mostrando 41–47 de 47');
  expect(p.resumen({ pagina: 1, tam_pagina: 10, total: 0 })).toBe('Sin resultados');
});
