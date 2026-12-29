-- ============================================================
-- 22 — Publicaciones de propiedades para la web pública
-- ============================================================
-- Tabla NUEVA, con solo lo que se muestra al público. La web no lee inmuebles, contratos ni personas.
--   * Un visitante sin sesión ve únicamente las publicaciones marcadas como visibles, y sin el enlace al inmueble.
--   * Solo un administrador puede crear, modificar o borrar.
--   * Las fotos van en un bucket público "publicaciones" (se ven con su dirección, sin sesión).
-- No modifica datos existentes. Se puede correr más de una vez.

begin;

create table if not exists public.publicaciones (
  id bigint generated always as identity primary key,
  inmueble_id bigint references public.inmuebles(id) on delete restrict,
  operacion text not null check (operacion in ('venta', 'alquiler')),
  titulo text not null,
  descripcion text,
  tipo text,
  localidad text,
  direccion text,
  precio numeric(14,2) check (precio is null or precio > 0),   -- vacío = "Consultar"
  moneda text not null default 'ARS' check (moneda in ('ARS', 'USD')),
  dormitorios integer check (dormitorios >= 0),
  banos integer check (banos >= 0),
  sup_cubierta numeric(10,2) check (sup_cubierta >= 0),
  sup_terreno numeric(10,2) check (sup_terreno >= 0),
  cochera boolean not null default false,
  video_url text,
  estado text not null default 'disponible' check (estado in ('disponible', 'reservada', 'vendida', 'alquilada')),
  destacada boolean not null default false,
  publicado boolean not null default false,
  fotos jsonb not null default '[]'::jsonb,                    -- rutas en el bucket; la primera es la portada
  creado timestamptz not null default now(),
  actualizado timestamptz not null default now(),
  unique (inmueble_id, operacion)
);

alter table public.publicaciones enable row level security;

revoke all on public.publicaciones from public, anon, authenticated;
-- El visitante solo puede leer estas columnas (no inmueble_id)
grant select (id, operacion, titulo, descripcion, tipo, localidad, direccion, precio, moneda, dormitorios, banos,
              sup_cubierta, sup_terreno, cochera, video_url, estado, destacada, publicado, fotos, actualizado)
  on public.publicaciones to anon;
grant select, insert, update, delete on public.publicaciones to authenticated;

drop policy if exists publicaciones_visibles on public.publicaciones;
create policy publicaciones_visibles on public.publicaciones
  for select to anon, authenticated using (publicado);

drop policy if exists publicaciones_admin on public.publicaciones;
create policy publicaciones_admin on public.publicaciones
  for all to authenticated using (public.es_admin_activo()) with check (public.es_admin_activo());

-- Fotos
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('publicaciones', 'publicaciones', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
                               allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "admin gestiona fotos de publicaciones" on storage.objects;
create policy "admin gestiona fotos de publicaciones" on storage.objects
  for all to authenticated
  using (bucket_id = 'publicaciones' and public.es_admin_activo())
  with check (bucket_id = 'publicaciones' and public.es_admin_activo());

-- Que quede registrado quién publica, cambia o borra
do $$
begin
  if to_regprocedure('public.auditar_cambio()') is not null then
    drop trigger if exists auditoria_publicaciones on public.publicaciones;
    create trigger auditoria_publicaciones after insert or update or delete on public.publicaciones
      for each row execute function public.auditar_cambio();
  end if;
end $$;

commit;

-- ------------------------------------------------------------
-- Para volver atrás:
--   drop table public.publicaciones;
--   drop policy "admin gestiona fotos de publicaciones" on storage.objects;
--   (el bucket "publicaciones" se borra desde Storage, después de vaciarlo)
-- ------------------------------------------------------------
