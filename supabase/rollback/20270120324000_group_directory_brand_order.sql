-- Rollback of 20270120324000_group_directory_brand_order.sql: brand pages no longer read the sort order in the directory,
-- and the five brand rows get back the sort order they had before.
do $$
declare def text; changed text;
begin
  select pg_catalog.pg_get_functiondef('public.groups_dispatch_before_qualification(text,uuid,uuid,uuid,jsonb,uuid)'::regprocedure) into def;
  changed := replace(def, $old$
   case when p_input->>'sort'='discovery' then brand_order end asc nulls last,$old$, '');
  if changed=def then raise exception 'directory order changed'; end if;
  def := changed;
  changed := replace(def, $old$case when gp.kind='brand' then c.display_order end brand_order,$old$, '');
  if changed=def then raise exception 'directory projection changed'; end if;
  execute changed;
end $$;

update public.celebrities c set display_order=v.display_order
from (values ('fleno',170),('ensemble-patchwork',150),('knowingstudy',160),('runmusic',110),('gggi',100)) v(slug,display_order)
where c.slug=v.slug and c.primary_role='brand';
