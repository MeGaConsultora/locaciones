// "Servicios a abonar": una diferencia de punto flotante (28040.439999999995 vs 28040.44) no puede mostrar como
// "no abonado" a un inquilino que sí pagó. Caso real (21/12/2026): Neifert-Morales, TGIU de diciembre.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { cargar, leerHtml } from './helpers.mjs';

function informe({ pagado, importe = 28040.44, estado = '' }) {
  const els = {
    'srv-inf-anio': { value: '2026' }, 'srv-inf-mes': { value: '12' }, 'srv-inf-estado': { value: estado },
    'srv-inf-buscar': { value: '' }, 'srv-inf-contenido': { innerHTML: '' }, 'srv-inf-totales': { style: {} }
  };
  const env = {
    window: { _srvInformeTipo: 'srv-tgiu' }, document: { getElementById: id => els[id] || null },
    DB: { pagos: [{ id: 1, hoja: 'N-M', mes: '2026-12-01', pagado_tgiu: pagado, monto_tgiu: 0, total: 100, saldo: 0 }],
          contratos: [{ id: 7, hoja: 'N-M', titulo: 'Neifert-Morales' }] },
    DB_SUMINISTROS: [{ id: 971, contrato_id: 7, tipo: 'tgiu', nro_cuenta: '176300U', pct_inquilino: 100, pct_propietario: 0 }],
    leerPagosSuministros: async () => [{ id: 11, pago_id: 1, suministro_id: 971, importe, importe_propietario: 0, pagado_proveedor: true }],
    formatMoney: n => String(n), srvInfActualizarTotal() {}
  };
  return { ...cargar('index.html', ['renderSrvInforme'], env), els };
}
const abonoMarcado = e => e.els['srv-inf-contenido'].innerHTML.includes('color:#2d7a4f">✓');

test('servicios a abonar: cobrado 28040.439999999995 contra importe 28040.44 cuenta como abonado', async () => {
  const e = informe({ pagado: 28040.439999999995 });
  await e.renderSrvInforme();
  assert.ok(abonoMarcado(e));
});

test('servicios a abonar: no aparece en "No abonados por inquilino" si pagó', async () => {
  const e = informe({ pagado: 28040.439999999995, estado: 'adeudado' });
  await e.renderSrvInforme();
  assert.match(e.els['srv-inf-contenido'].innerHTML, /Sin registros/);
});

test('servicios a abonar: si faltan centavos de verdad, sigue sin abonar', async () => {
  const e = informe({ pagado: 28040.43 });
  await e.renderSrvInforme();
  assert.ok(!abonoMarcado(e));
});

test('cobros: lo acumulado por ítem se redondea a centavos (no se acumulan residuos de coma flotante)', () => {
  const src = leerHtml('index.html');
  assert.equal((src.match(/\] = yaPagado \+ pagar;/g) || []).length, 0, 'queda un acumulado sin redondear');
  assert.equal((src.match(/\] = redondear2\(yaPagado \+ pagar\);/g) || []).length, 3);
});
