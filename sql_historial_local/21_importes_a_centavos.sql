-- ============================================================
-- 21 — Importes: las columnas de plata pasan a numeric(14,2) (centavos) y lo ya guardado se redondea
-- ============================================================
-- Contexto: las columnas de importes eran "numeric" sin límite de decimales, así que la base guardaba tal cual lo que
-- mandaba la app, incluidos residuos de coma flotante (caso real 21/12/2026: pagos.pagado_tgiu = 28040.439999999995
-- en vez de 28040.44, que hacía figurar como "no abonado" a un inquilino que sí pagó). La app ya redondea a centavos
-- al guardar (redondearDinero, 21/12/2026); este script hace lo mismo en la base, para que valga aunque escriba otro
-- script, función o pantalla vieja.
--
-- Qué hace: cambia el tipo de las columnas de plata a numeric(14,2) (hasta 999.999.999.999,99) redondeando lo ya
-- guardado (round(valor, 2)). NO toca porcentajes, tasas ni columnas de otro tipo. No borra filas.
-- Seguridad: va todo en una transacción; si algo falla (una columna que alguna política o trigger usa, o un valor
-- fuera de rango) no se cambia nada y el mensaje dice cuál es. Antes de cambiar, comprueba que ningún valor se pase del rango.
-- Se puede correr más de una vez. Correr a mano en el SQL Editor de Supabase. Toma un bloqueo corto sobre cada tabla.
--
-- Después de correrlo:
--   1) la verificación del final tiene que dar 0 filas;
--   2) select * from public.control_saldos();   -- (script 14) sin diferencias nuevas.
-- Para volver atrás: no hace falta (numeric(14,2) acepta lo mismo que antes con 2 decimales). Si hiciera falta quitar el
-- límite:  alter table public.<tabla> alter column <columna> type numeric;   (los decimales ya redondeados no vuelven).

begin;

do $$
declare
  columnas text[] := array[
    'caja_movimientos.monto',
    'consorcio_gastos.importe_total',
    'consorcio_pagos.importe', 'consorcio_pagos.pagado',
    'contrato_suministros.monto_fijo',
    'contratos.gastos_inicio', 'contratos.gastos_pagado', 'contratos.importe_inicial',
    'gastos_inicio_cuotas.monto_inquilino', 'gastos_inicio_cuotas.monto_propietario',
    'gastos_inicio_cuotas.pagado_inquilino', 'gastos_inicio_cuotas.pagado_propietario',
    'movimientos_pagos.monto',
    'pagos.comision_8', 'pagos.descuento_propietario', 'pagos.importe_alquiler', 'pagos.impuestos_servicios',
    'pagos.monto_agua', 'pagos.monto_epe', 'pagos.monto_expensas', 'pagos.monto_gastos_inicio',
    'pagos.monto_internet', 'pagos.monto_otros', 'pagos.monto_seguro', 'pagos.monto_tgiu',
    'pagos.pagado_agua', 'pagos.pagado_alquiler', 'pagos.pagado_epe', 'pagos.pagado_expensas',
    'pagos.pagado_importe', 'pagos.pagado_internet', 'pagos.pagado_seguro', 'pagos.pagado_tgiu',
    'pagos.saldo', 'pagos.total',
    'pagos_extras.importe',
    'pagos_pdf.importe_2do_vencimiento', 'pagos_pdf.importe_extraido',
    'pagos_suministros.importe', 'pagos_suministros.importe_propietario'
  ];
  x text;
  tabla text;
  col text;
  fuera integer;
begin
  -- 1) Ningún valor puede pasarse del rango de numeric(14,2)
  foreach x in array columnas loop
    tabla := split_part(x, '.', 1);
    col := split_part(x, '.', 2);
    execute format('select count(*) from public.%I where abs(%I) >= 1e12', tabla, col) into fuera;
    if fuera > 0 then
      raise exception '% fila(s) de %.% tienen un valor de 1.000.000.000.000 o más: no entran en numeric(14,2). No se cambió nada.', fuera, tabla, col;
    end if;
  end loop;

  -- 2) Cambio de tipo, redondeando lo ya guardado
  foreach x in array columnas loop
    tabla := split_part(x, '.', 1);
    col := split_part(x, '.', 2);
    execute format('alter table public.%I alter column %I type numeric(14,2) using round(%I, 2)', tabla, col, col);
  end loop;
end $$;

commit;

-- ------------------------------------------------------------
-- Verificación (debe dar 0 filas: todas las columnas de plata quedaron en numeric(14,2)):
--   select table_name, column_name, numeric_precision, numeric_scale
--   from information_schema.columns
--   where table_schema = 'public' and data_type = 'numeric'
--     and column_name !~ '^(pct_|porcentaje|comision_porcentaje|interes_punitorio)'
--     and (numeric_scale is distinct from 2 or numeric_precision is distinct from 14);
-- ------------------------------------------------------------
