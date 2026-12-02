// Detalle de deuda (botón de "Ingresar Pago"): lo que está tildado se muestra y se suma, incluidos los honorarios.
// Caso real: Cingolani dic 2026 — honorarios tildados ($80.000 de $160.000 pendientes) pero el detalle solo traía
// una nota "no incluido en el saldo": el saldo daba $467.272,46 y el "Total a cobrar" $547.272,46.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

const formatMoney = n => '$ ' + Number(n).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function detalle({ honorarios, cuotas = [{ contrato_id: 7, monto_inquilino: 80000, pagado_inquilino: 0 }, { contrato_id: 7, monto_inquilino: 80000, pagado_inquilino: 0 }] }) {
  const p = { id: 1, hoja: 'Cingolani', mes: '2026-12-01', importe_alquiler: 424400, monto_agua: 26985.46, monto_tgiu: 15887, total: 467272.46, saldo: 467272.46, pagado_importe: 0 };
  let html = '';
  const env = {
    DB: { contratos: [{ id: 7, hoja: 'Cingolani', titulo: 'Cingolani' }] },
    DB_SUMINISTROS: [], DB_CONTRATO_PERSONAS: [], DB_PERSONAS: [], DB_INMUEBLES: [], DB_GASTOS_CUOTAS: cuotas,
    TODAY: '2026-12-02', formatMoney, encodeURIComponent,
    toast() {}, calcularIntereses: () => 0,
    sbGet: async tabla => tabla === 'pagos' ? [p] : [],
    window: { open: () => ({ document: { write: h => { html = h; }, close() {} } }) },
  };
  const { verDetalleDeuda } = cargar('index.html', ['redondear2', 'montoServicioInquilino', 'verDetalleDeuda'], env);
  return verDetalleDeuda('Cingolani', 7, '2026-12', false, null, { alquiler: true, epe: true, agua: true, tgiu: true, seguro: true, internet: true, expensas: true, ...honorarios }).then(() => html);
}

test('honorarios tildados: aparecen como una línea y suman al saldo (igual que el "Total a cobrar")', async () => {
  const html = await detalle({ honorarios: { honorarios: true, honorariosMonto: 80000 } });
  assert.match(html, /<td>Honorarios<\/td><td>\$\s80\.000,00<\/td>/);
  assert.match(html, /SALDO PENDIENTE<\/td><td>\$\s547\.272,46<\/td>/);
  assert.match(html, /Honorarios pendientes después de este pago: <strong>\$\s80\.000,00<\/strong>/);   // lo que queda de los $160.000
});

test('honorarios sin tildar: no se suman y queda la nota de siempre', async () => {
  const html = await detalle({ honorarios: { honorarios: false, honorariosMonto: 80000 } });
  assert.doesNotMatch(html, /<td>Honorarios<\/td>/);
  assert.match(html, /SALDO PENDIENTE<\/td><td>\$\s467\.272,46<\/td>/);
  assert.match(html, /Honorarios pendientes: <strong>\$\s160\.000,00<\/strong> \(no incluido en el saldo\)/);
});

test('honorarios tildados por todo lo adeudado: se suman y no queda ninguna nota', async () => {
  const html = await detalle({ honorarios: { honorarios: true, honorariosMonto: 160000 } });
  assert.match(html, /SALDO PENDIENTE<\/td><td>\$\s627\.272,46<\/td>/);
  assert.doesNotMatch(html, /honorarios-note">/);
});

test('el importe de honorarios es el que figura en pantalla (editable), no el de la cuota', async () => {
  const html = await detalle({ honorarios: { honorarios: true, honorariosMonto: 50000 } });
  assert.match(html, /<td>Honorarios<\/td><td>\$\s50\.000,00<\/td>/);
  assert.match(html, /SALDO PENDIENTE<\/td><td>\$\s517\.272,46<\/td>/);
  assert.match(html, /después de este pago: <strong>\$\s110\.000,00/);
});

test('sin honorarios pendientes no aparece nada de honorarios', async () => {
  const html = await detalle({ honorarios: { honorarios: false, honorariosMonto: 0 }, cuotas: [] });
  assert.doesNotMatch(html, /Honorarios/);
});

// ---------- lectura de lo tildado en la pantalla ----------
test('obtenerChecksCobroGP lee si los honorarios están tildados y con qué importe', () => {
  const el = (checked, value) => ({ checked, value });
  const pantalla = { 'cobro-chk-honorarios': el(true, '80000'), 'val-honorarios': { value: '65000' }, 'cobro-chk-epe': el(false, '1') };
  const env = { document: { getElementById: id => pantalla[id] || null, querySelectorAll: () => [] } };
  const { obtenerChecksCobroGP } = cargar('index.html', ['obtenerChecksCobroGP'], env);
  const r = obtenerChecksCobroGP();
  assert.equal(r.honorarios, true);
  assert.equal(r.honorariosMonto, 65000);          // el valor editado, no el de la casilla
  assert.equal(r.epe, false);                      // lo destildado se respeta
  assert.equal(r.agua, true);                      // lo que no tiene casilla no se filtra
  // sin la fila de honorarios en pantalla
  const { obtenerChecksCobroGP: sinHon } = cargar('index.html', ['obtenerChecksCobroGP'], { document: { getElementById: () => null, querySelectorAll: () => [] } });
  const s = sinHon();
  assert.equal(s.honorarios, false);
  assert.equal(s.honorariosMonto, 0);
});
