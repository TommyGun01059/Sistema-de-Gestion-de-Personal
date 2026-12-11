/** ui.unir: los códigos nulos de las tablas compartidas (DBUNI) no salen como «null». */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ctx = { window: {}, document: {} };
ctx.window.PS = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/ui.js'), 'utf8'), ctx);
const unir = ctx.window.PS.ui.unir;

test('une las partes con valor', () => {
  expect(unir('ESEI', 'Escola Superior')).toBe('ESEI · Escola Superior');
});

test('omite null, undefined y vacío', () => {
  expect(unir(null, 'Escola Superior')).toBe('Escola Superior');
  expect(unir(undefined, 'ED1', '', 'despacho 3')).toBe('ED1 · despacho 3');
  expect(unir(null)).toBe('');
});

test('conserva el cero', () => {
  expect(unir('Planta', 0)).toBe('Planta · 0');
});
