// Pruebas de 21_importes_a_centavos.sql: las columnas de plata pasan a numeric(14,2), lo guardado se redondea,
// los totales automáticos siguen funcionando y, si algo no entra, no se cambia nada.
//   Requiere PGlite: npm install --no-save @electric-sql/pglite   (si no está, se saltea)

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RAIZ } from './helpers.mjs';

const pglite = await import('@electric-sql/pglite').catch(() => null);
const skip = pglite ? false : 'PGlite no está instalado (npm install --no-save @electric-sql/pglite)';
const leerSql = f => fs.readFileSync(path.join(RAIZ, 'sql_historial_local', f), 'utf8');
const SCRIPT = leerSql('21_importes_a_centavos.sql');
const COLUMNAS = [...SCRIPT.matchAll(/'([a-z_]+\.[a-z_0-9]+)'/g)].map(m => m[1]);

const ESQUEMA = `
  create role anon; create role authenticated; create schema auth;
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create table public.usuarios (id serial primary key, user_id text, aprobado boolean, admin boolean, rol text);
  create function public.es_admin_activo() returns boolean language sql security definer stable as $$
    select exists (select 1 from public.usuarios where user_id = auth.uid()::text and aprobado = true and (admin = true or rol = 'admin')); $$;
  create table public.contratos (id integer primary key, hoja text);
  create table public.contrato_suministros (id integer primary key, contrato_id integer, tipo text);
  create table public.pagos (id integer primary key, hoja text, mes date, importe_alquiler numeric, total numeric, saldo numeric, pagado text, pagado_importe numeric,
    monto_epe numeric, monto_agua numeric, monto_tgiu numeric, monto_seguro numeric, monto_internet numeric, monto_expensas numeric);
  create table public.pagos_extras (id serial primary key, pago_id integer, concepto text, importe numeric, a_cargo_de text, tipo text, cobrado boolean default false);
  create table public.pagos_suministros (id serial primary key, pago_id integer, suministro_id integer, importe numeric, importe_propietario numeric);
`;

async function base() {
  const db = new pglite.PGlite();
  await db.exec(ESQUEMA);
  for (const f of ['14_control_saldos.sql', '15_totales_automaticos.sql', '16_blindaje_saldos.sql']) await db.exec(leerSql(f));
  // El resto de las tablas y columnas de plata que existen en producción: sin límite de decimales, como estaban
  for (const c of COLUMNAS) {
    const [t, col] = c.split('.');
    await db.exec(`create table if not exists public.${t} (id serial primary key); alter table public.${t} add column if not exists ${col} numeric;`);
  }
  return db;
}
const tipos = async db => (await db.query(`select table_name || '.' || column_name as c, numeric_precision as p, numeric_scale as s
  from information_schema.columns where table_schema='public' and data_type='numeric'`)).rows;

test('el script lista las columnas de plata y no incluye porcentajes ni tasas', () => {
  assert.ok(COLUMNAS.length > 30);
  assert.ok(COLUMNAS.includes('pagos.pagado_tgiu') && COLUMNAS.includes('caja_movimientos.monto'));
  assert.ok(!COLUMNAS.some(c => /pct_|porcentaje|interes_punitorio|comision_porcentaje/.test(c)));
});

test('21: las columnas de plata quedan en numeric(14,2) y lo guardado se redondea', { skip }, async t => {
  const db = await base();
  await db.exec(`insert into public.contratos values (1,'A');
    insert into public.pagos (id,hoja,mes,importe_alquiler,pagado,pagado_importe) values (1,'A','2026-12-01',100000,'0',0);`);
  await db.exec(`update public.pagos set pagado_tgiu = 28040.439999999995, monto_tgiu = 28040.44, pagado_epe = 10.005, comision_8 = 7999.9999999 where id = 1;`);
  await db.exec(`insert into public.caja_movimientos (monto) values (123.456), (-50.004);`);
  await db.exec(SCRIPT);

  await t.test('todas las columnas listadas son numeric(14,2); las demás no se tocan', async () => {
    const filas = await tipos(db);
    for (const c of COLUMNAS) {
      const f = filas.find(x => x.c === 'public.' + c || x.c === c);
      assert.ok(f, c);
      assert.deepEqual([Number(f.p), Number(f.s)], [14, 2], c);
    }
  });
  await t.test('el caso real: 28040.439999999995 queda en 28040.44', async () => {
    const r = (await db.query('select pagado_tgiu, pagado_epe, comision_8 from public.pagos where id=1')).rows[0];
    assert.equal(Number(r.pagado_tgiu), 28040.44);
    assert.equal(Number(r.pagado_epe), 10.01);
    assert.equal(Number(r.comision_8), 8000);
  });
  await t.test('otras tablas también se redondean', async () => {
    const r = (await db.query('select monto from public.caja_movimientos order by id')).rows.map(x => Number(x.monto));
    assert.deepEqual(r, [123.46, -50]);
  });
  await t.test('de ahí en más la base redondea sola lo que le manden', async () => {
    await db.exec(`update public.pagos set pagado_tgiu = 1.239999999999 where id = 1;`);
    assert.equal(Number((await db.query('select pagado_tgiu from public.pagos where id=1')).rows[0].pagado_tgiu), 1.24);
  });
  await t.test('los totales automáticos siguen funcionando', async () => {
    await db.exec(`insert into public.pagos_extras (pago_id,importe,a_cargo_de,tipo) values (1,30000,'inquilino','debito');`);
    const r = (await db.query('select total, saldo from public.pagos where id=1')).rows[0];
    assert.equal(Number(r.total), 158040.44);       // alquiler 100000 + TGIU 28040,44 + extra 30000
    assert.equal(Number(r.saldo), 158040.44);
  });
  await t.test('correrlo otra vez no cambia nada', async () => {
    await db.exec(SCRIPT);
    const filas = await tipos(db);
    for (const c of COLUMNAS) assert.deepEqual([Number(filas.find(x => x.c === c || x.c === 'public.' + c).s)], [2], c);
  });
});

test('21: si un valor no entra en numeric(14,2), avisa cuál y no cambia nada', { skip }, async () => {
  const db = await base();
  await db.exec(`insert into public.caja_movimientos (monto) values (1.239999999), (5000000000000);`);
  await assert.rejects(db.exec(SCRIPT), /caja_movimientos\.monto/);
  await db.exec('rollback').catch(() => {});
  const f = (await tipos(db)).find(x => x.c === 'caja_movimientos.monto');
  assert.equal(f.s, null);                                                     // sigue sin límite
  assert.equal(Number((await db.query('select monto from public.caja_movimientos order by id')).rows[0].monto), 1.239999999);
});
