// "Servicios a abonar": se puede ordenar por contrato, por N° de servicio y por importe (mayor a menor, y al revés).
import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

const CONTRATOS = [['Beta-Uno', 'B1', 300], ['Alfa-Dos', 'A2', 100], ['Gama-Tres', 'G3', 200], ['Delta-Cuatro', 'D4', 200]];

function pantalla() {
  const els = {
    'srv-inf-anio': { value: '2026' }, 'srv-inf-mes': { value: '11' }, 'srv-inf-estado': { value: '' },
    'srv-inf-buscar': { value: '' }, 'srv-inf-contenido': { innerHTML: '' }, 'srv-inf-totales': { style: {} }
  };
  const window = { _srvInformeTipo: 'srv-agua' };
  const env = {
    window, document: { getElementById: id => els[id] || null },
    DB: {
      pagos: CONTRATOS.map(([t], i) => ({ id: i + 1, hoja: t, mes: '2026-11-01', pagado_agua: 0, monto_agua: 0, total: 0, saldo: 0 })),
      contratos: CONTRATOS.map(([t], i) => ({ id: i + 1, hoja: t, titulo: t }))
    },
    DB_SUMINISTROS: CONTRATOS.map(([, nro], i) => ({ id: 100 + i, contrato_id: i + 1, tipo: 'agua', nro_cuenta: nro, pct_inquilino: 100, pct_propietario: 0 })),
    leerPagosSuministros: async () => CONTRATOS.map(([, , imp], i) => ({ id: 500 + i, pago_id: i + 1, suministro_id: 100 + i, importe: imp, importe_propietario: 0, pagado_proveedor: false })),
    formatMoney: n => String(n), srvInfActualizarTotal() {}
  };
  const f = cargar('index.html', ['renderSrvInforme', 'srvInfOrdenarPor'], env);
  const orden = () => [...els['srv-inf-contenido'].innerHTML.matchAll(/<strong>([^<]+)<\/strong>/g)].map(m => m[1]);
  const encabezadoImporte = () => (els['srv-inf-contenido'].innerHTML.match(/Importe([^<]*)<\/th>/) || [])[1];
  return { ...f, orden, encabezadoImporte, window };
}

test('por defecto se ordena por contrato (alfabético)', async () => {
  const p = pantalla();
  await p.renderSrvInforme();
  assert.deepEqual(p.orden(), ['Alfa-Dos', 'Beta-Uno', 'Delta-Cuatro', 'Gama-Tres']);
});

test('importe: la primera vez de mayor a menor (empates por contrato), y de nuevo lo invierte', async () => {
  const p = pantalla();
  await p.renderSrvInforme();
  await p.srvInfOrdenarPor('importe');
  assert.deepEqual(p.orden(), ['Beta-Uno', 'Delta-Cuatro', 'Gama-Tres', 'Alfa-Dos']);
  assert.match(p.encabezadoImporte(), /▾/);
  await p.srvInfOrdenarPor('importe');
  assert.deepEqual(p.orden(), ['Alfa-Dos', 'Delta-Cuatro', 'Gama-Tres', 'Beta-Uno']);
  assert.match(p.encabezadoImporte(), /▴/);
});

test('cambiar a otra columna y volver a importe empieza de nuevo de mayor a menor', async () => {
  const p = pantalla();
  await p.renderSrvInforme();
  await p.srvInfOrdenarPor('importe'); await p.srvInfOrdenarPor('importe');        // ahora ascendente
  await p.srvInfOrdenarPor('nro');
  assert.deepEqual(p.orden(), ['Alfa-Dos', 'Beta-Uno', 'Delta-Cuatro', 'Gama-Tres']);  // A2, B1, D4, G3
  await p.srvInfOrdenarPor('importe');
  assert.deepEqual(p.orden()[0], 'Beta-Uno');
  assert.match(p.encabezadoImporte(), /▾/);
});

test('contrato y N° de servicio siguen funcionando', async () => {
  const p = pantalla();
  await p.renderSrvInforme();
  await p.srvInfOrdenarPor('contrato');
  assert.deepEqual(p.orden(), ['Alfa-Dos', 'Beta-Uno', 'Delta-Cuatro', 'Gama-Tres']);
  assert.equal(p.encabezadoImporte(), '');
});
