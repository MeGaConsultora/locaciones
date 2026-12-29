// Script 22: la tabla de publicaciones para la web. Lo importante es la privacidad: un visitante solo ve lo
// publicado y nunca puede escribir; solo el administrador gestiona.

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RAIZ } from './helpers.mjs';

const pglite = await import('@electric-sql/pglite').catch(() => null);
const skip = pglite ? false : 'PGlite no está instalado (npm install --no-save @electric-sql/pglite)';

test('publicaciones: el visitante solo ve lo publicado; solo el administrador escribe', { skip }, async () => {
  const db = new pglite.PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create function public.es_admin_activo() returns boolean language sql stable as $$ select current_setting('test.admin', true) = 'si' $$;
    create table public.inmuebles (id integer primary key);
    insert into public.inmuebles values (1), (2);
    create schema storage;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects (id serial primary key, bucket_id text, name text);
    alter table storage.objects enable row level security;
    grant usage on schema public, storage to anon, authenticated;
    grant all on storage.objects to anon, authenticated;
    grant usage on sequence storage.objects_id_seq to anon, authenticated;
  `);
  const script = fs.readFileSync(path.join(RAIZ, 'sql_historial_local', '22_publicaciones_web.sql'), 'utf8');
  await db.exec(script);
  await db.exec(script); // se puede correr dos veces

  const como = (rol, admin = '') => db.exec(`reset role; set role ${rol}; select set_config('test.admin', '${admin}', false);`);
  const filas = async q => (await db.query(q)).rows;

  await como('authenticated', 'si');
  await db.exec(`insert into publicaciones (inmueble_id, operacion, titulo, publicado) values (1, 'venta', 'Visible', true), (2, 'venta', 'Borrador', false);
                 insert into storage.objects (bucket_id, name) values ('publicaciones', '1/a.jpg');`);
  assert.equal((await filas('select id from publicaciones')).length, 2);
  await assert.rejects(db.exec(`delete from inmuebles where id = 1`)); // no queda una publicación huérfana

  await como('anon');
  assert.deepEqual((await filas('select titulo from publicaciones')).map(f => f.titulo), ['Visible']);
  await assert.rejects(db.query('select inmueble_id from publicaciones'), /permission denied/);
  await assert.rejects(db.query(`insert into publicaciones (operacion, titulo) values ('venta', 'x')`), /permission denied/);
  await assert.rejects(db.query(`update publicaciones set publicado = true`), /permission denied/);
  await assert.rejects(db.query(`insert into storage.objects (bucket_id, name) values ('publicaciones', 'x')`), /row-level security/);

  await como('authenticated'); // un inquilino con sesión: ve lo publicado y no puede cambiar nada
  assert.equal((await filas('select titulo from publicaciones')).length, 1);
  assert.equal((await filas(`update publicaciones set titulo = 'otro' returning id`)).length, 0);
  assert.equal((await filas(`delete from publicaciones returning id`)).length, 0);
  await assert.rejects(db.query(`insert into publicaciones (operacion, titulo) values ('venta', 'x')`), /row-level security/);
  assert.equal((await filas('select id from storage.objects')).length, 0);
});

test('textos de la web: cualquiera los lee; solo el administrador los cambia', { skip }, async () => {
  const db = new pglite.PGlite();
  await db.exec(`
    create role anon; create role authenticated;
    create function public.es_admin_activo() returns boolean language sql stable as $$ select current_setting('test.admin', true) = 'si' $$;
    grant usage on schema public to anon, authenticated;
  `);
  const script = fs.readFileSync(path.join(RAIZ, 'sql_historial_local', '23_textos_web.sql'), 'utf8');
  await db.exec(script);
  await db.exec(script);
  const como = (rol, admin = '') => db.exec(`reset role; set role ${rol}; select set_config('test.admin', '${admin}', false);`);
  // La misma sentencia que hace la app al guardar (insertar o reemplazar)
  const guardar = texto => db.query(`insert into web_textos (clave, texto) values ('requisitos_alquiler', $1) on conflict (clave) do update set texto = excluded.texto`, [texto]);

  await como('authenticated', 'si');
  await guardar('uno'); await guardar('dos');
  await como('anon');
  assert.equal((await db.query('select texto from web_textos')).rows[0].texto, 'dos');
  await assert.rejects(guardar('x'), /permission denied/);
  await como('authenticated');
  await assert.rejects(guardar('x'), /row-level security/);
});
