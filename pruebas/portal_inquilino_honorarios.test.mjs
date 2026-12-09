// Portal de inquilinos — tarjeta "Honorarios de inicio de contrato" (solo si hay honorarios pendientes) y la función de
// la base que le da al inquilino SOLO su parte de las cuotas de SUS contratos (sql_historial_local/19_...sql).
//  - La tarjeta se prueba con el portal (repo hermano "inquilinos"; se saltea si no está).
//  - La función SQL se prueba con PGlite (npm install --no-save @electric-sql/pglite; se saltea si no está).

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cargar, RAIZ } from './helpers.mjs';

const aqui = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const carpeta = ['inquilinos', 'inquilinos-repo'].find(c => fs.existsSync(path.join(aqui, '..', c, 'index.html')));
const skipPortal = carpeta ? false : 'el repo del portal de inquilinos no está al lado (solo corre en la PC de trabajo)';
const fn = nombres => cargar(`../${carpeta}/index.html`, nombres, {});

// ---------- la tarjeta ----------
const cuotas = [
  { contrato_id: 1, mes: '2026-12-01', monto: 80000, pagado: 0, saldo: 80000 },
  { contrato_id: 1, mes: '2026-11-01', monto: 80000, pagado: 0, saldo: 80000 },
];
const limpio = h => h.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('con honorarios pendientes: tarjeta con el total adeudado y una fila por cuota (en orden de mes)', { skip: skipPortal }, () => {
  const { htmlTarjetaHonorarios } = fn(['formatDate', 'formatMoney', 'htmlTarjetaHonorarios']);
  const t = limpio(htmlTarjetaHonorarios(cuotas));
  assert.match(t, /Honorarios de inicio de contrato/);
  assert.match(t, /Total adeudado \$\s160\.000,00/);
  assert.ok(t.indexOf('nov 2026') < t.indexOf('dic 2026'), 'las cuotas salen por mes ascendente');
  assert.equal((t.match(/Debés/g) || []).length, 2);
  assert.match(t, /no están incluidos en el "Saldo pendiente"/);
});

test('sin honorarios pendientes no aparece ninguna tarjeta', { skip: skipPortal }, () => {
  const { htmlTarjetaHonorarios } = fn(['formatDate', 'formatMoney', 'htmlTarjetaHonorarios']);
  assert.equal(htmlTarjetaHonorarios([]), '');
  assert.equal(htmlTarjetaHonorarios(undefined), '');
  assert.equal(htmlTarjetaHonorarios([{ mes: '2026-11-01', monto: 80000, pagado: 80000, saldo: 0 }]), '');       // todo pagado
  assert.equal(htmlTarjetaHonorarios([{ mes: '2026-11-01', monto: 0, pagado: 0, saldo: 0 }]), '');               // cuota sin importe
});

test('cuota pagada a medias y cuota ya pagada: se muestra lo pagado y el check, y el total es solo lo que se debe', { skip: skipPortal }, () => {
  const { htmlTarjetaHonorarios } = fn(['formatDate', 'formatMoney', 'htmlTarjetaHonorarios']);
  const h = htmlTarjetaHonorarios([
    { mes: '2026-10-01', monto: 80000, pagado: 80000, saldo: 0 },
    { mes: '2026-11-01', monto: 80000, pagado: 64000, saldo: 16000 },
    { mes: '2026-12-01', monto: 80000, pagado: 0, saldo: 80000 },
  ]);
  const t = limpio(h);
  assert.match(t, /Total adeudado \$\s96\.000,00/);                     // 16.000 + 80.000
  assert.match(t, /oct 2026 Cuota \$\s80\.000,00 · Pagaste \$\s80\.000,00 ✓ Pagada/);
  assert.match(t, /nov 2026 Cuota \$\s80\.000,00 · Pagaste \$\s64\.000,00 Debés \$\s16\.000,00/);
  assert.match(t, /dic 2026 Cuota \$\s80\.000,00 Debés \$\s80\.000,00/);
});

// ---------- la función de la base ----------
const pglite = await import('@electric-sql/pglite').catch(() => null);
const skipSql = pglite ? false : 'PGlite no está instalado (npm install --no-save @electric-sql/pglite)';
const SQL = fs.readFileSync(path.join(RAIZ, 'sql_historial_local', '19_portal_inquilino_honorarios.sql'), 'utf8');
const u = n => `00000000-0000-0000-0000-0000000000${String(n).padStart(2, '0')}`;

test('portal_inquilino_honorarios: cada inquilino ve solo su parte de las cuotas de sus contratos', { skip: skipSql }, async t => {
  const db = new pglite.PGlite();
  await db.exec(`
    create role anon; create role authenticated; create schema auth;
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create table public.usuarios (id serial primary key, email text, user_id text, aprobado boolean, admin boolean, rol text, persona_id integer);
    create table public.contratos (id integer primary key, hoja text, inquilino_id integer);
    create table public.contrato_personas (id integer primary key, contrato_id integer, persona_id integer, rol text);
    create table public.gastos_inicio_cuotas (id integer primary key, contrato_id integer, mes date, monto_inquilino numeric, monto_propietario numeric, pagado_inquilino numeric, pagado_propietario numeric);
    grant usage on schema public, auth to anon, authenticated;
  `);
  await db.exec(SQL);
  await db.exec(`
    insert into public.usuarios (email,user_id,aprobado,admin,rol,persona_id) values
      ('inq-a','${u(1)}',true,false,'inquilino',10),   -- inquilino del contrato 1 (por contrato_personas)
      ('inq-b','${u(2)}',true,false,'inquilino',20),   -- inquilino del contrato 2
      ('inq-c','${u(3)}',true,false,'inquilino',30),   -- inquilino del contrato 3 (por contratos.inquilino_id)
      ('prop','${u(4)}',true,false,'propietario',40),  -- solo propietario del contrato 1
      ('sin-aprobar','${u(5)}',false,false,'inquilino',10),
      ('sin-persona','${u(6)}',true,false,'inquilino',null);
    insert into public.contratos (id,hoja,inquilino_id) values (1,'Uno',null),(2,'Dos',null),(3,'Tres',30);
    insert into public.contrato_personas (id,contrato_id,persona_id,rol) values (1,1,10,'inquilino'),(2,1,40,'propietario'),(3,2,20,'inquilino');
    insert into public.gastos_inicio_cuotas (id,contrato_id,mes,monto_inquilino,monto_propietario,pagado_inquilino,pagado_propietario) values
      (1,1,'2026-11-01',80000,50000,64000,0),
      (2,1,'2026-12-01',80000,50000,null,0),
      (3,2,'2026-11-01',100000,0,100000,0),
      (4,3,'2026-12-01',30000,0,0,0),
      (5,1,'2027-01-01',0,50000,0,0);                  -- cuota sin importe para el inquilino: no se informa
  `);
  const llamar = async uid => { await db.exec(`select set_config('test.uid','${uid}',false)`); return (await db.query('select public.portal_inquilino_honorarios() as d')).rows[0].d; };

  await t.test('ve las cuotas de su contrato, con lo pagado y el saldo calculado', async () => {
    const d = await llamar(u(1));
    assert.deepEqual(d.map(c => [c.contrato_id, c.mes, Number(c.monto), Number(c.pagado), Number(c.saldo)]),
      [[1, '2026-11-01', 80000, 64000, 16000], [1, '2026-12-01', 80000, 0, 80000]]);
  });
  await t.test('nunca incluye la parte del propietario ni datos de otros contratos', async () => {
    const d = await llamar(u(1));
    for (const c of d) assert.deepEqual(Object.keys(c).sort(), ['contrato_id', 'cuota_id', 'mes', 'monto', 'pagado', 'saldo']);
    assert.ok(!JSON.stringify(d).includes('50000'));
    assert.deepEqual((await llamar(u(2))).map(c => c.contrato_id), [2]);
  });
  await t.test('también funciona cuando el inquilino figura solo en contratos.inquilino_id', async () => {
    assert.deepEqual((await llamar(u(3))).map(c => [c.contrato_id, Number(c.saldo)]), [[3, 30000]]);
  });
  await t.test('un propietario, un usuario sin aprobar o sin persona no ve nada', async () => {
    for (const n of [4, 5, 6]) assert.deepEqual(await llamar(u(n)), [], `usuario ${n}`);
    assert.deepEqual(await llamar(''), []);
  });
  await t.test('solo los usuarios autenticados pueden llamarla', async () => {
    const p = async rol => (await db.query(`select has_function_privilege('${rol}', 'public.portal_inquilino_honorarios()', 'execute') as ok`)).rows[0].ok;
    assert.equal(await p('anon'), false);
    assert.equal(await p('authenticated'), true);
  });
});
