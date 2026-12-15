-- ============================================================
-- 20 — Contratos: permitir el rol "garante" en contrato_personas
-- ============================================================
-- El formulario del contrato (Buscar garante / Nueva persona) y la ficha ya manejan garantes, pero la base solo
-- aceptaba 'propietario' e 'inquilino' en contrato_personas.rol (restricción contrato_personas_rol_check): al guardar un
-- contrato con garantes el guardado fallaba justo en ese paso y el contrato quedaba a medias (sin meses ni suministros).
-- Hasta hoy no hay ningún garante guardado en toda la tabla (verificado 15/12/2026).
--
-- Este script solo reemplaza esa restricción por otra que además acepta 'garante'. No modifica ni borra datos
-- (las filas actuales son todas propietario / inquilino, así que la nueva restricción las valida sin problema).
-- Se puede correr más de una vez. Correr a mano en el SQL Editor de Supabase.
-- Para volver atrás (solo si todavía no se guardó ningún garante):
--   alter table public.contrato_personas drop constraint contrato_personas_rol_check;
--   alter table public.contrato_personas add constraint contrato_personas_rol_check check (rol in ('propietario', 'inquilino'));

alter table public.contrato_personas drop constraint if exists contrato_personas_rol_check;
alter table public.contrato_personas
  add constraint contrato_personas_rol_check check (rol in ('propietario', 'inquilino', 'garante'));

-- Verificación (debe devolver la definición con los tres roles):
--   select pg_get_constraintdef(oid) from pg_constraint where conname = 'contrato_personas_rol_check';
