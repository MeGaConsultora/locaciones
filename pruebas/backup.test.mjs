// Backup manual (ZIP): todas las tablas, completo o nada, sin contraseñas temporales.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cargar } from './helpers.mjs';

const F = ['tablasBackup', 'filasBackup', 'archivosBackup', 'armarBackup'];

function entorno({ datos = {}, fallos = {}, archivosRotos = [] } = {}) {
  const pedidos = [], descargas = [], zipeado = {}, hojas = [];
  const env = {
    SB_URL: 'https://x',
    sbFetch: async (url) => {
      pedidos.push(url);
      const u = new URL(url), tabla = u.pathname.split('/').pop();
      const fallo = fallos[tabla]?.(u);
      if (fallo) throw new Error(fallo);
      const desde = Number(u.searchParams.get('offset'));
      return { json: async () => (datos[tabla] || []).slice(desde, desde + 1000) };
    },
    fetchStorage: async (url) => {
      descargas.push(url);
      return { ok: !archivosRotos.some(a => url.endsWith(a)), status: 404, arrayBuffer: async () => new ArrayBuffer(3) };
    },
    cargarFflate: async () => ({
      strToU8: s => new TextEncoder().encode(s),
      zip: (archivos, cb) => { Object.assign(zipeado, archivos); cb(null, new Uint8Array(1)); }
    }),
    XLSX: { utils: { book_new: () => ({}), aoa_to_sheet: a => a, book_append_sheet: (l, h, n) => hojas.push(n) }, write: () => new ArrayBuffer(1) }
  };
  const texto = n => new TextDecoder().decode(zipeado[n]);
  return { ...cargar('index.html', F, env), pedidos, descargas, zipeado, hojas, texto };
}
const base = () => ({
  contratos: [{ id: 1, hoja: 'A-B', archivo_contrato_path: 'contratos-docs/1.pdf' }],
  pagos_extras: [{ id: 2, archivo_path: 'extras-docs/2 foto.jpg' }, { id: 3, archivo_path: null }],
  pagos_pdf: [{ id: 4, pdf_path: 'boletas/9/agua.pdf' }],
  usuarios: [{ id: 5, email: 'a@b.test', temp_password: 'NO-DEBE-SALIR' }]
});

test('backup: incluye caja, recibos, consorcios y las demás tablas; las hojas caben en Excel', () => {
  const t = entorno().tablasBackup();
  const nombres = t.map(x => x[0]);
  for (const n of ['contratos', 'contrato_personas', 'pagos', 'movimientos_pagos', 'recibos_propietario_emitidos',
    'caja_movimientos', 'gastos_inicio_cuotas', 'consorcios', 'consorcio_pagos', 'usuarios', 'auditoria']) assert.ok(nombres.includes(n), n);
  assert.ok(t.every(x => x[1].length <= 31 && !/[\\/?*[\]:]/.test(x[1])));
  assert.equal(new Set(t.map(x => x[1])).size, t.length);
});

test('backup: trae todas las filas de a 1000, ordenadas por id', async () => {
  const e = entorno({ datos: { pagos: Array.from({ length: 2300 }, (_, i) => ({ id: i })) } });
  assert.equal((await e.filasBackup('pagos')).length, 2300);
  assert.equal(e.pedidos.length, 3);
  assert.ok(e.pedidos.every(u => u.includes('order=id.asc')));
});

test('backup: una tabla sin columna id se pide sin orden', async () => {
  const e = entorno({ datos: { usuarios: [{ user_id: 'x' }] }, fallos: { usuarios: u => u.searchParams.get('order') && '{"code":"42703"}' } });
  assert.equal((await e.filasBackup('usuarios')).length, 1);
});

test('backup: el ZIP trae datos, Excel, instrucciones y documentos; sin contraseñas temporales ni boletas', async () => {
  const e = entorno({ datos: base() });
  const r = await e.armarBackup();
  assert.match(r.nombre, /^MeGa backup \d{4}-\d{2}-\d{2} \d{4}\.zip$/);
  for (const n of ['datos.json', 'MeGa.xlsx', 'LEEME.txt', 'archivos/contratos-archivos/contratos-docs/1.pdf',
    'archivos/contratos-archivos/extras-docs/2 foto.jpg']) assert.ok(e.zipeado[n], n);
  assert.ok(!Object.keys(e.zipeado).some(n => n.startsWith('archivos/servicios')));
  assert.ok(e.descargas.some(u => u.endsWith('extras-docs/2%20foto.jpg')));
  assert.ok(!e.texto('datos.json').includes('NO-DEBE-SALIR'));
  assert.equal(JSON.parse(e.texto('datos.json')).tablas.usuarios[0].email, 'a@b.test');
  assert.equal(r.archivos, 2);
});

test('backup: con boletas marcadas las incluye, y avisa las que no se pudieron bajar', async () => {
  const e = entorno({ datos: base(), archivosRotos: ['contratos-docs/1.pdf'] });
  const r = await e.armarBackup({ documentos: true, boletas: true });
  assert.ok(e.zipeado['archivos/servicios/boletas/9/agua.pdf']);
  assert.deepEqual(r.faltan, ['archivos/contratos-archivos/contratos-docs/1.pdf']);
  assert.match(e.texto('LEEME.txt'), /ATENCIÓN[\s\S]*contratos-docs\/1\.pdf/);
});

test('backup: si falla una tabla no se genera nada', async () => {
  const e = entorno({ datos: base(), fallos: { caja_movimientos: () => 'sin conexión' } });
  await assert.rejects(e.armarBackup(), /falló "Caja - movimientos"/);
  assert.equal(Object.keys(e.zipeado).length, 0);
});

test('backup: una tabla vieja que ya no existe no frena el backup', async () => {
  const e = entorno({ datos: base(), fallos: { contrato_honorarios: () => '{"code":"PGRST205"}' } });
  await e.armarBackup();
  assert.match(e.texto('LEEME.txt'), /ya no tiene: contrato_honorarios/);
  assert.ok(!e.hojas.includes('Honorarios (viejo)'));
});

test('backup: si la base no devuelve datos (sin permiso) no se genera un backup vacío', async () => {
  await assert.rejects(entorno().armarBackup(), /no devolvió los datos/);
});
