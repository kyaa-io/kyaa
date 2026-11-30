-- DOC-1pam0-STAMP-TIER-ON: the home 찐팬 list ranks fans by cumulative stamps (the product document), not by mileage.
-- Three more kinds in the daily build (all / today / seven days), their reader and the profile locator. The mileage and
-- heart kinds, their readers and callers are unchanged. A stamp is one filled passport slot on a counted creator; it
-- belongs to the day it was issued, and a withdrawn stamp stops counting at the next build.
-- The first build after this file fills the new kinds (a read rebuilds a day older than ten minutes).
begin;
set local lock_timeout = '5s';

alter table public.home_ranking_daily drop constraint home_ranking_daily_kind_check,
  add constraint home_ranking_daily_kind_check check (kind in ('fan_hearts','fan_points','creator_jjinfan','creator_hearts','fan_point_all','fan_point_day','fan_point_week','creator_like_all','creator_like_day','creator_like_week','fan_stamp_all','fan_stamp_day','fan_stamp_week'));
alter table public.home_ranking_kind_builds drop constraint home_ranking_kind_builds_kind_check,
  add constraint home_ranking_kind_builds_kind_check check (kind in ('fan_hearts','fan_points','creator_jjinfan','creator_hearts','fan_point_all','fan_point_day','fan_point_week','creator_like_all','creator_like_day','creator_like_week','fan_stamp_all','fan_stamp_day','fan_stamp_week'));

-- Runs inside build_home_metric_rankings, with its rights and its temporary tables (home_counted_creators, home_fan_facts, home_chosen).
create function public.build_home_stamp_rankings(p_day date, p_now timestamptz) returns jsonb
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
    with fans as (
      select t.app_user_id, sum(t.total)::bigint as total, sum(t.day_stamps)::bigint as day_stamps, sum(t.week_stamps)::bigint as week_stamps,
             max(t.last_at) as last_at,
             max(public.fan_level_rank(public.get_fan_effective_tier(t.app_user_id, t.celebrity_id))) as tier_rank
        from pg_temp.home_stamp_pages t group by t.app_user_id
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
revoke all on function public.build_home_stamp_rankings(date, timestamptz) from public, anon, authenticated, service_role;

create function public.read_home_fan_ranking_stamps(p_viewer uuid, p_period text, p_limit integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare k text; h record; lim integer := least(greatest(coalesce(p_limit, 20), 1), 50); items jsonb; me jsonb;
begin
  if p_period is null or p_period not in ('all', 'day', 'week') then raise exception 'RANKING_PERIOD_INVALID' using errcode = '22023'; end if;
  k := 'fan_stamp_' || p_period;
  select * into h from public.home_ranking_days(k);
  with visible as (
    select t.subject_id, t.score, t.hearts, t.jjinfan_count, t.rank as stored_rank, t.tier, t.favorite_celebrity_id,
           a.rank as ref_rank, pg_catalog.row_number() over (order by t.rank) as rn
      from public.home_ranking_daily t
      join public.app_users au on au.id = t.subject_id and au.status = 'active'
        and not exists (select 1 from public.admin_allowlist aa where aa.active and pg_catalog.lower(aa.email) = pg_catalog.lower(au.verified_email))
        and coalesce(pg_catalog.lower(au.verified_email), '') not like 'test-%@privy.io'
      join public.home_ranking_daily a on a.kind = 'fan_stamp_all' and a.day = t.day and a.subject_id = t.subject_id
     where t.kind = k and t.day = h.day
       and not exists (select 1 from public.app_user_moderation_restrictions mr where mr.app_user_id = t.subject_id and mr.revoked_at is null)
       and (p_viewer is null or not exists (select 1 from public.user_blocks b
             where (b.app_user_id = p_viewer and b.blocked_app_user_id = t.subject_id) or (b.app_user_id = t.subject_id and b.blocked_app_user_id = p_viewer)))
  ), moved as (
    select v.*, (select y.rank - v.stored_rank from public.home_ranking_daily y where y.kind = k and y.day = h.previous and y.subject_id = v.subject_id) as delta
      from visible v
  )
  select coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'rank', v.rn, 'score', v.score, 'hearts', v.hearts,
      'tickets', public.home_ranking_ticket_balance(v.subject_id), 'tier', v.tier, 'stage', public.fan_highest_stage_key(v.subject_id, v.tier),
      'attendanceDays', (public.home_ranking_fan_activity(v.subject_id) ->> 'attendanceDays')::integer, 'posts', (public.home_ranking_fan_activity(v.subject_id) ->> 'posts')::integer,
      'isMe', p_viewer is not null and v.subject_id = p_viewer,
      'nickname', coalesce(nullif(pg_catalog.btrim(pr.nickname), ''), 'Fan'), 'characterId', coalesce(av.selected_character_id, 'star-pink'),
      'delta', v.delta, 'fans', v.jjinfan_count,
      'dayGain', (select g.score from public.home_ranking_daily g where g.kind = 'fan_stamp_day' and g.day = h.day and g.subject_id = v.subject_id),
      'weekGain', (select g.score from public.home_ranking_daily g where g.kind = 'fan_stamp_week' and g.day = h.day and g.subject_id = v.subject_id),
      'isNew', public.home_ranking_recent_entry(k, v.subject_id, h.day),
      'favorite', (select pg_catalog.jsonb_build_object('slug', c.slug,
                     'names', coalesce((select pg_catalog.jsonb_object_agg(l.locale::text, l.name) from public.celebrity_localizations l where l.celebrity_id = c.id and nullif(pg_catalog.btrim(l.name), '') is not null), '{}'::jsonb))
                     from public.celebrities c
                    where c.id = v.favorite_celebrity_id and public.platform_fan_heart_counted(c.id) and public.creator_listed(c.id))
    ) || case when p_viewer is not null then pg_catalog.jsonb_build_object(
        'profileRef', pg_catalog.jsonb_build_object('kind', 'home_ranking', 'day', h.day,
          'computedAt', h.computed_at, 'metric', 'stamps', 'rank', v.ref_rank)) else '{}'::jsonb end order by v.rn)
      from moved v
      left join public.user_profiles pr on pr.app_user_id = v.subject_id
      left join public.app_user_avatars av on av.app_user_id = v.subject_id
     where v.rn <= lim), '[]'::jsonb),
    (select pg_catalog.jsonb_build_object('rank', m.rn, 'score', m.score, 'hearts', m.hearts, 'inTop', m.rn <= lim, 'delta', m.delta)
       from moved m where p_viewer is not null and m.subject_id = p_viewer)
    into items, me;
  return pg_catalog.jsonb_build_object('state', h.state, 'day', h.day, 'today', h.today, 'previousDay', h.previous,
    'builtDay', (select max(b.day) from public.home_ranking_builds b), 'computedAt', h.computed_at, 'failedAt', h.failed_at,
    'comparable', coalesce(h.comparable, false), 'weekGainDays', 7, 'metric', 'stamps', 'period', p_period, 'rows', items, 'me', me);
end $$;

create function public.home_ranking_stamps_subject(p_viewer uuid, p_ref jsonb) returns uuid
language sql stable security definer set search_path = '' as $$
  select t.subject_id
    from public.home_ranking_days('fan_stamp_all') h
    join public.home_ranking_daily t on t.kind = 'fan_stamp_all' and t.day = h.day and t.computed_at = h.computed_at
    join public.app_users au on au.id = t.subject_id and au.status = 'active'
      and not exists (select 1 from public.admin_allowlist aa where aa.active and pg_catalog.lower(aa.email) = pg_catalog.lower(au.verified_email))
      and coalesce(pg_catalog.lower(au.verified_email), '') not like 'test-%@privy.io'
   where p_viewer is not null
     and h.day::text = p_ref->>'day' and pg_catalog.to_jsonb(h.computed_at) = p_ref->'computedAt'
     and t.rank::numeric = (p_ref->>'rank')::numeric
     and not exists (select 1 from public.app_user_moderation_restrictions mr where mr.app_user_id = t.subject_id and mr.revoked_at is null)
     and not exists (select 1 from public.user_blocks b
           where (b.app_user_id = p_viewer and b.blocked_app_user_id = t.subject_id) or (b.app_user_id = t.subject_id and b.blocked_app_user_id = p_viewer))
$$;

revoke all on function public.read_home_fan_ranking_stamps(uuid, text, integer), public.home_ranking_stamps_subject(uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.read_home_fan_ranking_stamps(uuid, text, integer) to service_role;

do $patch$
declare p record; d text; owner_name name; callee text;
begin
  for p in select * from (values
    ('public.build_home_metric_rankings(date,timestamptz)',
     $o$  return counts;
end$o$,
     $n$  return counts || public.build_home_stamp_rankings(p_day, p_now);
end$n$, 'public.build_home_stamp_rankings(date,timestamptz)'),
    ('public.home_ranking_profile_subject(uuid,jsonb)',
     $o$not in ('hearts','points') then return null; end if;$o$,
     $n$not in ('hearts','points','stamps') then return null; end if;
  if p_ref->>'metric' = 'stamps' then return public.home_ranking_stamps_subject(p_viewer, p_ref); end if;$n$,
     'public.home_ranking_stamps_subject(uuid,jsonb)')
  ) v(fn, old_text, new_text, new_callee) loop
    d := pg_get_functiondef(p.fn::regprocedure);
    if (length(d) - length(replace(d, p.old_text, ''))) / length(p.old_text) <> 1 then
      raise exception 'STAMP_RANKING_ANCHOR: % does not hold the expected text exactly once', p.fn;
    end if;
    execute replace(d, p.old_text, p.new_text);
    select pg_get_userbyid(proowner) into owner_name from pg_proc where oid = p.fn::regprocedure;
    if owner_name <> current_user then execute format('grant execute on function %s to %I', p.new_callee, owner_name); end if;
  end loop;
end
$patch$;

notify pgrst, 'reload schema';
commit;
