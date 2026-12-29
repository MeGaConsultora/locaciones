// "Regenerar meses" creaba el mes que faltaba pero después mostraba "Error: renderHonorariosFila is not defined":
// llamaba a una función que no existe (la fila de honorarios ya la dibuja recargarGrilla). Caso real: Simonutti-Quiroga.

import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

function montar(mesesQueYaHay) {
  const avisos = [], creados = [], grillas = [];
  const contrato = { id: 4370, hoja: 'Simonutti-Quiroga', titulo: 'Simonutti-Quiroga', vigencia_desde: '2026-01-15', vigencia_hasta: '2027-01-14', importe_inicial: 321660 };
  const env = {
    DB: { contratos: [contrato], pagos: [] },
    confirm: () => true,
    toast: (m, t) => avisos.push([m, t]),
    sbGet: async () => mesesQueYaHay.map(mes => ({ mes: mes + '-01' })),
    sbPost: async (tabla, filas) => { creados.push(...filas); },
    recargarGrilla: async c => grillas.push(c.hoja),
    filasMesesNuevos: (c, hoja, meses) => meses.map(k => ({ hoja, mes: k + '-01', importe_alquiler: 0 })),
  };
  const { regenerarMeses } = cargar('index.html', ['_limiteMesesContrato', 'regenerarMeses'], env);
  return { regenerarMeses, avisos, creados, grillas };
}
const DOCE = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`);

test('crea solo el mes que falta (enero 2027), redibuja la grilla y no muestra ningún error', async () => {
  const t = montar(DOCE);
  await t.regenerarMeses(4370, 'Simonutti-Quiroga');
  assert.deepEqual(t.creados.map(f => f.mes), ['2027-01-01']);
  assert.deepEqual(t.grillas, ['Simonutti-Quiroga']);
  assert.deepEqual(t.avisos, [['1 mes/es regenerados ✓', undefined]]);
});

test('si no falta ningún mes, avisa y tampoco da error', async () => {
  const t = montar([...DOCE, '2027-01']);
  await t.regenerarMeses(4370, 'Simonutti-Quiroga');
  assert.equal(t.creados.length, 0);
  assert.equal(t.avisos.length, 1);
  assert.match(t.avisos[0][0], /nada que regenerar/);
});
