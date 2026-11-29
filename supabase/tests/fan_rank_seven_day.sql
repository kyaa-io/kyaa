\set ON_ERROR_STOP on
-- 20270116152000: a page's 덕질 ranking = last seven days, five branches added up (attendance x2), operators left out before anyone is ranked,
-- equal totals decided by the attendance streak, and weekly / monthly settlement badges. Every row rolls back; the fixture lives in January 2099.
begin;
do $$
declare
  at_ts constant timestamptz := '2099-01-07 12:00+09';
  cel uuid := extensions.gen_random_uuid();
  a uuid := extensions.gen_random_uuid(); b uuid := extensions.gen_random_uuid(); c uuid := extensions.gen_random_uuid();
  op uuid := extensions.gen_random_uuid(); g uuid := extensions.gen_random_uuid(); h uuid := extensions.gen_random_uuid();
  old uuid := extensions.gen_random_uuid(); voided uuid := extensions.gen_random_uuid();
  u uuid; i integer; d integer; result jsonb; row_a jsonb; row_b jsonb; row_c jsonb; me jsonb; n integer; stamp_id uuid;
begin
  insert into public.celebrities(id, slug, status, image_url, published_at, roles, primary_role) values (cel, 'fan-rank-' || left(cel::text, 8), 'published', '/fixture.webp', now(), '{creator}', 'creator');
  insert into public.celebrity_localizations(celebrity_id, locale, name, summary, image_alt) values (cel, 'ko', '덕질 순위 검증', '소개', '사진');
  insert into public.group_pages(kind, celebrity_id, name) values ('fan', cel, 'Fan rank');
  foreach u in array array[a, b, c, op, g, h, old, voided] loop
    insert into public.app_users(id, privy_user_id, verified_email) values (u, 'did:privy:fan-rank-' || u, u || '@fanrank.dev');
    insert into public.user_profiles(app_user_id, nickname, nickname_normalized) values (u, 'fr' || left(u::text, 8), 'fr' || left(u::text, 8));
  end loop;
  insert into public.admin_allowlist(email, role, active) values (op || '@fanrank.dev', 'admin', true);
  set local session_replication_role = replica;
  -- The 100 active fans rule: 100 more fans who each completed a reaction.
  for i in 1..100 loop
    u := extensions.gen_random_uuid();
    insert into public.app_users(id, privy_user_id, verified_email) values (u, 'did:privy:fan-rank-open-' || u, u || '@fanrank.dev');
    insert into public.fan_reactions(id, app_user_id, celebrity_id, blockchain_job_id, completed_at) values (extensions.gen_random_uuid(), u, cel, extensions.gen_random_uuid(), now());
  end loop;
  -- stamp(who, kind, days ago, times): one stamp per call, at noon KST of that day, a minute apart so the order is stable.
  create temporary table fx(who uuid, kind text, ago integer, minute integer) on commit drop;
  -- a: attendance 7 days, community 10, proof 1. b: attendance 7 days, community 5, proof 2. c: attendance 5 days, 40 reactions in one day.
  for d in 0..6 loop insert into fx values (a, 'daily_checkin', d, 1), (b, 'daily_checkin', d, 2); end loop;
  for d in 0..4 loop insert into fx values (c, 'daily_checkin', d, 3); end loop;
  for i in 1..10 loop insert into fx values (a, 'post', i % 5, 10 + i); end loop;
  for i in 1..5 loop insert into fx values (b, 'comment', i % 5, 10 + i); end loop;
  insert into fx values (a, 'proof', 1, 30), (b, 'proof', 1, 31), (b, 'subscription', 2, 32);
  for i in 1..40 loop insert into fx values (c, 'reaction', 1, 100 + i); end loop;
  -- the operator attends every day and posts the most: must not move anyone's rank.
  for d in 0..6 loop insert into fx values (op, 'daily_checkin', d, 4); end loop;
  for i in 1..30 loop insert into fx values (op, 'post', i % 6, 200 + i); end loop;
  -- g: four days ending today; h: four days with a gap, last attendance yesterday (earlier last activity than g). Same total, g has the longer streak.
  insert into fx values (g, 'daily_checkin', 0, 5), (g, 'daily_checkin', 1, 5), (g, 'daily_checkin', 2, 5), (g, 'daily_checkin', 3, 5);
  insert into fx values (h, 'daily_checkin', 1, 6), (h, 'daily_checkin', 3, 6), (h, 'daily_checkin', 4, 6), (h, 'daily_checkin', 6, 6);
  -- old: only 8 days ago (outside the window). voided: one revoked proof.
  insert into fx values (old, 'daily_checkin', 8, 7), (voided, 'proof', 0, 8);
  insert into public.community_stamps(app_user_id, celebrity_id, kind, source_key, issued_at, blockchain_job_id)
  select who, cel, kind::public.community_stamp_kind, 'fan-rank:' || extensions.gen_random_uuid(),
         (((at_ts at time zone 'Asia/Seoul')::date - ago)::timestamp + interval '12 hours' + minute * interval '1 minute') at time zone 'Asia/Seoul', extensions.gen_random_uuid()
    from fx;
  update public.community_stamps set revoked_at = at_ts, revoked_reason = 'fixture' where app_user_id = voided and celebrity_id = cel;
  set local session_replication_role = origin;

  -- Branch ranks and totals. attendance: a, b share 1st (10 x2) and c is 3rd after the tie but the operator was removed first, so c is 3rd (8 x2).
  -- g and h have 4 days: they rank 4th and 4th (competition rank after the a/b tie and c) => 7 x2 = 14 each.
  result := public.read_page_fan_rank(cel, a, at_ts);
  if result ->> 'available' is not null then raise exception 'page should be open: %', result; end if;
  select r into row_a from jsonb_array_elements(result -> 'rows') r where r ->> 'nickname' = 'fr' || left(a::text, 8);
  select r into row_b from jsonb_array_elements(result -> 'rows') r where r ->> 'nickname' = 'fr' || left(b::text, 8);
  -- a: attendance 20 + community (10 posts: rank 1 -> 10) + proof (1: rank 2 -> 9) = 39. b: 20 + community 9 + proof (2 stamps: rank 1 -> 10) = 39.
  if (row_a ->> 'score')::integer <> 39 or (row_b ->> 'score')::integer <> 39 then raise exception 'a/b score: % %', row_a, row_b; end if;
  -- equal totals and streaks: the earlier last activity first. b's last stamp (minute 15) is earlier than a's (minute 20), so b is rank 1.
  if (row_a ->> 'rank')::integer <> 2 or (row_b ->> 'rank')::integer <> 1 then raise exception 'a/b order: % %', row_a, row_b; end if;
  if row_a -> 'ranks' ->> 'attendance' <> '1' or row_a -> 'ranks' ->> 'community' <> '1' or row_a -> 'ranks' ->> 'proof' <> '2' then raise exception 'a branch ranks: %', row_a; end if;
  -- the operator is not listed and did not take rank 1 in any branch
  if exists (select 1 from jsonb_array_elements(result -> 'rows') r where r ->> 'nickname' = 'fr' || left(op::text, 8)) then raise exception 'operator listed'; end if;
  -- c: attendance 5 days is 3rd (8 x2 = 16); 40 reactions in a day count 3 -> community 3rd (8). 24.
  select r into row_a from jsonb_array_elements(result -> 'rows') r where r ->> 'nickname' = 'fr' || left(c::text, 8);
  if (row_a ->> 'score')::integer <> 24 then raise exception 'c score: %', row_a; end if;
  -- nobody inside the window besides a, b, c, g, h: old and voided are absent, the list is ordered 1..n without gaps
  if jsonb_array_length(result -> 'rows') <> 5 then raise exception 'row count: %', result -> 'rows'; end if;
  if (select max((r ->> 'score')::integer) from jsonb_array_elements(result -> 'rows') r) > 60 then raise exception 'score above 60'; end if;
  -- g (streak 4) before h (streak 1) although h's last activity is earlier.
  select (r ->> 'rank')::integer into n from jsonb_array_elements(result -> 'rows') r where r ->> 'nickname' = 'fr' || left(g::text, 8);
  select (r ->> 'rank')::integer - n into d from jsonb_array_elements(result -> 'rows') r where r ->> 'nickname' = 'fr' || left(h::text, 8);
  if d <> 1 then raise exception 'streak did not decide g before h'; end if;
  -- me (a) names the fan just above and the point gap
  me := result -> 'me';
  if (me ->> 'rank')::integer <> 2 or me -> 'above' ->> 'nickname' <> 'fr' || left(b::text, 8) or (me -> 'above' ->> 'gap')::integer <> 0 then raise exception 'me: %', me; end if;
  if (result ->> 'total')::integer <> 5 then raise exception 'total: %', result ->> 'total'; end if;
  -- The week board is the seven KST days that end today: a stamp 6 days ago counts, one 7 days ago does not.
  if (result ->> 'windowFrom')::timestamptz <> '2099-01-01 00:00+09'::timestamptz or (result ->> 'windowTo')::timestamptz <> '2099-01-08 00:00+09'::timestamptz then raise exception 'window: %', result; end if;

  -- Settlement, read on 2099-02-04 (a Wednesday): last calendar week is 2099-01-26 .. 2099-02-01, last month is January 2099.
  -- Week: a attends 3 days, b 2, c 1 => a, b, c are TOP 3. The week before (2099-01-19) a was already TOP 1, so a is on a two-week streak and b on one.
  set local session_replication_role = replica;
  insert into public.community_stamps(app_user_id, celebrity_id, kind, source_key, issued_at, blockchain_job_id)
  select who, cel, 'daily_checkin', 'fan-rank-last:' || extensions.gen_random_uuid(), ts at time zone 'Asia/Seoul', extensions.gen_random_uuid()
    from (values (a, '2099-01-27 12:00'::timestamp), (a, '2099-01-28 12:00'), (a, '2099-01-29 12:00'), (b, '2099-01-27 12:00'), (b, '2099-01-28 12:00'), (c, '2099-01-27 12:00'),
                 (a, '2099-02-03 12:00'), (b, '2099-02-03 12:00'), (c, '2099-02-03 12:00')) v(who, ts);
  set local session_replication_role = origin;
  insert into public.fan_rank_settlements(celebrity_id, kind, period_start) values (cel, 'weekly_top3', '2099-01-19');
  insert into public.fan_rank_badges(celebrity_id, app_user_id, kind, period_start, rank, score) values (cel, a, 'weekly_top3', '2099-01-19', 1, 20);
  result := public.read_page_fan_rank(cel, b, '2099-02-04 12:00+09');
  select r into row_a from jsonb_array_elements(result -> 'rows') r where r ->> 'nickname' = 'fr' || left(a::text, 8);
  select r into row_b from jsonb_array_elements(result -> 'rows') r where r ->> 'nickname' = 'fr' || left(b::text, 8);
  select r into row_c from jsonb_array_elements(result -> 'rows') r where r ->> 'nickname' = 'fr' || left(c::text, 8);
  if (row_a -> 'badge' ->> 'lastWeekRank')::integer <> 1 or (row_a -> 'badge' ->> 'weekStreak')::integer <> 2 then raise exception 'a badge: %', row_a; end if;
  if (row_b -> 'badge' ->> 'lastWeekRank')::integer <> 2 or (row_b -> 'badge' ->> 'weekStreak')::integer <> 1 then raise exception 'b badge: %', row_b; end if;
  if (row_c -> 'badge' ->> 'lastWeekRank')::integer <> 3 then raise exception 'c badge: %', row_c; end if;
  -- Month: the fan with the best five-branch total in January is a; nobody else gets the monthly badge.
  if (row_a -> 'badge' ->> 'monthBest')::boolean is not true or (row_b -> 'badge' ->> 'monthBest')::boolean is not false then raise exception 'month badge: % %', row_a, row_b; end if;
  select count(*) into n from public.fan_rank_badges where celebrity_id = cel and kind = 'weekly_top3' and period_start = '2099-01-26';
  if n <> 3 then raise exception 'weekly settlement rows: %', n; end if;
  -- A settled week never changes: a late stamp for g does not move it, and a second read adds nothing.
  set local session_replication_role = replica;
  insert into public.community_stamps(app_user_id, celebrity_id, kind, source_key, issued_at, blockchain_job_id)
  values (g, cel, 'daily_checkin', 'fan-rank-late', '2099-01-30 12:00+09', extensions.gen_random_uuid());
  set local session_replication_role = origin;
  perform public.read_page_fan_rank(cel, b, '2099-02-04 12:01+09');
  select count(*) into n from public.fan_rank_badges where celebrity_id = cel and kind = 'weekly_top3' and period_start = '2099-01-26';
  if n <> 3 then raise exception 'settled week changed: %', n; end if;
  -- An operator is not ranked, so the operator has no place; a fan below the top 100 is counted live.
  if public.read_page_fan_rank(cel, op, at_ts) -> 'me' <> 'null'::jsonb then raise exception 'operator got a place'; end if;
  set local session_replication_role = replica;
  for i in 1..101 loop
    u := extensions.gen_random_uuid();
    insert into public.app_users(id, privy_user_id, verified_email) values (u, 'did:privy:fan-rank-crowd-' || u, u || '@fanrank.dev');
    insert into public.community_stamps(app_user_id, celebrity_id, kind, source_key, issued_at, blockchain_job_id)
    select u, cel, 'comment', 'fan-rank-crowd:' || extensions.gen_random_uuid(), at_ts - interval '1 hour', extensions.gen_random_uuid() from generate_series(1, 20);
  end loop;
  insert into public.community_stamps(app_user_id, celebrity_id, kind, source_key, issued_at, blockchain_job_id)
  values (old, cel, 'comment', 'fan-rank-crowd:old', at_ts - interval '1 hour', extensions.gen_random_uuid());
  set local session_replication_role = origin;
  perform public.refresh_fan_rank_snapshot(cel, at_ts, true);
  me := public.read_page_fan_rank(cel, old, at_ts) -> 'me';
  if (me ->> 'inTop')::boolean is not false or (me ->> 'rank')::integer <= 100 or (me ->> 'score')::integer <> 1 then raise exception 'live place below the top 100: %', me; end if;

  -- The public rows carry no amount or id besides subjectId, which the web route drops.
  if (result -> 'rows' -> 0) ? 'amount' then raise exception 'unexpected key'; end if;
end $$;
rollback;
