// Importar EPE: las boletas del mes se encuentran aunque vivan en "boletas/<pago>/…" (sin el mes en la ruta).
// Antes el importador buscaba "epe/<mes>/" en pdf_path; al pasar las boletas a "boletas/…" (privacidad) mostraba
// siempre "No se encontraron boletas EPE".
import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

function entorno(pdfs, pagos, { vto = '1', mes = '2026-12' } = {}) {
  const wrap = { innerHTML: '' };
  const els = { 'epe-datos-wrap': wrap, 'epe-mes': { value: mes }, 'epe-vto': { value: vto } };
  const window = {};
  const env = {
    window, TODAY: '2026-12-11', document: { getElementById: id => els[id] || null },
    DB: { pagos, contratos: [{ id: 1, hoja: 'A-B', titulo: 'A-B' }] },
    DB_SUMINISTROS: [{ id: 5, contrato_id: 1, tipo: 'epe', nro_cuenta: '123456', pct_inquilino: 100, pct_propietario: 0 }],
    // sbGet imita al servidor: nunca devuelve más de 1000 filas por pedido. sbGetAll pagina y trae todas.
    sbGet: async (t) => (t === 'pagos_pdf' ? pdfs.slice(0, 1000) : []),
    sbGetAll: async (t) => (t === 'pagos_pdf' ? pdfs : []),
    _renderEPEPreview: datos => `FILAS:${datos.length}`,
    getEstado: () => 'vigente', formatMoney: n => String(n)
  };
  return { ...cargar('index.html', ['recargarDatosEPE'], env), wrap, window };
}
const pdf = (id, pago_id, pdf_path, extra = {}) => ({ id, pago_id, pdf_path, suministro_id: 5, importe_extraido: 1000, importe_2do_vencimiento: 1100, ...extra });

test('importar EPE: encuentra las boletas del mes por el mes del pago (ruta boletas/…)', async () => {
  const e = entorno(
    [pdf(1, 10, 'boletas/10/epe_1.pdf'), pdf(2, 11, 'boletas/11/epe_2.pdf')],
    [{ id: 10, hoja: 'A-B', mes: '2026-12-01' }, { id: 11, hoja: 'A-B', mes: '2026-11-01' }]);
  await e.recargarDatosEPE();
  assert.equal(e.wrap.innerHTML, 'FILAS:1');                    // solo la de diciembre
  assert.equal(e.window._epeImportDatos[0].pago_id, 10);
});

test('importar EPE: 2do vencimiento toma el importe del 2do vto.', async () => {
  const e = entorno([pdf(1, 10, 'boletas/10/epe_1.pdf')], [{ id: 10, hoja: 'A-B', mes: '2026-12-01' }], { vto: '2' });
  await e.recargarDatosEPE();
  assert.equal(e.window._epeImportDatos[0].importe, 1100);
  assert.equal(e.window._epeImportDatos[0].es_2do_vto, true);
});

test('importar EPE: sigue andando con la ruta vieja epe/<mes>/', async () => {
  const e = entorno([pdf(1, 10, 'epe/2026-12/x_123456.pdf')], []);
  await e.recargarDatosEPE();
  assert.equal(e.wrap.innerHTML, 'FILAS:1');
});

// Caso real (18/12/2026): hay 1130 boletas de EPE en total; las 143 de enero de 2027 son las MÁS NUEVAS (id 2408 a 2550).
// Un pedido común devuelve solo las primeras 1000 por id, y de enero entraban 13: el importador decía "13 boletas procesadas".
test('importar EPE: con más de 1000 boletas en total, se muestran TODAS las del mes (no solo las que entran en el tope)', async () => {
  const pdfs = [], pagos = [];
  for (let i = 0; i < 987; i++) { pdfs.push(pdf(1000 + i, 5000 + i, `boletas/${5000 + i}/epe_${i}.pdf`)); pagos.push({ id: 5000 + i, hoja: 'A-B', mes: '2026-11-01' }); }
  for (let i = 0; i < 143; i++) { pdfs.push(pdf(2408 + i, 9000 + i, `boletas/${9000 + i}/epe_${i}.pdf`)); pagos.push({ id: 9000 + i, hoja: 'A-B', mes: '2027-01-01' }); }
  assert.equal(pdfs.length, 1130);
  const e = entorno(pdfs, pagos, { mes: '2027-01' });
  await e.recargarDatosEPE();
  assert.equal(e.wrap.innerHTML, 'FILAS:143');
  assert.equal(e.window._epeImportDatos.length, 143);
});

test('importar EPE: sin boletas del mes muestra el aviso', async () => {
  const e = entorno([pdf(1, 11, 'boletas/11/epe_2.pdf')], [{ id: 11, hoja: 'A-B', mes: '2026-11-01' }]);
  await e.recargarDatosEPE();
  assert.match(e.wrap.innerHTML, /No se encontraron boletas EPE/);
});
