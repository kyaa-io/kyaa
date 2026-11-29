begin;
set local lock_timeout = '5s';

-- 등급 이름 옆 로마 숫자(DOC-1pam0-TIER-ROMAN-4). 게시판 작성자·모임 글·채팅 메시지·팬페이지 랭킹·홈 팬 랭킹은 지금까지 등급 이름만
-- 돌려줬다. 같은 조회가 단계 키(silver-1 …)도 돌려줘 화면이 '실버 Ⅰ'을 그린다. 단계는 MY 가 읽는 get_fan_passport_stage 와 같은 원본이고,
-- 그 단계의 등급이 화면에 나가는 등급과 다르면 단계를 비운다(틀린 숫자를 보이지 않는다). 닉네임·점수·하트 수는 더하지 않는다.
-- Rollback: supabase/rollback/20270117300500_public_tier_stage_keys.sql.

create function public.fan_public_stage_key(p_user uuid, p_celebrity uuid)
returns text language sql stable security definer set search_path = '' as $$
  select s.stage ->> 'stageKey'
  from (select public.get_fan_passport_stage(p_user, p_celebrity) as stage) s
  where s.stage ->> 'tier' = public.get_fan_effective_tier(p_user, p_celebrity)
$$;

-- 대표 등급의 단계. fan_representative_tier 와 같은 순서(MY 에서 고른 최애, 없으면 가장 높은 등급)로 패스포트 하나를 고른다.
create function public.fan_representative_stage_key(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select public.fan_public_stage_key(issued.app_user_id, issued.celebrity_id)
  from (
    select p.app_user_id, p.celebrity_id, public.get_fan_effective_tier(p.app_user_id, p.celebrity_id) tier
    from public.fan_passports p
    where p.app_user_id = p_user and p.business_status = 'issued'
  ) issued
  left join public.fan_profile_public_fields f
    on f.app_user_id = issued.app_user_id and f.favorite_celebrity_id = issued.celebrity_id
  where issued.tier is not null
  order by (f.app_user_id is not null) desc, public.fan_level_rank(issued.tier) desc
  limit 1
$$;

-- 홈 팬 랭킹의 단계. 랭킹의 등급은 하트가 센 페이지들 가운데 가장 높은 등급이므로, 그 등급을 가진 센 페이지 중 가장 높은 단계를 쓴다.
create function public.fan_highest_stage_key(p_user uuid, p_tier text)
returns text language sql stable security definer set search_path = '' as $$
  select s.stage_key
  from (
    select public.fan_public_stage_key(p.app_user_id, p.celebrity_id) stage_key
    from public.fan_passports p
    where p.app_user_id = p_user and p.business_status = 'issued' and public.platform_fan_heart_counted(p.celebrity_id)
  ) s
  where s.stage_key is not null and split_part(s.stage_key, '-', 1) = pg_catalog.lower(p_tier)
  order by array_position(array['bronze-1','silver-1','silver-2','gold-1','gold-2','gold-3',
    'platinum-1','platinum-2','platinum-3','platinum-4','diamond-1'], s.stage_key) desc
  limit 1
$$;

revoke all on function public.fan_public_stage_key(uuid, uuid), public.fan_representative_stage_key(uuid), public.fan_highest_stage_key(uuid, text)
  from public, anon, authenticated, service_role;

-- 정의자 권한으로 도는 함수가 쓰는 함수와 표. 관리형 PostgreSQL 은 일반 소유자로 적용하므로 필요한 실행·읽기 권한을 확인해 둔다.
do $access$
declare
  fn text;
  me pg_catalog.pg_roles;
  c pg_catalog.pg_class;
begin
  select * into me from pg_catalog.pg_roles where rolname = current_user;
  if current_user in ('anon', 'authenticated', 'service_role') then
    raise exception 'Untrusted tier stage owner: %', current_user;
  end if;
  foreach fn in array array['public.get_fan_passport_stage(uuid,uuid)', 'public.get_fan_effective_tier(uuid,uuid)',
    'public.platform_fan_heart_counted(uuid)', 'public.fan_level_rank(text)'] loop
    if not pg_catalog.has_function_privilege(current_user, fn, 'execute') then
      raise exception 'TIER_STAGE_OWNER_GAP: % cannot execute %', current_user, fn;
    end if;
  end loop;
  foreach fn in array array['public.fan_passports', 'public.fan_profile_public_fields'] loop
    select * into c from pg_catalog.pg_class where oid = fn::regclass;
    if not pg_catalog.has_table_privilege(current_user, fn, 'select') then
      execute format('grant select on table %s to %I', fn, current_user);
    end if;
    if not me.rolsuper and not me.rolbypassrls and c.relrowsecurity
      and (c.relforcerowsecurity or not pg_catalog.pg_has_role(current_user, c.relowner, 'USAGE'))
      and not exists (select 1 from pg_catalog.pg_policy p where p.polrelid = c.oid and p.polpermissive and p.polcmd in ('r', '*')
        and (me.oid = any (p.polroles) or 0 = any (p.polroles))) then
      execute format('create policy tier_stage_reader on %s for select to %I using (true)', fn, current_user);
    end if;
  end loop;
end $access$;

-- 글 작성자·댓글 작성자·팬페이지 랭킹 행: 등급 이름 옆에 단계 키를 더 돌려준다.
drop function public.read_public_author_passport_tiers(uuid[], uuid[], uuid[], text);
create function public.read_public_author_passport_tiers(
  p_post_ids uuid[], p_comment_ids uuid[], p_profile_ids uuid[], p_slug text
) returns table(kind text, id uuid, tier text, stage text)
language sql stable security definer set search_path = '' as $$
  with targets as materialized (
    select 'post' kind, p.id, p.app_user_id, p.celebrity_id
    from public.fan_posts p where p.id = any(p_post_ids)
    union all
    select 'comment', c.id, c.app_user_id, p.celebrity_id
    from public.fan_post_comments c join public.fan_posts p on p.id = c.post_id
    where c.id = any(p_comment_ids)
    union all
    select 'profile', ids.id, ids.id, c.id
    from unnest(p_profile_ids) ids(id)
    join public.celebrities c on c.slug = p_slug
  ), authors as (
    select distinct app_user_id, celebrity_id from targets
  ), tiers as materialized (
    select a.app_user_id, a.celebrity_id,
      public.get_fan_effective_tier(a.app_user_id, a.celebrity_id) tier,
      public.fan_public_stage_key(a.app_user_id, a.celebrity_id) stage
    from authors a
    join public.fan_passports p using (app_user_id, celebrity_id)
    where p.business_status = 'issued'
  )
  select t.kind, t.id, r.tier, r.stage
  from targets t join tiers r using (app_user_id, celebrity_id)
  where r.tier is not null;
$$;
revoke all on function public.read_public_author_passport_tiers(uuid[], uuid[], uuid[], text)
  from public, anon, authenticated;
grant execute on function public.read_public_author_passport_tiers(uuid[], uuid[], uuid[], text)
  to service_role;

-- 친구·메시지·알림·응원·댓글·모임·채팅의 사진 휘장과 이름 옆 등급.
drop function public.read_public_member_tiers(jsonb);
create function public.read_public_member_tiers(p_refs jsonb)
returns table(kind text, id uuid, slug text, tier text, stage text)
language sql stable security definer set search_path = '' as $$
  with refs as materialized (
    select distinct r.kind, r.id, r.slug
    from jsonb_to_recordset(p_refs) r(kind text, id uuid, slug text)
  ), targets as (
    -- creator 가 null 이고 paged 가 false 면 대표 등급, paged 가 true 면 그 페이지 등급(없으면 휘장 없음)
    select r.kind, r.id, r.slug, r.id app_user_id, c.id celebrity_id, r.slug is not null paged
    from refs r left join public.celebrities c on c.slug = r.slug
    where r.kind = 'profile'
    union all
    select r.kind, r.id, r.slug, p.app_user_id, p.celebrity_id, true
    from refs r join public.fan_posts p on p.id = r.id and p.deleted_at is null and p.hidden_at is null
    where r.kind = 'post'
    union all
    select r.kind, r.id, r.slug, m.app_user_id, m.celebrity_id, true
    from refs r join public.fan_lounge_messages m on m.id = r.id and m.removed_at is null
    where r.kind = 'cheer'
    union all
    select r.kind, r.id, r.slug, c.app_user_id, n.celebrity_id, true
    from refs r
    join public.celebrity_notice_comments c on c.id = r.id and c.removed_at is null and c.is_official is not true
    join public.celebrity_notices n on n.id = c.notice_id
    where r.kind = 'notice_comment'
    union all
    select r.kind, r.id, r.slug, c.app_user_id, null::uuid, false
    from refs r join public.home_notice_comments c on c.id = r.id and c.deleted_at is null
    where r.kind = 'home_notice_comment'
    union all
    select r.kind, r.id, r.slug, p.author_id, g.celebrity_id, g.celebrity_id is not null
    from refs r
    join public.group_posts p on p.id = r.id and p.removed_at is null and p.anonymous is not true
    join public.group_pages g on g.id = p.page_id and g.anonymous is not true
    where r.kind = 'group_post'
    union all
    select r.kind, r.id, r.slug, c.author_id, g.celebrity_id, g.celebrity_id is not null
    from refs r
    join public.group_comments c on c.id = r.id and c.removed_at is null and c.anonymous is not true
    join public.group_posts p on p.id = c.post_id and p.removed_at is null and p.anonymous is not true
    join public.group_pages g on g.id = p.page_id and g.anonymous is not true
    where r.kind = 'group_comment'
  ), resolved as (
    select t.kind, t.id, t.slug,
      case when t.paged then (
        select public.get_fan_effective_tier(p.app_user_id, p.celebrity_id)
        from public.fan_passports p
        where p.app_user_id = t.app_user_id and p.celebrity_id = t.celebrity_id and p.business_status = 'issued'
      ) else public.fan_representative_tier(t.app_user_id) end tier,
      case when t.paged then (
        select public.fan_public_stage_key(p.app_user_id, p.celebrity_id)
        from public.fan_passports p
        where p.app_user_id = t.app_user_id and p.celebrity_id = t.celebrity_id and p.business_status = 'issued'
      ) else public.fan_representative_stage_key(t.app_user_id) end stage
    from targets t
    join public.app_users u on u.id = t.app_user_id and u.status = 'active'
  )
  select r.kind, r.id, r.slug, r.tier, r.stage from resolved r where r.tier is not null;
$$;
revoke all on function public.read_public_member_tiers(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.read_public_member_tiers(jsonb) to service_role;

-- 홈 팬 랭킹 세 읽기 함수: 행의 tier 바로 뒤에 stage 를 더한다. 이미 더했으면 건너뛴다.
do $ranking$
declare
  reader text;
  definition text;
  anchor constant text := $a$'tier', v.tier,$a$;
  patched constant text := $b$'tier', v.tier, 'stage', public.fan_highest_stage_key(v.subject_id, v.tier),$b$;
  owner_name name;
begin
  foreach reader in array array[
    'public.read_home_fan_ranking_v2(uuid,text,integer)', 'public.read_home_fan_ranking_v3(uuid,text,integer)',
    'public.read_home_fan_ranking_period(uuid,text,integer)'
  ] loop
    definition := pg_catalog.pg_get_functiondef(reader::regprocedure);
    select pg_catalog.pg_get_userbyid(proowner) into owner_name from pg_catalog.pg_proc where oid = reader::regprocedure;
    if owner_name in ('anon', 'authenticated', 'service_role') or not pg_catalog.pg_has_role(current_user, owner_name, 'USAGE') then
      raise exception 'TIER_STAGE_RANKING_OWNER_GAP: % cannot replace % owned by %', current_user, reader, owner_name;
    end if;
    execute format('grant execute on function public.fan_highest_stage_key(uuid,text) to %I', owner_name);
    if position(patched in definition) > 0 then continue; end if;
    if (length(definition) - length(replace(definition, anchor, ''))) / length(anchor) <> 1 then
      raise exception 'TIER_STAGE_RANKING_SHAPE: % does not hold one tier projection', reader;
    end if;
    execute replace(definition, anchor, patched);
  end loop;
end $ranking$;

notify pgrst, 'reload schema';
commit;
