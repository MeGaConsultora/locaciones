// El ↩ de "Pago a cuenta" y el de un extra cambiaban el saldo del mes pero dejaban la plata en Caja y en el
// historial. Ahora descuentan lo que se revierte, sin tocar el resto del cobro.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

const T = '2026-12-16T21:05:10Z';
const mov = (id, items, extra = {}) => ({ id, fecha: '2026-12-16', created_at: T, monto: items.reduce((s, i) => s + i.monto, 0),
  concepto: items.map(i => i.label).join(', '), items: JSON.stringify(items), ...extra });
const fila = (id, monto, extra = {}) => ({ id, monto, categoria: 'Cobro alquiler', concepto: 'x — Abrate', fecha: '2026-12-16', created_at: '2026-12-16T21:05:11Z', ...extra });
const COMUNES = ['redondear2', 'planRevertir', 'leerCobroParaRevertir', 'etiquetaExtra', 'avisoRevertir', 'aplicarPlanRevertir'];

function armar({ movs, caja, extras = [], pago, aceptar = true }) {
  const hechos = [], preguntas = [], rendidos = [];
  const p = { id: 1, total: 500000, saldo: 0, pagado: 'SI', ...pago };
  const env = {
    DB: { pagos: [{ ...p }], contratos: [] }, formatMoney: n => '$ ' + n, toast() {}, loadAll: async () => {}, editarMesConSolapa: async () => {},
    confirm: m => { preguntas.push(m); return aceptar; }, recargarGrilla: async () => {},
    sbGet: async tabla => ({ pagos: [p], movimientos_pagos: movs, caja_movimientos: caja, pagos_extras: extras })[tabla],
    sbPatch: async (tabla, id, cambios) => { if (tabla !== 'pagos') hechos.push([tabla, id, cambios.monto ?? cambios.cobrado]); },
    sbDeleteWhere: async (tabla, q) => { hechos.push([tabla, q]); },
    revertirRendidoDirectoPropietario: async (id, item) => { rendidos.push(item); }
  };
  const f = cargar('index.html', [...COMUNES, 'revertirPagoACuenta', 'revertirExtraCubierto'], env);
  return { ...f, hechos, preguntas, rendidos };
}

test('pago a cuenta: sale del historial y de Caja, con el concepto que se haya escrito', async () => {
  const t = armar({ movs: [mov(1, [{ label: 'A cuenta mayo 26', monto: 100000 }])], caja: [fila(7, 100000)], pago: { pagado_importe: 100000 } });
  await t.revertirPagoACuenta(1, 'H', 1, '2026-12', 8, 100000);
  assert.match(t.preguntas[0], /En Caja se descuentan \$ 100000\./);
  assert.deepEqual(t.hechos, [['movimientos_pagos', 'id=in.(1)'], ['caja_movimientos', 'id=in.(7)']]);
});

test('pago a cuenta junto a un extra cobrado: la plata del extra queda', async () => {
  const t = armar({ movs: [mov(1, [{ label: 'A cuenta', monto: 30000 }, { label: 'Arreglo', monto: 20000 }])], caja: [fila(7, 50000)],
    extras: [{ id: 5, concepto: 'Arreglo', cobrado: true, a_cargo_de: 'inquilino' }], pago: { pagado_importe: 50000 } });
  await t.revertirPagoACuenta(1, 'H', 1, '2026-12', 8, 30000);
  assert.deepEqual(t.hechos, [['movimientos_pagos', 1, 20000], ['caja_movimientos', 7, 20000]]);
});

test('pago a cuenta sin rastro en el historial: cambia el mes, avisa y no toca Caja', async () => {
  const t = armar({ movs: [], caja: [fila(7, 100000)], pago: { pagado_importe: 100000 } });
  await t.revertirPagoACuenta(1, 'H', 1, '2026-12', 8, 100000);
  assert.match(t.preguntas[0], /la Caja NO se modifica/);
  assert.deepEqual(t.hechos, []);
});

test('extra: descuenta solo ese extra; el alquiler del mismo cobro queda', async () => {
  const t = armar({ movs: [mov(1, [{ label: 'Alquiler', monto: 400000 }, { label: 'Arreglo', monto: 20000 }])], caja: [fila(7, 420000)],
    extras: [{ id: 5, concepto: 'Arreglo', cobrado: true, a_cargo_de: 'inquilino' }], pago: { pagado_importe: 420000 } });
  await t.revertirExtraCubierto(1, 5, 20000, 'H', 1, '2026-12', 8);
  assert.match(t.preguntas[0], /En Caja se descuentan \$ 20000\./);
  assert.deepEqual(t.hechos, [['pagos_extras', 5, false], ['movimientos_pagos', 1, 400000], ['caja_movimientos', 7, 400000]]);
  assert.deepEqual(t.rendidos, ['extra-5']);
});

test('extra cubierto por plata que entró a cuenta: sale de lo "a cuenta", nunca del alquiler', async () => {
  const t = armar({ movs: [mov(1, [{ label: 'Alquiler', monto: 400000 }, { label: 'Seña', monto: 15000 }])], caja: [fila(7, 415000)],
    extras: [{ id: 5, concepto: 'Arreglo', cobrado: true, a_cargo_de: 'inquilino' }], pago: { pagado_importe: 415000 } });
  await t.revertirExtraCubierto(1, 5, 20000, 'H', 1, '2026-12', 8);
  assert.match(t.preguntas[0], /En Caja se descuentan \$ 15000\./);
  assert.match(t.preguntas[0], /No hay registro en el historial de \$ 5000/);
});

test('un descuento (crédito) no toca la Caja; y al cancelar no cambia nada', async () => {
  const credito = armar({ movs: [mov(1, [{ label: 'Alquiler', monto: 400000 }])], caja: [fila(7, 400000)], pago: { pagado_importe: 400000 } });
  await credito.revertirExtraCubierto(1, 5, -20000, 'H', 1, '2026-12', 8);
  assert.match(credito.preguntas[0], /La Caja no se modifica/);
  assert.deepEqual(credito.hechos, [['pagos_extras', 5, false]]);
  const cancelado = armar({ movs: [mov(1, [{ label: 'A cuenta', monto: 100 }])], caja: [fila(7, 100)], pago: { pagado_importe: 100 }, aceptar: false });
  await cancelado.revertirPagoACuenta(1, 'H', 1, '2026-12', 8, 100);
  assert.deepEqual(cancelado.hechos, []);
});
