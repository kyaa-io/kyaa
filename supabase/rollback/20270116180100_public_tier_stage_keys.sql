-- Rollback of 20270116180100_public_tier_stage_keys.sql. The screens fall back to the tier name without a numeral.
begin;
set local lock_timeout = '5s';

-- Home fan ranking readers: take the stage key back out of the row.
do $ranking$
declare
  reader text;
  definition text;
  patched constant text := $b$'tier', v.tier, 'stage', public.fan_highest_stage_key(v.subject_id, v.tier),$b$;
  anchor constant text := $a$'tier', v.tier,$a$;
begin
  foreach reader in array array[
    'public.read_home_fan_ranking_v2(uuid,text,integer)', 'public.read_home_fan_ranking_v3(uuid,text,integer)',
    'public.read_home_fan_ranking_period(uuid,text,integer)'
  ] loop
    definition := pg_catalog.pg_get_functiondef(reader::regprocedure);
    if position(patched in definition) > 0 then execute replace(definition, patched, anchor); end if;
  end loop;
end $ranking$;

drop function public.read_public_member_tiers(jsonb);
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
      ) else public.fan_representative_tier(t.app_user_id) end tier
    from targets t
    join public.app_users u on u.id = t.app_user_id and u.status = 'active'
  )
  select r.kind, r.id, r.slug, r.tier from resolved r where r.tier is not null;
$$;
revoke all on function public.read_public_member_tiers(jsonb) from public, anon, authenticated, service_role;
grant execute on function public.read_public_member_tiers(jsonb) to service_role;

drop function public.read_public_author_passport_tiers(uuid[], uuid[], uuid[], text);
create function public.read_public_author_passport_tiers(
  p_post_ids uuid[], p_comment_ids uuid[], p_profile_ids uuid[], p_slug text
) returns table(kind text, id uuid, tier text)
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
      public.get_fan_effective_tier(a.app_user_id, a.celebrity_id) tier
    from authors a
    join public.fan_passports p using (app_user_id, celebrity_id)
    where p.business_status = 'issued'
  )
  select t.kind, t.id, r.tier
  from targets t join tiers r using (app_user_id, celebrity_id)
  where r.tier is not null;
$$;
revoke all on function public.read_public_author_passport_tiers(uuid[], uuid[], uuid[], text) from public, anon, authenticated;
grant execute on function public.read_public_author_passport_tiers(uuid[], uuid[], uuid[], text) to service_role;

drop function public.fan_highest_stage_key(uuid, text);
drop function public.fan_representative_stage_key(uuid);
drop function public.fan_public_stage_key(uuid, uuid);

notify pgrst, 'reload schema';
commit;
