// Caso real (Abrate-Guglielmone): honorarios cobrados el 3/12 y alquiler de diciembre el 16/12. Al revertir el
// cobro del alquiler para rehacerlo se borraron también los honorarios (cuota en 0, sin historial ni Caja).
// Los honorarios cobrados en OTRA operación no se tocan; los cobrados junto con el alquiler sí se revierten.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

const hon = (id, creado, fecha, cuota = 1306, monto = 276000) => ({ id, concepto: 'Honorarios', monto, fecha, created_at: creado,
  items: JSON.stringify([{ label: 'Honorarios', monto, cuotas: [{ cuota_id: cuota, monto }] }]) });
const alq = (id, creado, fecha) => ({ id, concepto: 'Alquiler, EPE', monto: 623359.21, fecha, created_at: creado, items: '[]' });
const APARTE = hon(1694, '2026-12-03T20:34:31Z', '2026-12-03');
const ALQUILER = alq(1859, '2026-12-16T21:05:11Z', '2026-12-16');
const CAJA = [
  { id: 1, categoria: 'Honorarios', concepto: 'Honorarios — Abrate', fecha: '2026-12-03', created_at: '2026-12-03T20:34:32Z' },
  { id: 2, categoria: 'Cobro alquiler', concepto: 'Alquiler — Abrate', fecha: '2026-12-16', created_at: '2026-12-16T21:05:12Z' },
  { id: 3, categoria: 'Pago a propietario', concepto: 'Pago', fecha: '2026-12-16', created_at: '2026-12-16T21:06:00Z' },
];

function armar({ movs, caja = CAJA }) {
  const borrados = [], parches = [], preguntas = [];
  const p = { id: 59333, total: 623359.21, saldo: 0, pagado: 'SI', pagado_importe: 623359.21 };
  const cuota = { id: 1306, contrato_id: 4415, mes: '2026-09-01', monto_inquilino: 276000, pagado_inquilino: 276000 };
  const env = {
    DB: { contratos: [], pagos: [{ ...p }] }, DB_GASTOS_CUOTAS: [cuota], formatDate: d => d, formatMoney: n => '$' + n,
    toast() {}, confirm: m => { preguntas.push(m); return true; }, encodeURIComponent,
    sbGet: async tabla => tabla === 'pagos' ? [p] : tabla === 'movimientos_pagos' ? movs : tabla === 'caja_movimientos' ? caja : [],
    sbPatch: async (tabla, id, cambios) => { parches.push([tabla, id, cambios]); },
    sbDeleteWhere: async (tabla, q) => { borrados.push([tabla, q]); },
    revertirRendidoDirectoPropietario: async () => {}
  };
  const f = cargar('index.html', ['esHonorarioAparte', 'borrarMovimientosCajaDelCobro', 'revertirCobro', 'revertirItem'], env);
  return { ...f, borrados, parches, preguntas, cuota };
}
const revertir = t => t.revertirCobro('Abrate', 4415, '2026-12', 8);

test('honorarios cobrados aparte: la cuota, el historial y la Caja quedan como estaban', async () => {
  const t = armar({ movs: [APARTE, ALQUILER] });
  await revertir(t);
  assert.equal(t.parches.some(x => x[0] === 'gastos_inicio_cuotas'), false);
  assert.equal(t.cuota.pagado_inquilino, 276000);
  assert.deepEqual(t.borrados, [
    ['movimientos_pagos', 'pago_id=eq.59333&id=not.in.(1694)'],
    ['caja_movimientos', 'id=in.(2)'],
  ]);
  assert.match(t.preguntas[0], /honorarios cobrados aparte/i);
  assert.match(t.preguntas[0], /2026-12-03.*276000/);
});

test('honorarios cobrados junto con el alquiler: se revierten igual que antes', async () => {
  const junto = hon(1860, '2026-12-16T21:05:14Z', '2026-12-16');
  const t = armar({ movs: [junto, ALQUILER], caja: [{ id: 4, categoria: 'Honorarios', concepto: 'Honorarios — Abrate', fecha: '2026-12-16', created_at: '2026-12-16T21:05:15Z' }] });
  await revertir(t);
  assert.equal(t.cuota.pagado_inquilino, 0);
  assert.deepEqual(t.borrados, [['movimientos_pagos', 'pago_id=eq.59333'], ['caja_movimientos', 'id=in.(4)']]);
  assert.doesNotMatch(t.preguntas[0], /aparte/i);
});

test('mismo día pero en otro momento también cuenta como aparte', async () => {
  const t = armar({ movs: [hon(1, '2026-12-16T12:00:00Z', '2026-12-16'), ALQUILER], caja: [] });
  await revertir(t);
  assert.equal(t.cuota.pagado_inquilino, 276000);
});

test('revertir un solo servicio nunca borra honorarios (no descuenta la cuota, así que no puede borrar su registro)', async () => {
  const junto = { id: 4, categoria: 'Honorarios', concepto: 'Honorarios — Abrate', fecha: '2026-12-16', created_at: '2026-12-16T21:05:15Z' };
  const t = armar({ movs: [APARTE, ALQUILER], caja: [...CAJA, junto] });
  await t.revertirItem(59333, 'tgiu', 13340, 13340, 'Abrate', 4415, '2026-12', 8);
  assert.deepEqual(t.borrados, [
    ['movimientos_pagos', 'pago_id=eq.59333&concepto=neq.Honorarios'],
    ['caja_movimientos', 'id=in.(2)'],
  ]);
});

test('si no se puede leer el historial, no se borra ni se cambia nada', async () => {
  const t = armar({ movs: [] });
  const avisos = [];
  const env = { DB: { contratos: [] }, DB_GASTOS_CUOTAS: [], encodeURIComponent, confirm: () => true, toast: m => avisos.push(m),
    sbGet: async tabla => { if (tabla === 'pagos') return [{ id: 1 }]; throw new Error('sin conexión'); },
    sbPatch: async () => { t.parches.push('x'); }, sbDeleteWhere: async () => { t.borrados.push('x'); } };
  const { revertirCobro } = cargar('index.html', ['esHonorarioAparte', 'revertirCobro'], env);
  await revertirCobro('Abrate', 4415, '2026-12', 8);
  assert.deepEqual([t.parches, t.borrados], [[], []]);
  assert.match(avisos[0], /sin conexión/);
});
