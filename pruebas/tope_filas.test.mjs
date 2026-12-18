// El servidor devuelve como máximo 1000 filas por pedido y no avisa cuando corta. Tres protecciones:
//  - red de seguridad en sbGet: si una lectura devuelve justo 1000 filas, se avisa (una vez por tabla) y queda en el registro;
//  - leerPagosSuministros: los importes de servicios de muchos pagos (un mes entero ronda las 480 filas), por trozos y paginados;
//  - leerMovimientosPagosDelRango: el Listado de pagos con un rango largo (200-260 movimientos por mes) ya no pierde los más viejos.
// Casos reales: Importar EPE mostraba 13 de las 143 boletas de enero de 2027 (pagos_pdf pasó de 1000 filas).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cargar, RAIZ } from './helpers.mjs';

const filas = n => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));

function montarSbGet(respuesta) {
  const avisos = [], registros = [];
  const env = {
    SB_URL: 'https://x.supabase.co', TOPE_FILAS_SERVIDOR: 1000, _topesYaAvisados: new Set(),
    sbFetch: async () => ({ json: async () => respuesta.valor }),
    toast: (m, t) => avisos.push([m, t]),
    console: { warn: (...a) => registros.push(a.join(' ')), error() {}, log() {} },
  };
  const { sbGet } = cargar('index.html', ['avisarPosibleTope', 'sbGet'], env);
  return { sbGet, avisos, registros };
}

test('red de seguridad: una lectura que devuelve 999 filas no avisa nada', async () => {
  const t = montarSbGet({ valor: filas(999) });
  assert.equal((await t.sbGet('pagos_pdf', 'servicio=eq.epe')).length, 999);
  assert.deepEqual(t.avisos, []);
});

test('red de seguridad: una lectura que devuelve 1000 filas avisa en pantalla y en el registro, sin alterar los datos', async () => {
  const t = montarSbGet({ valor: filas(1000) });
  const datos = await t.sbGet('pagos_pdf', 'servicio=eq.epe');
  assert.equal(datos.length, 1000);                                       // los datos se devuelven igual
  assert.equal(t.avisos.length, 1);
  assert.match(t.avisos[0][0], /«pagos_pdf» devolvió 1000 filas.*tope del servidor/);
  assert.equal(t.avisos[0][1], 'error');
  assert.match(t.registros[0], /pagos_pdf.*servicio=eq\.epe/);          // el pedido queda en el registro para diagnosticar
});

test('red de seguridad: avisa una sola vez por tabla (no llena la pantalla), pero sí otra tabla distinta', async () => {
  const t = montarSbGet({ valor: filas(1000) });
  await t.sbGet('pagos_pdf', 'a=1'); await t.sbGet('pagos_pdf', 'b=2');
  assert.equal(t.avisos.length, 1);
  await t.sbGet('movimientos_pagos', 'c=3');
  assert.equal(t.avisos.length, 2);
  assert.equal(t.registros.length, 3);                                   // el registro sí tiene los tres
});

test('red de seguridad: una respuesta que no es una lista (un objeto) no dispara el aviso', async () => {
  const t = montarSbGet({ valor: { code: '42703', message: 'x' } });
  await t.sbGet('pagos', 'x');
  assert.deepEqual(t.avisos, []);
});

// ---------- leerPagosSuministros ----------
function montarPs() {
  const pedidos = [];
  const env = { sbGetAll: async (tabla, params) => { pedidos.push([tabla, params]); const ids = /in\.\(([^)]*)\)/.exec(params)[1].split(','); return ids.map(id => ({ id: Number(id) * 10, pago_id: Number(id) })); } };
  const { leerPagosSuministros } = cargar('index.html', ['leerPagosSuministros'], env);
  return { leerPagosSuministros, pedidos };
}

test('leerPagosSuministros: 400 pagos se piden en 3 trozos paginados y se devuelven todas las filas', async () => {
  const t = montarPs();
  const ids = Array.from({ length: 400 }, (_, i) => i + 1);
  const filasPs = await t.leerPagosSuministros(ids);
  assert.equal(filasPs.length, 400);
  assert.deepEqual(t.pedidos.map(p => p[1].match(/in\.\(([^)]*)\)/)[1].split(',').length), [150, 150, 100]);
  assert.ok(t.pedidos.every(p => p[0] === 'pagos_suministros' && /select=id,pago_id,suministro_id,importe,importe_propietario/.test(p[1])));   // incluye id: la paginación avanza por id
});

test('leerPagosSuministros: repetidos y vacíos se descartan; sin pagos no pide nada; el select se puede ampliar', async () => {
  const t = montarPs();
  assert.deepEqual(await t.leerPagosSuministros([]), []);
  assert.deepEqual(await t.leerPagosSuministros(undefined), []);
  assert.equal(t.pedidos.length, 0);
  const r = await t.leerPagosSuministros([5, 5, null, 0, 7], 'id,pago_id,pagado_proveedor');
  assert.equal(r.length, 2);                                              // 5 y 7, sin repetir
  assert.match(t.pedidos[0][1], /select=id,pago_id,pagado_proveedor/);
});

// ---------- leerMovimientosPagosDelRango ----------
test('Listado de pagos: se traen TODOS los movimientos del rango (más de 1000) y quedan del más nuevo al más viejo', async () => {
  const pedidos = [];
  const todos = [];
  for (let i = 1; i <= 1629; i++) todos.push({ id: i, fecha: `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}` });
  const { leerMovimientosPagosDelRango } = cargar('index.html', ['leerMovimientosPagosDelRango'], { sbGetAll: async (tabla, params) => { pedidos.push([tabla, params]); return [...todos]; } });
  const r = await leerMovimientosPagosDelRango('2026-01-01', '2026-12-31');
  assert.equal(r.length, 1629);                                            // no se cortan los más viejos
  assert.match(pedidos[0][1], /fecha=gte\.2026-01-01&fecha=lte\.2026-12-31/);
  assert.doesNotMatch(pedidos[0][1], /order=/);                            // sbGetAll pagina por id: el orden se aplica acá
  for (let i = 1; i < r.length; i++) {
    const a = r[i - 1], b = r[i];
    assert.ok(a.fecha > b.fecha || (a.fecha === b.fecha && a.id > b.id), `orden entre ${a.id} y ${b.id}`);
  }
});

// ---------- que no vuelvan a aparecer las lecturas sin paginar en estas pantallas ----------
test('el código ya no usa lecturas sin paginar para los movimientos del rango ni los importes de servicios de un mes', () => {
  const html = fs.readFileSync(path.join(RAIZ, 'index.html'), 'utf8');
  assert.ok(!html.includes("sbGet('movimientos_pagos', `fecha=gte."), 'Listado de pagos sin paginar');
  // las lecturas de pagos_suministros por lista de pagos van todas por leerPagosSuministros / por trozos de 150
  const sueltas = [...html.matchAll(/sbGet\('pagos_suministros',\s*`pago_id=in\.\(\$\{(?!chunk)/g)].length;
  // quedan solo las que traen los importes de UN contrato (grilla, proyección de período, historial): nunca llegan a 1000
  assert.equal(sueltas, 3, 'solo deben quedar las lecturas de un único contrato');
});
