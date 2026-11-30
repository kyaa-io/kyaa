-- PERF-HOME-STAMP-RANK-1201: the home stamp ranking answered in about five seconds. Every query plan already used its
-- indexes; the time went into planning. PostgreSQL 17 plans a SQL function again each time another function runs it,
-- and the stage of one passport was reached through up to five such layers. fan_highest_stage_key also let its subquery
-- be flattened, so the whole chain ran three times for each passport of each row (production, ten rows: 174 passports,
-- 4.9 of 5.0 seconds). Both readers below now ask the one stage rule (passport_stamp_stage_rank) once per passport.
-- The rules, the rows, their order and their numbers do not change. Under policy 3 and older the heart answers stay.
-- Rollback: supabase/rollback/20270117970000_home_stamp_ranking_speed.sql.
begin;
set local lock_timeout = '5s';

-- Both functions are replaced whole, so stop if either is not the version this file was written against.
do $$
declare p record;
begin
  for p in select * from (values
    ('public.fan_highest_stage_key(uuid,text)', 'a694efee2fed59e2e43f805316a88502'),
    ('public.build_home_stamp_rankings(date,timestamptz)', 'cf3add5fb7fc9256450ae1b0cc114fdc')
  ) v(fn, body_md5) loop
    if (select pg_catalog.md5(prosrc) from pg_catalog.pg_proc where oid = p.fn::regprocedure) is distinct from p.body_md5 then
      raise exception 'HOME_STAMP_SPEED_ANCHOR: % is not the expected version', p.fn;
    end if;
  end loop;
end $$;

-- The highest stage of the row's tier among the fan's counted passports (20270117300500). Under policy 4 the public
-- stage of a passport is the schedule key of its stage rank: the stage and the tier both come from that one rank.
-- MATERIALIZED keeps the rank (or the heart stage key) to one call per passport.
create or replace function public.fan_highest_stage_key(p_user uuid, p_tier text)
returns text language sql stable security definer set search_path = '' as $$
  with passports as materialized (
    select case when a.policy_version >= 4 then public.passport_stamp_stage_rank(p.app_user_id, p.celebrity_id) end as stage_rank,
           case when a.policy_version < 4 then public.fan_public_stage_key(p.app_user_id, p.celebrity_id) end as heart_stage_key
    from public.fan_passports p
    join public.reward_policy_activation a on a.singleton
    where p.app_user_id = p_user and p.business_status = 'issued' and public.platform_fan_heart_counted(p.celebrity_id)
  ), s as (
    select coalesce(h.heart_stage_key, stage.stage_key) as stage_key
    from passports h
    left join public.reward_policy_tier_stages stage on stage.policy_version = 4 and stage.stage_rank = h.stage_rank
  )
  select s.stage_key
  from s
  where s.stage_key is not null and split_part(s.stage_key, '-', 1) = pg_catalog.lower(p_tier)
  order by array_position(array['bronze-1','silver-1','silver-2','gold-1','gold-2','gold-3',
    'platinum-1','platinum-2','platinum-3','platinum-4','diamond-1'], s.stage_key) desc
  limit 1
$$;

-- The daily build (20270117930100). Only the "fans" step changed: it reads each stamped passport's stage rank once instead
-- of going through get_fan_effective_tier and passport_stamp_tier to the same rank.
create or replace function public.build_home_stamp_rankings(p_day date, p_now timestamptz) returns jsonb
language plpgsql set search_path = '' as $$
declare day_start constant timestamptz := (p_day::timestamp at time zone 'Asia/Seoul');
  week_start constant timestamptz := ((p_day - 6)::timestamp at time zone 'Asia/Seoul');
  per text; n integer; counts jsonb := '{}'::jsonb;
begin
  drop table if exists pg_temp.home_stamp_pages;
  create temporary table home_stamp_pages on commit drop as
    select p.app_user_id, p.celebrity_id, count(*)::bigint as total,
           (count(*) filter (where s.issued_at >= day_start))::bigint as day_stamps,
           (count(*) filter (where s.issued_at >= week_start))::bigint as week_stamps,
           max(s.issued_at) as last_at
      from public.fan_passports p
      join pg_temp.home_counted_creators k on k.celebrity_id = p.celebrity_id
      join public.app_users u on u.id = p.app_user_id and u.status = 'active'
      join public.passport_page_slots slot on slot.passport_id = p.id
      join public.community_stamps s on s.id = slot.stamp_id and s.revoked_at is null and s.issued_at <= p_now
     where not exists (select 1 from public.app_user_moderation_restrictions mr where mr.app_user_id = p.app_user_id and mr.revoked_at is null)
     group by p.app_user_id, p.celebrity_id;

  -- Per fan: the sums, the highest tier among the stamped passports, and the favorite (the one named on MY, else most stamps).
  drop table if exists pg_temp.home_stamp_fans;
  create temporary table home_stamp_fans on commit drop as
    with ranked as materialized (
      select t.app_user_id, t.celebrity_id, t.total, t.day_stamps, t.week_stamps, t.last_at, a.policy_version,
             case when a.policy_version >= 4 then public.passport_stamp_stage_rank(t.app_user_id, t.celebrity_id) end as stage_rank
        from pg_temp.home_stamp_pages t
        join public.reward_policy_activation a on a.singleton
    ), fans as (
      select r.app_user_id, sum(r.total)::bigint as total, sum(r.day_stamps)::bigint as day_stamps, sum(r.week_stamps)::bigint as week_stamps,
             max(r.last_at) as last_at,
             max(public.fan_level_rank(case when r.policy_version >= 4 then stage.tier_name
                   else public.get_fan_effective_tier(r.app_user_id, r.celebrity_id) end)) as tier_rank
        from ranked r
        left join public.reward_policy_tier_stages stage on stage.policy_version = 4 and stage.stage_rank = r.stage_rank
       group by r.app_user_id
    ), most as (
      select distinct on (t.app_user_id) t.app_user_id, t.celebrity_id
        from pg_temp.home_stamp_pages t
       where public.creator_listed(t.celebrity_id)
         and exists (select 1 from public.group_pages g where g.celebrity_id = t.celebrity_id and g.kind = 'fan')
       order by t.app_user_id, t.total desc, t.last_at asc, t.celebrity_id asc
    )
    select f.*, case f.tier_rank when 1 then 'Bronze' when 2 then 'Silver' when 3 then 'Gold' when 4 then 'Platinum' when 5 then 'Diamond' end as tier,
           case when ch.app_user_id is not null then ch.celebrity_id else m.celebrity_id end as favorite
      from fans f
      left join most m on m.app_user_id = f.app_user_id
      left join pg_temp.home_chosen ch on ch.app_user_id = f.app_user_id;

  foreach per in array array['all', 'day', 'week'] loop
    insert into public.home_ranking_daily(kind, day, subject_id, rank, score, hearts, tier, favorite_celebrity_id, achieved_at, computed_at, jjinfan_count)
    select 'fan_stamp_' || per, p_day, x.app_user_id,
           pg_catalog.row_number() over (order by x.score desc, x.total desc, x.last_at asc, x.app_user_id asc),
           x.score, x.hearts, x.tier, x.favorite, x.last_at, p_now, x.jjinfan_count
      from (select s.app_user_id, s.total, s.last_at, s.tier, s.favorite,
                   case per when 'all' then s.total when 'day' then s.day_stamps else s.week_stamps end as score,
                   coalesce(f.hearts, 0) as hearts, coalesce(f.jjinfan_count, 0) as jjinfan_count
              from pg_temp.home_stamp_fans s left join pg_temp.home_fan_facts f on f.app_user_id = s.app_user_id) x;
    get diagnostics n = row_count;
    counts := counts || pg_catalog.jsonb_build_object('fan_stamp_' || per, n);
    insert into public.home_ranking_kind_builds(kind, day, computed_at, row_count) values ('fan_stamp_' || per, p_day, p_now, n)
      on conflict (kind, day) do update set computed_at = excluded.computed_at, row_count = excluded.row_count;
  end loop;
  return counts;
end $$;

commit;
