-- ============================================================
-- 23 — Textos de la web pública editables desde el sistema (requisitos para alquilar)
-- ============================================================
-- Todo lo que se guarda en "web_textos" es PÚBLICO: lo lee cualquier visitante. Solo un administrador escribe.
-- No modifica datos existentes. Se puede correr más de una vez.

begin;

create table if not exists public.web_textos (
  clave text primary key,
  texto text not null default '',
  actualizado timestamptz not null default now()
);

alter table public.web_textos enable row level security;

revoke all on public.web_textos from public, anon, authenticated;
grant select on public.web_textos to anon;
grant select, insert, update, delete on public.web_textos to authenticated;

drop policy if exists web_textos_lectura on public.web_textos;
create policy web_textos_lectura on public.web_textos
  for select to anon, authenticated using (true);

drop policy if exists web_textos_admin on public.web_textos;
create policy web_textos_admin on public.web_textos
  for all to authenticated using (public.es_admin_activo()) with check (public.es_admin_activo());

commit;

-- Para volver atrás:  drop table public.web_textos;
