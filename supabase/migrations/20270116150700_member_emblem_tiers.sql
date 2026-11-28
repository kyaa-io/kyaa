begin;

-- 프로필 사진의 등급 휘장(제보 195095). 응답에 등급이 없는 화면(친구·메시지·알림·응원·댓글·모임)이
-- 화면에 이미 보이는 대상의 id 로 등급 이름만 묻는다. 닉네임·점수·회원 id 는 돌려주지 않는다.
--  * 페이지가 있는 대상: 그 페이지의 발급된 패스포트 등급(글 작성자 등급과 같은 기준).
--  * 페이지가 없는 대상: 대표 등급 = MY에서 고른 최애의 패스포트, 없으면 가장 높은 등급(헤더와 같은 기준).
--  * 익명 글·댓글, 삭제된 글, 공식 계정 댓글, 이용이 중지된 회원은 결과에 없다.
create function public.fan_representative_tier(p_user uuid)
returns text language sql stable security definer set search_path = '' as $$
  select issued.tier
  from (
    select p.app_user_id, p.celebrity_id, public.get_fan_effective_tier(p.app_user_id, p.celebrity_id) tier
    from public.fan_passports p
    where p.app_user_id = p_user and p.business_status = 'issued'
  ) issued
  left join public.fan_profile_public_fields f
    on f.app_user_id = issued.app_user_id and f.favorite_celebrity_id = issued.celebrity_id
  where issued.tier is not null
  order by (f.app_user_id is not null) desc, public.fan_level_rank(issued.tier) desc
  limit 1;
$$;

create function public.read_public_member_tiers(p_refs jsonb)
returns table(kind text, id uuid, slug text, tier text)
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
    from refs r join public.fan_posts p on p.id = r.id
    where r.kind = 'post'
    union all
    select r.kind, r.id, r.slug, c.app_user_id, p.celebrity_id, true
    from refs r join public.fan_post_comments c on c.id = r.id join public.fan_posts p on p.id = c.post_id
    where r.kind = 'comment'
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
    join public.group_posts p on p.id = c.post_id and p.anonymous is not true
    join public.group_pages g on g.id = p.page_id and g.anonymous is not true
    where r.kind = 'group_comment'
  ), resolved as (
    select t.kind, t.id, t.slug,
      case when t.paged then (
        select public.get_fan_effective_tier(p.app_user_id, p.celebrity_id)
        from public.fan_passports p
        where p.app_user_id = t.app_user_id and p.celebrity_id = t.celebrity_id and p.business_status = 'issued'
      ) else public.fan_representative_tier(t.app_user_id) end tier
    from targets t
    join public.app_users u on u.id = t.app_user_id and u.status = 'active'
  )
  select r.kind, r.id, r.slug, r.tier from resolved r where r.tier is not null;
$$;

revoke all on function public.fan_representative_tier(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.read_public_member_tiers(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.read_public_member_tiers(jsonb) to service_role;

-- 관리형 PostgreSQL 은 일반 테이블 소유자로 마이그레이션을 적용한다. RLS 가 걸린 원본 표를 이 definer 가 읽을 수 있게 한다.
do $access$
declare
  source_table regclass;
begin
  if current_user in ('anon', 'authenticated', 'service_role') then
    raise exception 'Untrusted member tier owner: %', current_user;
  end if;
  foreach source_table in array array[
    'public.app_users'::regclass, 'public.celebrities'::regclass, 'public.fan_passports'::regclass,
    'public.fan_profile_public_fields'::regclass, 'public.fan_posts'::regclass, 'public.fan_post_comments'::regclass,
    'public.fan_lounge_messages'::regclass, 'public.celebrity_notices'::regclass,
    'public.celebrity_notice_comments'::regclass, 'public.home_notice_comments'::regclass,
    'public.group_pages'::regclass, 'public.group_posts'::regclass, 'public.group_comments'::regclass
  ] loop
    if not has_table_privilege(current_user, source_table, 'select') then
      execute format('grant select on table %s to %I', source_table, current_user);
    end if;
    if not exists (select 1 from pg_roles where rolname = current_user and (rolsuper or rolbypassrls))
      and exists (select 1 from pg_class where oid = source_table and relrowsecurity
        and (relforcerowsecurity or pg_get_userbyid(relowner) <> current_user))
      and not exists (select 1 from pg_policy where polrelid = source_table and polname = 'member_tier_reader') then
      execute format('create policy member_tier_reader on %s for select to %I using (true)', source_table, current_user);
    end if;
  end loop;
end $access$;

notify pgrst, 'reload schema';
commit;
