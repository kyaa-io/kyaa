-- FLENO-SHOP-MIRROR-1218: the directory's NEW mark (published within the last month, 20261220220000) also covers brand pages.
-- Only the NEW flag widens; the 찐팬 challenge mark and the fan count stay fan pages only. New brand pages come first in the
-- brand list, like new fan pages in the fan list.
-- Rollback: supabase/rollback/20270120275100_group_directory_brand_new.sql
do $$
declare def text; changed text;
begin
  select pg_catalog.pg_get_functiondef('public.groups_dispatch_before_qualification(text,uuid,uuid,uuid,jsonb,uuid)'::regprocedure) into def;
  changed := replace(def, $old$coalesce(p_input->>'sort'='discovery' and gp.kind='fan' and c.status='published' and c.published_at<=now()$old$,
    $new$coalesce(p_input->>'sort'='discovery' and gp.kind in ('fan','brand') and c.status='published' and c.published_at<=now()$new$);
  if changed=def then raise exception 'directory NEW projection changed'; end if;
  execute changed;
end $$;
