// Revertir UN servicio (el ↩ de TGIU, Agua…) saca solo ese servicio del historial y descuenta solo su importe de
// Caja. Antes borraba el historial y la Caja de todo el cobro del mes, incluido el alquiler.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

const T = '2026-12-16T21:05:10Z';
const mov = (id, items, extra = {}) => ({ id, fecha: '2026-12-16', created_at: T, monto: items.reduce((s, i) => s + i.monto, 0),
  concepto: items.map(i => i.label).join(', '), items: JSON.stringify(items), ...extra });
const fila = (id, monto, extra = {}) => ({ id, monto, categoria: 'Cobro alquiler', concepto: 'Alquiler, TGIU — Abrate', fecha: '2026-12-16', created_at: '2026-12-16T21:05:11Z', ...extra });
const ALQ = { label: 'Alquiler', monto: 100000 }, TGIU = { label: 'TGIU', monto: 13340 };

const { planRevertir } = cargar('index.html', ['redondear2', 'planRevertir'], {});
const plan = (movs, caja, label = 'TGIU', clave = 'tgiu') => JSON.parse(JSON.stringify(planRevertir(movs, caja, { etiqueta: label, claveRendido: clave })));

test('saca solo ese servicio: el alquiler queda en el historial y en la Caja', () => {
  const p = plan([mov(1, [ALQ, TGIU])], [fila(7, 113340)]);
  assert.deepEqual(p.historialBorrar, []);
  assert.deepEqual(p.historialCambios, [{ id: 1, cambios: { items: JSON.stringify([ALQ]), monto: 100000, concepto: 'Alquiler' } }]);
  assert.deepEqual(p.cajaBorrar, []);
  assert.deepEqual(p.cajaCambios, [{ id: 7, cambios: { monto: 100000, concepto: 'Alquiler — Abrate' } }]);
  assert.equal(p.descuentoCaja, 13340);
});

test('si el cobro era solo de ese servicio, se borran su movimiento y su Caja', () => {
  const p = plan([mov(1, [TGIU])], [fila(7, 13340)]);
  assert.deepEqual([p.historialBorrar, p.cajaBorrar, p.historialCambios, p.cajaCambios], [[1], [7], [], []]);
});

test('cobro repartido en dos cuentas: se descuenta en proporción y la suma da exacta', () => {
  const p = plan([mov(1, [ALQ, TGIU])], [fila(7, 33333.33), fila(8, 80006.67)]);
  const total = p.cajaCambios.reduce((s, c) => s + c.cambios.monto, 0);
  assert.equal(Math.round(total * 100) / 100, 100000);
});

test('solo toca la operación donde se cobró el servicio; las demás quedan', () => {
  const otro = mov(2, [ALQ], { fecha: '2026-12-10', created_at: '2026-12-10T12:00:00Z' });
  const p = plan([otro, mov(1, [TGIU])], [fila(6, 100000, { fecha: '2026-12-10', created_at: '2026-12-10T12:00:01Z' }), fila(7, 13340)]);
  assert.deepEqual([p.historialBorrar, p.cajaBorrar, p.cajaCambios], [[1], [7], []]);
});

test('no toca honorarios ni pagos al propietario', () => {
  const hon = { id: 9, concepto: 'Honorarios', fecha: '2026-12-16', created_at: T, monto: 5, items: '[{"label":"Honorarios","monto":5}]' };
  const p = plan([mov(1, [TGIU]), hon], [fila(7, 13340), fila(10, 5, { categoria: 'Honorarios' }), fila(11, 9, { categoria: 'Pago a propietario' })]);
  assert.deepEqual([p.historialBorrar, p.cajaBorrar], [[1], [7]]);
});

test('lo cobrado directo al propietario no se descuenta de Caja y se saca de su registro', () => {
  const directo = { id: 3, concepto: 'RendidoDirectoPropietario', fecha: '2026-12-16', created_at: T, monto: 13340,
    items: JSON.stringify({ porItem: { tgiu: 13340 }, comisionAgregada: 0 }) };
  const p = plan([mov(1, [ALQ, TGIU]), directo], [fila(7, 100000)]);
  assert.equal(p.descuentoCaja, 0);
  assert.deepEqual([p.historialBorrar, p.cajaBorrar, p.cajaCambios], [[3], [], []]);
});

test('lo que llegó como excedente de otro mes se saca del historial sin tocar Caja', () => {
  const cascada = mov(4, [TGIU], { concepto: 'Excedente de mes anterior aplicado automáticamente' });
  const p = plan([cascada], [fila(7, 500)]);
  assert.deepEqual([p.historialBorrar, p.cajaBorrar, p.cajaCambios, p.descuentoCaja], [[4], [], [], 0]);
});

test('sin registro en el historial no se modifica la Caja', () => {
  const p = plan([], [fila(7, 113340)]);
  assert.equal(p.sinRegistro, true);
  assert.deepEqual([p.cajaBorrar, p.cajaCambios], [[], []]);
});

// ---------- revertirItem completo ----------
const COMUNES = ['redondear2', 'planRevertir', 'leerCobroParaRevertir', 'avisoRevertir', 'aplicarPlanRevertir'];
function armar({ aceptar = true, fallaLectura = false } = {}) {
  const hechos = [], preguntas = [], avisos = [];
  const pago = { id: 59333, total: 113340, saldo: 0, pagado: 'SI', pagado_importe: 113340 };
  const env = {
    DB: { contratos: [], pagos: [{ ...pago }] }, formatMoney: n => '$ ' + n, encodeURIComponent,
    confirm: m => { preguntas.push(m); return aceptar; }, toast: (m, tipo) => avisos.push([m, tipo]),
    sbGet: async tabla => {
      if (fallaLectura) throw new Error('sin conexión');
      return tabla === 'pagos' ? [pago] : tabla === 'movimientos_pagos' ? [mov(1, [ALQ, TGIU])] : [fila(7, 113340)];
    },
    sbPatch: async (tabla, id, cambios) => { hechos.push([tabla, id, cambios.monto ?? cambios.pagado_tgiu]); },
    sbDeleteWhere: async (tabla, q) => { hechos.push([tabla, q]); },
    revertirRendidoDirectoPropietario: async () => {}, _claveRendidoParaItem: (c, i) => i
  };
  const { revertirItem } = cargar('index.html', [...COMUNES, 'revertirItem'], env);
  return { hechos, preguntas, avisos, correr: () => revertirItem(59333, 'tgiu', 13340, 13340, 'Abrate', 4415, '2026-12', 8) };
}

test('avisa cuánto se descuenta de Caja y no borra el cobro entero', async () => {
  const t = armar();
  await t.correr();
  assert.match(t.preguntas[0], /TGIU \(\$ 13340\)/);
  assert.match(t.preguntas[0], /En Caja se descuentan \$ 13340\./);
  assert.deepEqual(t.hechos, [['pagos', 59333, 0], ['movimientos_pagos', 1, 100000], ['caja_movimientos', 7, 100000]]);
});

test('al cancelar, o si no se puede leer el historial, no cambia nada', async () => {
  const cancelado = armar({ aceptar: false });
  await cancelado.correr();
  assert.deepEqual(cancelado.hechos, []);
  const sinRed = armar({ fallaLectura: true });
  await sinRed.correr();
  assert.deepEqual(sinRed.hechos, []);
  assert.equal(sinRed.avisos[0][1], 'error');
});
