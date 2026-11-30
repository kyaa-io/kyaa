begin;
set local lock_timeout = '5s';

-- 팬·랭킹 탭의 목록(팬·찐팬·내 친구, 팬 점수 순위)은 20270117300500 에서 빠져 등급 이름만 돌려줬다. 같은 행에 단계 키를 더한다.
-- 단계는 fan_public_stage_key(화면 등급과 같을 때만 값이 있음)이고, 패스포트를 발급받은 행에만 묻는다.
-- read_group_fans 의 행은 배포된 웹이 모르는 키를 거절하므로, p_with_stage 를 보낸 호출에만 stage 가 붙는다(이전 호출 7개 인자는 그대로).
-- read_group_people 의 행은 모르는 키를 버리므로 항상 붙인다.
-- Rollback: supabase/rollback/20270117600200_fan_list_tier_stage.sql.
do $patch$
declare
  fans constant text := 'public.read_group_fans(uuid,uuid,text,text,jsonb,integer,public.content_locale)';
  staged constant text := 'public.read_group_fans(uuid,uuid,text,text,jsonb,integer,public.content_locale,boolean)';
  people constant text := 'public.read_group_people(uuid,uuid,text,text,uuid,integer,public.content_locale)';
  def text; anchor text; replacement text; owner_name name; reader text;
begin
  foreach reader in array array[fans, people] loop
    select pg_catalog.pg_get_userbyid(proowner) into owner_name from pg_catalog.pg_proc where oid = reader::regprocedure;
    if owner_name in ('anon', 'authenticated', 'service_role') or not pg_catalog.pg_has_role(current_user, owner_name, 'USAGE') then
      raise exception 'FAN_LIST_STAGE_OWNER_GAP: % cannot replace % owned by %', current_user, reader, owner_name;
    end if;
  end loop;

  select pg_catalog.pg_get_userbyid(proowner) into owner_name from pg_catalog.pg_proc where oid = fans::regprocedure;
  def := pg_catalog.pg_get_functiondef(fans::regprocedure);
  anchor := E')\n RETURNS jsonb';
  if (length(def) - length(replace(def, anchor, ''))) / length(anchor) <> 1 then raise exception 'FAN_LIST_STAGE_SHAPE: fan list arguments'; end if;
  def := replace(def, anchor, E', p_with_stage boolean DEFAULT false)\n RETURNS jsonb');
  anchor := 'jsonb_agg(jsonb_build_object(';
  if (length(def) - length(replace(def, anchor, ''))) / length(anchor) <> 1 then raise exception 'FAN_LIST_STAGE_SHAPE: fan list rows'; end if;
  replacement := $a$jsonb_agg(case when p_with_stage then jsonb_build_object('stage',case when g.kind='fan' and public.issued_fan_passport_tier(x.app_user_id,g.celebrity_id) is not null then public.fan_public_stage_key(x.app_user_id,g.celebrity_id) end) else '{}'::jsonb end||jsonb_build_object($a$;
  execute replace(def, anchor, replacement);
  execute format('alter function %s owner to %I', staged, owner_name);
  execute format('drop function %s', fans);
  execute format('revoke all on function %s from public, anon, authenticated, service_role', staged);
  execute format('grant execute on function %s to service_role', staged);

  def := pg_catalog.pg_get_functiondef(people::regprocedure);
  anchor := $a$,'hearts',case when g.kind='fan' and not g.anonymous then public.passport_hearts(app_user_id,g.celebrity_id) end$a$;
  if (length(def) - length(replace(def, anchor, ''))) / length(anchor) <> 1 then raise exception 'FAN_LIST_STAGE_SHAPE: people rows'; end if;
  replacement := $a$,'stage',case when g.kind='fan' and not g.anonymous and public.issued_fan_passport_tier(app_user_id,g.celebrity_id) is not null then public.fan_public_stage_key(app_user_id,g.celebrity_id) end$a$;
  execute replace(def, anchor, replacement || anchor);

  -- 두 읽기 함수의 소유자가 단계 함수를 부를 수 있게 공개 목록 권한 등록부에 더한다.
  def := pg_catalog.pg_get_functiondef('public.group_public_directory_owner_functions()'::regprocedure);
  anchor := 'ARRAY[';
  if position(anchor in def) = 0 then anchor := 'array['; end if;
  if position(anchor in def) = 0 then raise exception 'FAN_LIST_STAGE_SHAPE: owner functions'; end if;
  execute replace(def, anchor, anchor || '''public.fan_public_stage_key(uuid,uuid)'',');
end $patch$;

select public.group_public_directory_owner_access();
select public.group_public_directory_owner_check();
notify pgrst, 'reload schema';
commit;
