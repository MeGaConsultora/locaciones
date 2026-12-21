// Prórrogas y actualizador de alquileres. Caso real (26/11/2026): dos contratos trimestrales prorrogados quedaron con
// diciembre sin alquiler y el actualizador les aplicó un aumento que no les tocaba.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar, leerHtml } from './helpers.mjs';

const meses = (hoja, desde, importes) => {
  let [y, m] = desde.split('-').map(Number);
  return importes.map(importe_alquiler => {
    const mes = `${y}-${String(m).padStart(2, '0')}-01`;
    if (++m > 12) { m = 1; y++; }
    return { hoja, mes, importe_alquiler };
  });
};
const { leTocaActualizar, filasMesesNuevos } = cargar('index.html', ['leTocaActualizar', 'filasMesesNuevos']);
const secchi = { id: 1, hoja: 'S-C', periodicidad_actualizacion: 'Trimestral', vigencia_desde: '2020-01-01' };
const pagosSecchi = meses('S-C', '2026-04', [298764, 298764, 298764, 325055, 325055, 325055, 346899, 346899]);   // abr → nov
const monje = { id: 2, hoja: 'M-B', periodicidad_actualizacion: 'Trimestral', vigencia_desde: '2025-02-01' };
const pagosMonje = meses('M-B', '2026-05', [324041, 324041, 324041, 353075, 353075, 353075, 375248]);             // may → nov

test('le toca: caso real, diciembre no; enero sí para uno', () => {
  assert.equal(leTocaActualizar(secchi, '2026-12', pagosSecchi), false);
  assert.equal(leTocaActualizar(secchi, '2027-01', pagosSecchi), true);
  assert.equal(leTocaActualizar(monje, '2026-12', pagosMonje), false);
  assert.equal(leTocaActualizar(monje, '2027-02', pagosMonje), true);
});

test('le toca: periodicidad cambiada (fuera de fase) si el alquiler viene igual hace un período', () => {
  const c = { hoja: 'X', periodicidad_actualizacion: 'Trimestral', vigencia_desde: '2026-01-01' };
  const pagos = meses('X', '2026-05', [90, 100, 100, 100]);            // cambió en junio
  assert.equal(leTocaActualizar(c, '2026-08', pagos), false);
  assert.equal(leTocaActualizar(c, '2026-09', pagos), true);           // tres meses después del último cambio
});

test('le toca: sin historial sí; sin periodicidad no', () => {
  assert.equal(leTocaActualizar(secchi, '2026-12', []), true);
  assert.equal(leTocaActualizar({ ...secchi, periodicidad_actualizacion: 'Sin actualización' }, '2027-01', pagosSecchi), false);
});

test('prórroga: el mes dentro del período hereda el alquiler; desde el que toca actualizar quedan en 0', () => {
  const filas = filasMesesNuevos(secchi, 'S-C', ['2026-12', '2027-01', '2027-02'], pagosSecchi);
  assert.deepEqual(filas.map(f => [f.mes, f.importe_alquiler, f.total, f.saldo]),
    [['2026-12-01', 346899, 346899, 346899], ['2027-01-01', 0, 0, 0], ['2027-02-01', 0, 0, 0]]);
});

test('prórroga mes a mes: diciembre y enero heredan', () => {
  assert.deepEqual(filasMesesNuevos(monje, 'M-B', ['2026-12', '2027-01'], pagosMonje).map(f => f.importe_alquiler), [375248, 375248]);
});

test('prórroga: si el último mes está pendiente de actualizar, no hereda nada', () => {
  const pagos = [...pagosSecchi, { hoja: 'S-C', mes: '2026-12-01', importe_alquiler: 0 }];
  assert.deepEqual(filasMesesNuevos(secchi, 'S-C', ['2027-02'], pagos).map(f => f.importe_alquiler), [0]);
});

test('prórroga: "Sin actualización" mantiene el alquiler; sin periodicidad cargada queda en 0', () => {
  const s = { ...secchi, periodicidad_actualizacion: 'Sin actualización' };
  assert.deepEqual(filasMesesNuevos(s, 'S-C', ['2026-12', '2027-01'], pagosSecchi).map(f => f.importe_alquiler), [346899, 346899]);
  assert.deepEqual(filasMesesNuevos({ ...secchi, periodicidad_actualizacion: null }, 'S-C', ['2026-12'], pagosSecchi).map(f => f.importe_alquiler), [0]);
});

test('prórroga: se usa al editar el contrato, al regenerar meses y al revertir una rescisión', () => {
  assert.equal((leerHtml('index.html').match(/filasMesesNuevos\(/g) || []).length, 4);   // la función y sus 3 usos
});

// ---------- pantalla del actualizador ----------
function actualizador(previos = []) {
  const lista = { innerHTML: '' }, count = {};
  const els = { 'act-mes': { value: '2026-12' }, 'act-lista': lista, 'act-count': count, 'act-pct': { value: '6.1' }, 'act-desde': { value: '2026-12' } };
  const otro = { id: 3, hoja: 'O', titulo: 'Otro', periodicidad_actualizacion: 'Trimestral', vigencia_desde: '2026-09-01' };
  const env = {
    window: {}, TODAY: '2026-12-01', document: { getElementById: id => els[id] || null, querySelectorAll: () => previos },
    DB: { contratos: [otro, { ...secchi, titulo: 'Secchi' }],
      pagos: [...pagosSecchi, ...meses('O', '2026-09', [50, 50, 50]), { hoja: 'S-C', mes: '2026-12-01', importe_alquiler: 0 }, { hoja: 'O', mes: '2026-12-01', importe_alquiler: 0 }] },
    getEstado: () => 'vigente', formatMoney: n => '$' + n, actualizarBotonConfirmar() {}, setTimeout: () => {}
  };
  const f = cargar('index.html', ['leTocaActualizar', 'filtrarContratosActualizar'], env);
  f.filtrarContratosActualizar();
  const filas = [...lista.innerHTML.matchAll(/data-id="(\d+)" data-toca="(\d)" (checked)?/g)].map(m => [Number(m[1]), m[2], !!m[3]]);
  return { lista, count, filas };
}

test('actualizador: el que no le toca aparece primero, destildado y con aviso; el que le toca, tildado', () => {
  const a = actualizador();
  assert.deepEqual(a.filas, [[1, '0', false], [3, '1', true]]);
  assert.equal((a.lista.innerHTML.match(/No le toca según la periodicidad/g) || []).length, 1);
  assert.equal(a.count.textContent, '1 contrato/s');
});

test('actualizador: respeta lo que ya se había tildado o destildado', () => {
  const chk = (id, toca, checked) => ({ dataset: { id: String(id), toca }, checked });
  const a = actualizador([chk(1, '0', true), chk(3, '1', false)]);
  assert.deepEqual(a.filas, [[1, '0', true], [3, '1', false]]);
});
