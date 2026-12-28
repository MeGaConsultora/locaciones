// El pie del recibo mostraba "Saldo pendiente" (que incluye los extras) pero el detalle solo listaba alquiler y servicios,
// así que no cerraba. Caso real: Benites, diciembre 2026: faltaban $433.858,54 de tres extras sin cobrar.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cargar, RAIZ, c2 } from './helpers.mjs';

const { completarDetallePendiente } = cargar('index.html', ['completarDetallePendiente']);
const suma = items => c2(items.reduce((s, it) => s + it.saldo, 0));
const servicios = () => [{ label: 'Alquiler', saldo: 358048.05 }, { label: 'EPE', saldo: 122438.90 }, { label: 'Agua', saldo: 22112.33 }];
const extra = (id, concepto, importe, mas = {}) => ({ id, concepto, importe, tipo: 'debito', a_cargo_de: 'inquilino', cobrado: false, ...mas });

test('Benites: los tres extras sin cobrar aparecen en el detalle y este cierra con el saldo', () => {
  const extras = [extra(957, 'CUOTA 2 EPE Boleta actual', 121564.4), extra(958, '578 kws no facturados (hasta 27459)', 282872.11), extra(959, 'Agua sin facturar hasta 563 (6 m3)', 29422.03)];
  const r = completarDetallePendiente(servicios(), extras, [], 936457.82);
  assert.deepEqual(r.map(i => i.label), ['Alquiler', 'EPE', 'Agua', 'CUOTA 2 EPE Boleta actual', '578 kws no facturados (hasta 27459)', 'Agua sin facturar hasta 563 (6 m3)']);
  assert.equal(suma(r), 936457.82);
});

test('no se listan los extras del propietario, los ya cobrados ni los tildados en este cobro', () => {
  const extras = [extra(1, 'Del propietario', 100, { a_cargo_de: 'propietario' }), extra(2, 'Ya cobrado', 200, { cobrado: true }), extra(3, 'Tildado ahora', 300), extra(4, 'Pendiente', 400)];
  const r = completarDetallePendiente([], extras, [3], 400);
  assert.deepEqual(r, [{ label: 'Pendiente', saldo: 400 }]);
});

test('un descuento o crédito resta y se muestra en negativo', () => {
  const r = completarDetallePendiente([{ label: 'Alquiler', saldo: 1000 }], [extra(1, 'Bonificación', 100, { tipo: 'descuento' }), extra(2, 'A favor', 50, { tipo: 'credito' })], [], 850);
  assert.deepEqual(r.map(i => i.saldo), [1000, -100, -50]);
});

test('si hay plata a cuenta sin imputar a ningún ítem, se descuenta en una línea y el detalle cierra igual', () => {
  const r = completarDetallePendiente([], [extra(1, 'Expensa extraordinaria', 1000)], [], 700);
  assert.deepEqual(r.at(-1), { label: 'Pagado a cuenta', saldo: -300 });
  assert.equal(suma(r), 700);
});

test('si el saldo es mayor que lo detallado, se agrega "Otros conceptos"', () => {
  const r = completarDetallePendiente([{ label: 'Alquiler', saldo: 500 }], [], [], 650);
  assert.deepEqual(r.at(-1), { label: 'Otros conceptos', saldo: 150 });
});

test('sin extras y con todo cuadrado el detalle queda igual que antes; diferencias de redondeo no agregan líneas', () => {
  assert.deepEqual(completarDetallePendiente(servicios(), [], [], 502599.28), servicios());
  assert.equal(completarDetallePendiente(servicios(), [], [], 502599.281).length, 3);
  assert.deepEqual(completarDetallePendiente([], [], [], 0), []);
});

test('el cobro usa el detalle completo en el recibo', () => {
  const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
  assert.match(html, /completarDetallePendiente\(itemsPendientes, extrasActuales\[p\.id\] \|\| \[\], extrasChkDetalle\.map\(e => e\.id\), nuevoSaldo\)/);
  assert.match(html, /itemsPendientes: detallePendiente,/);
});
