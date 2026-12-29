// Importador de EPE (confirmarImportarEPE): si una cuenta falla, se dice cuál; no alcanza con un número menor.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

function armar({ fallarPatchPago = null, fallarLecturaDe = null } = {}) {
  const ids = [1, 2, 3];
  const contratos = ids.map(id => ({ id, hoja: 'C' + id, titulo: 'Contrato ' + id }));
  const suministros = ids.map(id => ({ id: 10 + id, contrato_id: id, tipo: 'epe', nro_cuenta: '900' + id, pct_inquilino: 100, pct_propietario: 0 }));
  const pagos = ids.map(id => ({ id: 100 + id, hoja: 'C' + id, importe_alquiler: 100000, total: 100000, saldo: 100000 }));
  const posts = [], toasts = [], alertas = [];
  const env = {
    TODAY: '2026-12-29',
    DB: { contratos, pagos },
    DB_SUMINISTROS: suministros,
    window: { _epeImportMes: '2027-01',
      _epeImportDatos: ids.map(id => ({ pago_id: 100 + id, suministro_id: 10 + id, nro_cuenta: '900' + id, titular: 'Contrato ' + id, importe: 5000 })) },
    document: { querySelector: () => null, querySelectorAll: sel => sel.startsWith('.epe-chk-row') ? ids.map((_, i) => ({ dataset: { idx: String(i) } })) : [] },
    toast: (m, t) => toasts.push([m, t]), alert: m => alertas.push(m), console: { error() {} },
    closeModal() {}, loadAll: async () => {}, recargarSuministros: async () => {}, getEstado: () => 'vigente',
    retirarFilasServicioAjenas: async () => {}, getTotalServiciosPago: async (p, s, t) => t,
    sbGet: async (tabla, q) => {
      if (fallarLecturaDe && q.startsWith(`pago_id=eq.${fallarLecturaDe}&suministro_id`)) throw new Error('sin conexión');
      return [];
    },
    sbPost: async (tabla, fila) => posts.push(fila),
    sbPatch: async (tabla, id) => { if (id === fallarPatchPago) throw new Error('falla simulada'); },
  };
  const { confirmarImportarEPE } = cargar('index.html', ['confirmarImportarEPE', 'marcarImportando'], env);
  return { confirmarImportarEPE, posts, toasts, alertas };
}

test('todo bien: aviso de éxito y ningún cartel', async () => {
  const t = armar();
  await t.confirmarImportarEPE();
  assert.deepEqual(t.toasts, [['✓ 3 cuentas EPE importadas', 'success']]);
  assert.equal(t.alertas.length, 0);
});

test('si una cuenta falla, se nombra cuál y las demás se cargan', async () => {
  const t = armar({ fallarPatchPago: 102 });
  await t.confirmarImportarEPE();
  assert.deepEqual(t.toasts, [['2 cuentas EPE importadas · 1 con error', 'error']]);
  assert.match(t.alertas[0], /Contrato 2 \(cliente 9002\)/);
  assert.doesNotMatch(t.alertas[0], /Contrato [13] /);
});

test('si falla la lectura previa, no se crea una fila a ciegas y la cuenta figura como fallida', async () => {
  const t = armar({ fallarLecturaDe: 102 });
  await t.confirmarImportarEPE();
  assert.deepEqual(t.posts.map(p => p.pago_id), [101, 103]);
  assert.match(t.alertas[0], /Contrato 2 \(cliente 9002\)/);
});
