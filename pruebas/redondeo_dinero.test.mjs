// Los campos de plata se guardan siempre a centavos (sin residuos de coma flotante como 28040.439999999995).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar, leerHtml } from './helpers.mjs';

function escritor() {
  const enviados = [];
  const env = { SB_URL: 'https://x', sbFetch: async (url, opts) => { enviados.push({ url, opts, body: JSON.parse(opts.body) }); return { text: async () => '' }; } };
  return { ...cargar('index.html', ['redondearDinero', 'sbPost', 'sbPatch'], env), enviados };
}

test('redondearDinero: deja los importes a centavos', () => {
  const { redondearDinero: r } = escritor();
  assert.deepEqual(r({ pagado_tgiu: 28040.439999999995, importe: 0.1 + 0.2, saldo: 1e-12, total: 619240.8300000001 }),
    { pagado_tgiu: 28040.44, importe: 0.3, saldo: 0, total: 619240.83 });
});

test('redondearDinero: cubre los campos de plata de la app', () => {
  const { redondearDinero: r } = escritor();
  for (const k of ['importe', 'importe_propietario', 'importe_alquiler', 'importe_extraido', 'importe_2do_vencimiento', 'monto', 'monto_fijo',
    'monto_inquilino', 'monto_epe', 'saldo', 'total', 'pagado_importe', 'pagado_inquilino', 'pagado_propietario', 'pagado_epe', 'honorarios']) {
    assert.equal(r({ [k]: 10.000000000001 })[k], 10, k);
  }
});

test('redondearDinero: no toca porcentajes, tasas, índices, textos, booleanos ni nulos', () => {
  const { redondearDinero: r } = escritor();
  const x = { pct_inquilino: 33.3333, interes_punitorio: 0.125, indice_actualizacion: 1.02345, pagado: 'SI', pagado_proveedor: true,
    importe_nota: null, monto_texto: '12.345', cuenta: 1.23456, mes: '2026-12-01' };
  assert.deepEqual(r(x), x);
});

test('redondearDinero: también filas en lista, y no modifica el objeto original', () => {
  const { redondearDinero: r } = escritor();
  const original = { importe: 1.005000000001 };
  assert.deepEqual(r([{ importe: 2.3000000000004 }, { total: 5 }]), [{ importe: 2.3 }, { total: 5 }]);
  r(original);
  assert.equal(original.importe, 1.005000000001);
});

test('sbPost y sbPatch mandan los importes ya redondeados', async () => {
  const e = escritor();
  await e.sbPatch('pagos', 5, { pagado_tgiu: 28040.439999999995, pct: 33.3333 });
  await e.sbPost('pagos_extras', { importe: 10.000000000002, concepto: 'x' });
  await e.sbPost('pagos_suministros', [{ importe: 1.1 + 2.2 }]);
  assert.deepEqual(e.enviados[0].body, { pagado_tgiu: 28040.44, pct: 33.3333 });
  assert.deepEqual(e.enviados[1].body, { importe: 10, concepto: 'x' });
  assert.deepEqual(e.enviados[2].body, [{ importe: 3.3 }]);
});

test('las dos escrituras directas a pagos_extras también redondean', () => {
  const src = leerHtml('index.html');
  assert.ok(src.includes('body:JSON.stringify(redondearDinero({[campo]:val}))'));
  assert.ok(src.includes('body:JSON.stringify(redondearDinero({concepto, importe, a_cargo_de:cargo'));
});
