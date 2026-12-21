-- WAVE-BRAND-ORDER-1221: in the discovery directory, brand pages follow the operator's sort order (celebrities.display_order,
-- the admin "노출 순서", ascending like every other list that reads it) before the NEW mark and the page creation time.
-- Fan pages, the pinned positions and the all tab's "fan pages first" stay as they were. A brand page without a creator row
-- keeps the old rules after the ordered ones.
-- Data: kyaa wave (0) stays first; the other listed brands keep the order the directory showed until now
-- (FLENO, 앙상블 패치워크, 아는공부, RUN&MUSIC, gggi). Only these five rows change.
-- Rollback: supabase/rollback/20270120324000_group_directory_brand_order.sql
do $$
declare def text; changed text;
begin
  select pg_catalog.pg_get_functiondef('public.groups_dispatch_before_qualification(text,uuid,uuid,uuid,jsonb,uuid)'::regprocedure) into def;
  changed := replace(def, $old$gp.kind directory_kind,$old$,
    $new$gp.kind directory_kind,case when gp.kind='brand' then c.display_order end brand_order,$new$);
  if changed=def then raise exception 'directory projection changed'; end if;
  def := changed;
  changed := replace(def, $old$then case when directory_kind='fan' then 0 else 1 end end,$old$,
    $new$then case when directory_kind='fan' then 0 else 1 end end,
   case when p_input->>'sort'='discovery' then brand_order end asc nulls last,$new$);
  if changed=def then raise exception 'directory order changed'; end if;
  execute changed;
end $$;

update public.celebrities c set display_order=v.display_order
from (values ('fleno',100),('ensemble-patchwork',110),('knowingstudy',120),('runmusic',130),('gggi',140)) v(slug,display_order)
where c.slug=v.slug and c.primary_role='brand';
