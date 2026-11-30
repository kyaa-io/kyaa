-- 이전 웹을 먼저 배포한다: 새 웹은 p_with_stage 를 보내므로 이 되돌리기 뒤에는 팬 목록을 읽지 못한다.
begin;
set local lock_timeout = '5s';
do $rollback$
declare
  fans constant text := 'public.read_group_fans(uuid,uuid,text,text,jsonb,integer,public.content_locale)';
  staged constant text := 'public.read_group_fans(uuid,uuid,text,text,jsonb,integer,public.content_locale,boolean)';
  people constant text := 'public.read_group_people(uuid,uuid,text,text,uuid,integer,public.content_locale)';
  def text; anchor text; owner_name name;
begin
  select pg_catalog.pg_get_userbyid(proowner) into owner_name from pg_catalog.pg_proc where oid = staged::regprocedure;
  def := pg_catalog.pg_get_functiondef(staged::regprocedure);
  anchor := $a$case when p_with_stage then jsonb_build_object('stage',case when g.kind='fan' and public.issued_fan_passport_tier(x.app_user_id,g.celebrity_id) is not null then public.fan_public_stage_key(x.app_user_id,g.celebrity_id) end) else '{}'::jsonb end||$a$;
  if position(anchor in def) = 0 then raise exception 'FAN_LIST_STAGE_SHAPE: rollback fan list rows'; end if;
  def := replace(def, anchor, '');
  anchor := ', p_with_stage boolean DEFAULT false)';
  if position(anchor in def) = 0 then raise exception 'FAN_LIST_STAGE_SHAPE: rollback fan list arguments'; end if;
  execute replace(def, anchor, ')');
  execute format('alter function %s owner to %I', fans, owner_name);
  execute format('drop function %s', staged);
  execute format('revoke all on function %s from public, anon, authenticated, service_role', fans);
  execute format('grant execute on function %s to service_role', fans);

  def := pg_catalog.pg_get_functiondef(people::regprocedure);
  anchor := $a$,'stage',case when g.kind='fan' and not g.anonymous and public.issued_fan_passport_tier(app_user_id,g.celebrity_id) is not null then public.fan_public_stage_key(app_user_id,g.celebrity_id) end$a$;
  if position(anchor in def) = 0 then raise exception 'FAN_LIST_STAGE_SHAPE: rollback people rows'; end if;
  execute replace(def, anchor, '');

  def := pg_catalog.pg_get_functiondef('public.group_public_directory_owner_functions()'::regprocedure);
  anchor := '''public.fan_public_stage_key(uuid,uuid)'',';
  if position(anchor in def) = 0 then raise exception 'FAN_LIST_STAGE_SHAPE: rollback owner functions'; end if;
  execute replace(def, anchor, '');
end $rollback$;
select public.group_public_directory_owner_check();
notify pgrst, 'reload schema';
commit;
