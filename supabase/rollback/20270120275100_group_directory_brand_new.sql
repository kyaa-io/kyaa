-- Rollback of 20270120275100_group_directory_brand_new.sql: the directory's NEW mark is fan pages only again.
do $$
declare def text; changed text;
begin
  select pg_catalog.pg_get_functiondef('public.groups_dispatch_before_qualification(text,uuid,uuid,uuid,jsonb,uuid)'::regprocedure) into def;
  changed := replace(def, $old$coalesce(p_input->>'sort'='discovery' and gp.kind in ('fan','brand') and c.status='published' and c.published_at<=now()$old$,
    $new$coalesce(p_input->>'sort'='discovery' and gp.kind='fan' and c.status='published' and c.published_at<=now()$new$);
  if changed=def then raise exception 'directory NEW projection changed'; end if;
  execute changed;
end $$;
