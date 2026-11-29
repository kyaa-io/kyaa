-- CHEMI-S2 (decision 2026-11-27): a page's 덕질 ranking is the last seven days, five branches added up, plus settlement badges.
-- Branches (community stamps of that creator): attendance (daily_checkin, steady_checkin) / community (post, comment, first_comment, reaction, cheer, first_clip)
-- / proof (proof, subscription) / sharing (share) / participation (quiz, survey, live_reserve, live_attend, event_checkin, event_review, mission, wave_mission).
-- Invite stamps have no creator and support stamps are money, so neither counts. Attendance counts the KST days attended; reactions count at most 3 a day.
-- Inside one branch the fans of that page are ranked by count (equal counts share a rank); rank 1 earns 10 points ... rank 10 and below 1 point, no activity 0, attendance x2.
-- The best possible total is 60. Equal totals: the longer attendance streak first, then the earlier last activity.
-- Operators, test accounts, store testers, restricted and disabled members are removed before anyone is ranked (signup_raffle_referral_excluded).
-- The page ranking keeps reading ranking_snapshots (kind dukjil, period week), so profile references and every filter of read_page_ranking stay as they are.
-- The week snapshot of dukjil is now written per creator by refresh_fan_rank_snapshot (at most every ten minutes, on read); the global refresh no longer touches it.
-- Settlement: the first read after a week ends stores that week's top 3 and the first read after a month ends stores that month's best fan. A stored result never changes.
-- Rollback: supabase/rollback/20270116152000_fan_rank_seven_day_badges.sql.
begin;
set local lock_timeout = '5s';

create function public.fan_rank_branch(p_kind text)
returns text language sql immutable set search_path = '' as $$
  select case p_kind
    when 'daily_checkin' then 'attendance' when 'steady_checkin' then 'attendance'
    when 'post' then 'community' when 'comment' then 'community' when 'first_comment' then 'community'
    when 'reaction' then 'community' when 'cheer' then 'community' when 'first_clip' then 'community'
    when 'proof' then 'proof' when 'subscription' then 'proof'
    when 'share' then 'sharing'
    when 'quiz' then 'participation' when 'survey' then 'participation' when 'live_reserve' then 'participation'
    when 'live_attend' then 'participation' when 'event_checkin' then 'participation' when 'event_review' then 'participation'
    when 'mission' then 'participation' when 'wave_mission' then 'participation'
    else null end
$$;
revoke all on function public.fan_rank_branch(text) from public, anon, authenticated, service_role;

-- The seven KST days that end today: [start of day -6, start of tomorrow).
create function public.fan_rank_window(p_at timestamptz)
returns table (from_ts timestamptz, to_ts timestamptz)
language sql stable set search_path = '' as $$
  select (((p_at at time zone 'Asia/Seoul')::date - 6)::timestamp at time zone 'Asia/Seoul'),
         (((p_at at time zone 'Asia/Seoul')::date + 1)::timestamp at time zone 'Asia/Seoul')
$$;
revoke all on function public.fan_rank_window(timestamptz) from public, anon, authenticated, service_role;

-- Every eligible fan of one creator with stamps in [p_from, p_to): total points, attendance streak, last activity and the rank inside each branch.
create function public.fan_rank_scores(p_celebrity uuid, p_from timestamptz, p_to timestamptz)
returns table (subject_id uuid, score integer, streak integer, achieved_at timestamptz, ranks jsonb)
language sql stable security definer set search_path = '' as $$
  with stamps as (
    select s.app_user_id, s.issued_at, (s.issued_at at time zone 'Asia/Seoul')::date as day, s.kind::text as kind, public.fan_rank_branch(s.kind::text) as branch
      from public.community_stamps s
     where s.celebrity_id = p_celebrity and s.issued_at >= p_from and s.issued_at < p_to and s.revoked_at is null
       and not exists (select 1 from public.passport_stamp_voids v where v.stamp_id = s.id)
  ), daily as (
    select app_user_id, branch, kind, day, count(*)::integer as n, max(issued_at) as last_at
      from stamps where branch is not null group by app_user_id, branch, kind, day
  ), eligible as (
    select u.app_user_id from (select distinct app_user_id from daily) u where not public.signup_raffle_referral_excluded(u.app_user_id)
  ), counted as (
    select d.app_user_id, d.branch,
           (case when d.branch = 'attendance' then count(distinct d.day) else sum(case when d.kind = 'reaction' then least(d.n, 3) else d.n end) end)::integer as cnt,
           max(d.last_at) as last_at
      from daily d join eligible e on e.app_user_id = d.app_user_id group by d.app_user_id, d.branch
  ), ranked as (
    select c.app_user_id, c.branch, c.last_at, pg_catalog.rank() over (partition by c.branch order by c.cnt desc) as rk
      from counted c where c.cnt > 0
  ), totals as (
    select r.app_user_id,
           sum(greatest(1, 11 - r.rk) * case when r.branch = 'attendance' then 2 else 1 end)::integer as total,
           max(r.last_at) as last_at,
           pg_catalog.jsonb_object_agg(r.branch, r.rk) as ranks
      from ranked r group by r.app_user_id
  ), attended as (
    select distinct s.app_user_id, (s.issued_at at time zone 'Asia/Seoul')::date as day
      from public.community_stamps s
     where s.celebrity_id = p_celebrity and s.kind in ('daily_checkin', 'steady_checkin') and s.revoked_at is null
       and s.issued_at < p_to and s.issued_at >= p_to - interval '120 days'
       and not exists (select 1 from public.passport_stamp_voids v where v.stamp_id = s.id)
  ), islands as (
    select a.app_user_id, a.day, a.day - (pg_catalog.row_number() over (partition by a.app_user_id order by a.day))::integer as grp from attended a
  ), runs as (
    select i.app_user_id, count(*)::integer as n, max(i.day) as last_day from islands i group by i.app_user_id, i.grp
  ), streaks as (
    select distinct on (r.app_user_id) r.app_user_id, r.n, r.last_day from runs r order by r.app_user_id, r.last_day desc
  )
  select t.app_user_id, t.total,
         coalesce(case when st.last_day >= (p_to at time zone 'Asia/Seoul')::date - 2 then st.n end, 0),
         t.last_at, t.ranks
    from totals t left join streaks st on st.app_user_id = t.app_user_id
$$;
revoke all on function public.fan_rank_scores(uuid, timestamptz, timestamptz) from public, anon, authenticated, service_role;

create table public.fan_rank_badges (
  celebrity_id uuid not null references public.celebrities(id) on delete restrict,
  app_user_id uuid not null references public.app_users(id) on delete restrict,
  kind text not null check (kind in ('weekly_top3', 'monthly_best')),
  period_start date not null,
  rank smallint not null check (rank between 1 and 3),
  score integer not null check (score > 0),
  settled_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (celebrity_id, app_user_id, kind, period_start),
  constraint fan_rank_badges_monthly_first check (kind <> 'monthly_best' or rank = 1)
);
create table public.fan_rank_settlements (
  celebrity_id uuid not null references public.celebrities(id) on delete restrict,
  kind text not null check (kind in ('weekly_top3', 'monthly_best')),
  period_start date not null,
  settled_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (celebrity_id, kind, period_start)
);
alter table public.fan_rank_badges enable row level security;
alter table public.fan_rank_settlements enable row level security;
revoke all on public.fan_rank_badges, public.fan_rank_settlements from public, anon, authenticated, service_role;

-- Settles the week and the month that ended before p_now for one creator. Settled once: a later correction of a stamp does not move a badge.
create function public.settle_fan_rank_badges(p_celebrity uuid, p_now timestamptz default pg_catalog.clock_timestamp())
returns void language plpgsql security definer set search_path = '' as $$
declare v_week date; v_month date; done boolean;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('fan-rank-settle:' || p_celebrity::text, 0));
  v_week := pg_catalog.date_trunc('week', p_now at time zone 'Asia/Seoul')::date - 7;
  insert into public.fan_rank_settlements(celebrity_id, kind, period_start) values (p_celebrity, 'weekly_top3', v_week) on conflict do nothing;
  get diagnostics done = row_count;
  if done then
    insert into public.fan_rank_badges(celebrity_id, app_user_id, kind, period_start, rank, score)
    select p_celebrity, t.subject_id, 'weekly_top3', v_week, t.rn::smallint, t.score
      from (select s.subject_id, s.score, pg_catalog.row_number() over (order by s.score desc, s.streak desc, s.achieved_at asc, s.subject_id asc) as rn
              from public.fan_rank_scores(p_celebrity, v_week::timestamp at time zone 'Asia/Seoul', (v_week + 7)::timestamp at time zone 'Asia/Seoul') s) t
     where t.rn <= 3 and t.score > 0;
  end if;
  v_month := (pg_catalog.date_trunc('month', p_now at time zone 'Asia/Seoul') - interval '1 month')::date;
  insert into public.fan_rank_settlements(celebrity_id, kind, period_start) values (p_celebrity, 'monthly_best', v_month) on conflict do nothing;
  get diagnostics done = row_count;
  if done then
    insert into public.fan_rank_badges(celebrity_id, app_user_id, kind, period_start, rank, score)
    select p_celebrity, t.subject_id, 'monthly_best', v_month, 1, t.score
      from (select s.subject_id, s.score, pg_catalog.row_number() over (order by s.score desc, s.streak desc, s.achieved_at asc, s.subject_id asc) as rn
              from public.fan_rank_scores(p_celebrity, v_month::timestamp at time zone 'Asia/Seoul', (v_month + interval '1 month')::timestamp at time zone 'Asia/Seoul') s) t
     where t.rn = 1 and t.score > 0;
  end if;
end $$;
revoke all on function public.settle_fan_rank_badges(uuid, timestamptz) from public, anon, authenticated, service_role;

-- Rewrites the creator's dukjil week snapshot from the last seven days unless it is younger than ten minutes.
create function public.refresh_fan_rank_snapshot(p_celebrity uuid, p_now timestamptz default pg_catalog.clock_timestamp(), p_force boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare v_start date; v_at timestamptz; w record; items jsonb;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('fan-rank:' || p_celebrity::text, 0));
  select period_start into v_start from public.ranking_period_window('week', p_now);
  select computed_at into v_at from public.ranking_snapshots where kind = 'dukjil' and scope_id = p_celebrity and period = 'week' and period_start = v_start;
  if not p_force and v_at is not null and pg_catalog.abs(pg_catalog.date_part('epoch', p_now - v_at)) < 600 then return; end if;
  select * into w from public.fan_rank_window(p_now);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('rank', t.rn, 'subjectId', t.subject_id, 'score', t.score, 'achievedAt', t.achieved_at, 'streak', t.streak, 'ranks', t.ranks) order by t.rn), '[]'::jsonb) into items
    from (select s.*, pg_catalog.row_number() over (order by s.score desc, s.streak desc, s.achieved_at asc, s.subject_id asc) as rn
            from public.fan_rank_scores(p_celebrity, w.from_ts, w.to_ts) s) t
   where t.rn <= 100;
  delete from public.ranking_snapshots where kind = 'dukjil' and scope_id = p_celebrity and period = 'week' and period_start = v_start;
  insert into public.ranking_snapshots(kind, scope_id, period, period_start, computed_at, rows) values ('dukjil', p_celebrity, 'week', v_start, p_now, items);
end $$;
revoke all on function public.refresh_fan_rank_snapshot(uuid, timestamptz, boolean) from public, anon, authenticated, service_role;

-- The global refresh keeps the month board of dukjil as it was, but the week board belongs to refresh_fan_rank_snapshot.
do $patch$
declare def text; anchor text;
begin
  def := pg_catalog.pg_get_functiondef('public.refresh_ranking_snapshots(timestamptz)'::regprocedure);
  anchor := $a$continue when k = 'dukjil' and per = 'all';$a$;
  if position(anchor in def) = 0 then raise exception 'FAN_RANK_UNPATCHED: refresh_ranking_snapshots'; end if;
  execute replace(def, anchor, $a$continue when k = 'dukjil' and per in ('all', 'week');$a$);
end $patch$;

-- The dukjil week board with what the screen needs: the rank inside each branch, last week's and last month's badges, and my place with the fan just above me.
-- Rows are read through read_page_ranking, so hidden pages, blocks, sanctions and the 100 active fans rule stay exactly as they were.
create function public.read_page_fan_rank(p_celebrity uuid, p_viewer uuid default null, p_at timestamptz default pg_catalog.clock_timestamp())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare base jsonb; snap jsonb; items jsonb; me jsonb; mine jsonb; above_row jsonb; v_start date; v_week date; v_month date; w record; live record; ahead bigint;
begin
  if exists (select 1 from public.celebrities c where c.id = p_celebrity and c.status = 'published' and c.archived_at is null) then
    perform public.refresh_fan_rank_snapshot(p_celebrity, p_at);
    perform public.settle_fan_rank_badges(p_celebrity, p_at);
  end if;
  base := public.read_page_ranking(p_celebrity, 'dukjil', 'week', p_viewer, p_at);
  select period_start into v_start from public.ranking_period_window('week', p_at);
  select rows into snap from public.ranking_snapshots where kind = 'dukjil' and scope_id = p_celebrity and period = 'week' and period_start = v_start;
  snap := coalesce(snap, '[]'::jsonb);
  v_week := pg_catalog.date_trunc('week', p_at at time zone 'Asia/Seoul')::date - 7;
  v_month := (pg_catalog.date_trunc('month', p_at at time zone 'Asia/Seoul') - interval '1 month')::date;
  select * into w from public.fan_rank_window(p_at);
  select coalesce(pg_catalog.jsonb_agg(r.row_json || pg_catalog.jsonb_build_object(
      'ranks', coalesce(s.e -> 'ranks', '{}'::jsonb),
      'badge', pg_catalog.jsonb_build_object(
        'lastWeekRank', (select b.rank from public.fan_rank_badges b where b.celebrity_id = p_celebrity and b.app_user_id = (r.row_json ->> 'subjectId')::uuid and b.kind = 'weekly_top3' and b.period_start = v_week),
        'weekStreak', (select count(*) from (select b.period_start, pg_catalog.row_number() over (order by b.period_start desc) as n
                          from public.fan_rank_badges b where b.celebrity_id = p_celebrity and b.app_user_id = (r.row_json ->> 'subjectId')::uuid and b.kind = 'weekly_top3' and b.period_start <= v_week) x
                        where x.period_start = v_week - (x.n - 1)::integer * 7),
        'monthBest', exists (select 1 from public.fan_rank_badges b where b.celebrity_id = p_celebrity and b.app_user_id = (r.row_json ->> 'subjectId')::uuid and b.kind = 'monthly_best' and b.period_start = v_month)
      )) order by (r.row_json ->> 'rank')::integer), '[]'::jsonb) into items
    from (select e as row_json from pg_catalog.jsonb_array_elements(base -> 'rows') e) r
    left join lateral (select e from pg_catalog.jsonb_array_elements(snap) e where e ->> 'subjectId' = r.row_json ->> 'subjectId' limit 1) s on true;
  -- My place is read from this board only (never from the stamp count read_page_ranking falls back to): inside the top 100 from the snapshot, below it counted live.
  -- An operator or test account is not ranked, so it has none. A closed page still answers with my own place.
  if p_viewer is not null then
    select e into mine from pg_catalog.jsonb_array_elements(snap) e where e ->> 'subjectId' = p_viewer::text limit 1;
    if mine is not null then
      me := mine || pg_catalog.jsonb_build_object('inTop', true);
    else
      select s.score, s.streak, s.achieved_at, s.ranks into live from public.fan_rank_scores(p_celebrity, w.from_ts, w.to_ts) s where s.subject_id = p_viewer;
      if live.score is not null then
        select count(*) into ahead from public.fan_rank_scores(p_celebrity, w.from_ts, w.to_ts) s
         where s.score > live.score or (s.score = live.score and (s.streak > live.streak or (s.streak = live.streak and (s.achieved_at < live.achieved_at or (s.achieved_at = live.achieved_at and s.subject_id < p_viewer)))));
        me := pg_catalog.jsonb_build_object('rank', ahead + 1, 'subjectId', p_viewer, 'score', live.score, 'achievedAt', live.achieved_at, 'streak', live.streak, 'ranks', live.ranks, 'inTop', false);
      end if;
    end if;
  end if;
  if me is not null then
    select a.row_json into above_row from (select e as row_json from pg_catalog.jsonb_array_elements(items) e) a
     where (a.row_json ->> 'rank')::integer = (me ->> 'rank')::integer - 1 limit 1;
    me := me || case when above_row is null then '{}'::jsonb else pg_catalog.jsonb_build_object('above', pg_catalog.jsonb_build_object(
             'nickname', above_row ->> 'nickname', 'gap', (above_row ->> 'score')::integer - (me ->> 'score')::integer)) end;
  end if;
  return base || pg_catalog.jsonb_build_object('rows', items, 'me', me, 'total', pg_catalog.jsonb_array_length(snap),
    'windowFrom', w.from_ts, 'windowTo', w.to_ts);
end $$;
revoke all on function public.read_page_fan_rank(uuid, uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.read_page_fan_rank(uuid, uuid, timestamptz) to service_role;

commit;
