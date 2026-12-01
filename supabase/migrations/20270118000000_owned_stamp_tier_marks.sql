-- FB-1201-PROD-WAVE3-FIX: the stamp record lists (MY 스탬프 기록, passport 기록) show every unrevoked stamp, but the tier
-- counts only the ones community_stamp_counts_for_tier keeps (20270116040005: social stamps are left out). This read tells
-- the owner's screen which records are left out and the tier's own total (read_passport_stamp_total, 20270117980000) for
-- each creator that has such a record, so the screen shows the same number as the tier. It is a function of its own:
-- the stamp collection answer, whose schema older tabs read strictly, keeps its keys. No rule or stored value changes.
-- Rollback: supabase/rollback/20270118000000_owned_stamp_tier_marks.sql.
begin;
set local lock_timeout = '5s';

create function public.read_owned_stamp_tier_marks(p_app_user_id uuid, p_celebrity_slug text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with excluded as materialized (
    select s.id, s.celebrity_id, c.slug
      from public.community_stamps s
      join public.celebrities c on c.id = s.celebrity_id
     where s.app_user_id = p_app_user_id and s.revoked_at is null
       and (p_celebrity_slug is null or c.slug = p_celebrity_slug)
       and not public.community_stamp_counts_for_tier(s.kind, s.source_key)
  )
  select pg_catalog.jsonb_build_object(
    'excludedIds', coalesce((select pg_catalog.jsonb_agg(e.id order by e.id) from excluded e), '[]'::jsonb),
    -- Without a passport no tier counts anything, so no total is given.
    'counted', coalesce((select pg_catalog.jsonb_object_agg(k.slug, public.read_passport_stamp_total(p_app_user_id, k.celebrity_id))
      from (select distinct e.celebrity_id, e.slug from excluded e) k
     where exists (select 1 from public.fan_passports p where p.app_user_id = p_app_user_id and p.celebrity_id = k.celebrity_id)), '{}'::jsonb))
$$;
revoke all on function public.read_owned_stamp_tier_marks(uuid, text) from public, anon, authenticated;
grant execute on function public.read_owned_stamp_tier_marks(uuid, text) to service_role;

-- Owners can differ on AWS: this function's owner must be able to run what it calls.
select public.b3_owner_execute('public.read_owned_stamp_tier_marks(uuid,text)', array[
  'public.community_stamp_counts_for_tier(public.community_stamp_kind,text)', 'public.read_passport_stamp_total(uuid,uuid)']);

notify pgrst, 'reload schema';
commit;
