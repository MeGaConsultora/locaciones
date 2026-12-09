-- ============================================================
-- 19 — Portal de inquilinos: honorarios pendientes (cuotas de gastos de inicio del propio contrato)
-- ============================================================
-- El portal muestra una tarjeta "Honorarios de inicio de contrato" cuando el inquilino tiene honorarios por pagar.
-- La tabla gastos_inicio_cuotas es solo del administrador (RLS), y además tiene la parte del PROPIETARIO, que el
-- inquilino no tiene que ver. Por eso no se le abre la tabla: se le da esta función, que devuelve únicamente
-- la parte del inquilino de las cuotas de SUS contratos (los mismos criterios que mis_roles(): persona del usuario
-- aprobado como inquilino en contrato_personas, o contratos.inquilino_id).
--
-- No modifica ningún dato: solo crea una función de consulta. Correr a mano en el SQL Editor de Supabase.
-- Si todavía no se corrió, el portal simplemente no muestra la tarjeta (no se rompe nada).
-- Para volver atrás:  drop function public.portal_inquilino_honorarios();

create or replace function public.portal_inquilino_honorarios()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_persona public.usuarios.persona_id%type;
begin
  select u.persona_id into v_persona
  from public.usuarios u
  where u.user_id = auth.uid()::text
    and u.aprobado = true
  limit 1;

  if v_persona is null then
    return '[]'::jsonb;
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'contrato_id', g.contrato_id,
             'cuota_id',    g.id,
             'mes',         g.mes,
             'monto',       g.monto_inquilino,
             'pagado',      coalesce(g.pagado_inquilino, 0),
             'saldo',       greatest(0, round(g.monto_inquilino - coalesce(g.pagado_inquilino, 0), 2))
           ) order by g.contrato_id, g.mes)
    from public.gastos_inicio_cuotas g
    where coalesce(g.monto_inquilino, 0) > 0
      and (
        exists (select 1 from public.contrato_personas cp
                 where cp.contrato_id = g.contrato_id and cp.persona_id = v_persona and cp.rol = 'inquilino')
        or exists (select 1 from public.contratos c
                    where c.id = g.contrato_id and c.inquilino_id = v_persona)
      )
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.portal_inquilino_honorarios() from public;
revoke all on function public.portal_inquilino_honorarios() from anon;
grant execute on function public.portal_inquilino_honorarios() to authenticated;

-- ------------------------------------------------------------
-- Verificación (como inquilino, desde el portal; o en el SQL Editor con un usuario real):
--   select public.portal_inquilino_honorarios();     -- [] si no tiene honorarios; si tiene, una fila por cuota
-- ------------------------------------------------------------
