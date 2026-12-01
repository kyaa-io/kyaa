-- PERF-HOME-RANK-LOGIN-1201: the stage the build stores is the stage the read worked out itself before, and the read
-- stops working it out. A row without a stored stage keeps the live answer.
-- Needs a database with every migration (superuser, disposable). One transaction, rolled back.
--   psql -X -v ON_ERROR_STOP=1 -d <db> -f supabase/tests/home_stamp_ranking_stored_stage.sql
\set ON_ERROR_STOP on
\pset pager off
begin;
set local client_min_messages = notice;
set local track_functions = 'all';

create temporary table fx(tag text primary key, id uuid not null default extensions.gen_random_uuid());
insert into fx(tag) values ('c1'), ('c2'), ('c3'), ('c4'), ('admin'), ('mixed'), ('gold'), ('nokinds'), ('one'), ('floor'), ('proof'), ('daily');

set local session_replication_role = replica;
-- c4 is a creator whose page is not counted (anonymous), so its passport never gives a stage.
insert into public.celebrities(id, slug, status, image_url, published_at, roles, primary_role)
  select id, 'stored-stage-' || tag, 'published', '/x.webp', now(), '{creator}', 'creator' from fx where tag in ('c1', 'c2', 'c3', 'c4');
insert into public.celebrity_localizations(celebrity_id, locale, name, summary, image_alt)
  select id, 'ko', tag, 's', 'a' from fx where tag in ('c1', 'c2', 'c3', 'c4');
insert into public.app_users(id, privy_user_id, verified_email)
  select id, 'did:privy:stored-stage-' || tag, tag || '-stored@example.test' from fx where tag not in ('c1', 'c2', 'c3', 'c4');

-- One passport with n slotted stamps; the first `kinds` are distinct kinds on page 1, the rest are comments.
create function pg_temp.passport(p_fan text, p_creator text, p_n integer, p_kinds integer) returns void language plpgsql as $$
declare u uuid := (select id from fx where tag = p_fan); c uuid := (select id from fx where tag = p_creator);
  pass uuid; i integer; sid uuid;
  nine text[] := array['comment','post','daily_checkin','share','proof','live_attend','survey','mission','reaction'];
begin
  insert into public.fan_passports(app_user_id, celebrity_id, quiz_pass_id, fan_action_outbox_id, issued_at)
    values (u, c, extensions.gen_random_uuid(), extensions.gen_random_uuid(), now() - interval '30 days') returning id into pass;
  for i in 1..p_n loop
    insert into public.community_stamps(app_user_id, celebrity_id, kind, source_key, onchain_hold_reason, onchain_held_at, issued_at)
      values (u, c, (case when i <= p_kinds then nine[i] else 'comment' end)::public.community_stamp_kind,
              'stored:' || p_fan || ':' || p_creator || ':' || i, 'PENDING_ENQUEUE', now(),
              case when p_fan = 'daily' then now() else now() - interval '10 days' end) returning id into sid;
    insert into public.passport_page_slots(passport_id, page_no, slot_no, stamp_id, assigned_at)
      values (pass, (i - 1) / 9 + 1, (i - 1) % 9 + 1, sid, now());
  end loop;
end $$;

-- 'mixed' holds a different stage on three passports; 'gold' is a true fan; 'nokinds' has the count for Gold but not the nine kinds.
select pg_temp.passport('mixed', 'c1', 2, 2), pg_temp.passport('mixed', 'c2', 31, 5), pg_temp.passport('mixed', 'c3', 61, 9);
select pg_temp.passport('gold', 'c1', 205, 9), pg_temp.passport('gold', 'c4', 305, 9);
select pg_temp.passport('nokinds', 'c1', 150, 7);
select pg_temp.passport('one', 'c3', 1, 1);
select pg_temp.passport('daily', 'c1', 3, 3);
-- 'floor' keeps a higher stage of the same tier on a passport with no stamp at all (3 stamps give Silver 1, the floor gives
-- Silver 2): the build has to ask for that passport.
select pg_temp.passport('floor', 'c1', 3, 3), pg_temp.passport('floor', 'c2', 0, 0);
insert into public.fan_tier_stage_floors(app_user_id, celebrity_id, stage_rank, source_policy_version)
  select f.id, c.id, 3, 3 from fx f, fx c where f.tag = 'floor' and c.tag = 'c2';
-- 'proof' holds a proof reward stage above what the stamps give.
select pg_temp.passport('proof', 'c1', 35, 4);
insert into public.certification_submissions(app_user_id, celebrity_id, mission_id, mission_revision, reward_revision_id, reward_revision,
    reward_policy_version, reward_score_points, reward_ticket_amount, attempt_number, idempotency_key, request_hash, rewarded_stage_rank)
  select f.id, c.id, extensions.gen_random_uuid(), 1, extensions.gen_random_uuid(), 1, 4, 0, 0, 1, extensions.gen_random_uuid(), repeat('a', 64), 5
    from fx f, fx c where f.tag = 'proof' and c.tag = 'c1';
set local session_replication_role = origin;

create function pg_temp.expect(p_what text, p_got text, p_want text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'FAIL %: got %, want %', p_what, p_got, p_want; end if;
  raise notice 'PASS %: %', p_what, p_got;
end $$;
create function pg_temp.calls(p_name text) returns bigint language sql as $$
  select coalesce((select calls from pg_stat_xact_user_functions where schemaname = 'public' and funcname = p_name), 0) $$;
create function pg_temp.build() returns void language plpgsql as $$
begin
  delete from public.home_ranking_builds;
  delete from public.home_ranking_kind_builds;
  delete from public.home_ranking_daily;
  if public.ensure_home_rankings() ->> 'built' <> 'true' then raise exception 'FAIL build did not run'; end if;
end $$;
create function pg_temp.reads() returns jsonb language sql as $$
  select jsonb_object_agg(v.tag || '/' || per, public.read_home_fan_ranking_stamps(v.id, per, 50))
    from (select 'guest' as tag, null::uuid as id union all select tag, id from fx where tag in ('mixed', 'floor')) v,
         unnest(array['all', 'day', 'week']) per $$;
-- Every stored row against the live rule the read used before this change.
create function pg_temp.stored_equals_live(p_what text) returns void language plpgsql as $$
declare differ text; total integer; staged integer;
begin
  select string_agg(d.kind || '/' || f.tag || '=' || coalesce(d.stage_key, '-') || ' live ' || coalesce(public.fan_highest_stage_key(d.subject_id, d.tier), '-'), ', ')
           filter (where d.stage_key is distinct from public.fan_highest_stage_key(d.subject_id, d.tier)),
         count(*), count(d.stage_key)
    into differ, total, staged
    from public.home_ranking_daily d join fx f on f.id = d.subject_id where d.kind like 'fan\_stamp\_%';
  if differ is not null or total = 0 or staged = 0 then raise exception 'FAIL %: differ=%, rows=%, staged=%', p_what, differ, total, staged; end if;
  raise notice 'PASS %: % rows equal, % with a stage', p_what, total, staged;
end $$;

select public.activate_reward_policy(3, transaction_timestamp(), id, 'stored stage fixture v3') from fx where tag = 'admin';
select public.activate_reward_policy(4, transaction_timestamp(), id, 'stored stage fixture v4') from fx where tag = 'admin';
select pg_temp.build();
select pg_temp.stored_equals_live('policy 4 stored stages');
select pg_temp.expect('the stored stages are the expected ones',
  (select string_agg(f.tag || '=' || coalesce(d.stage_key, '-'), ',' order by f.tag collate "C")
     from public.home_ranking_daily d join fx f on f.id = d.subject_id where d.kind = 'fan_stamp_all'),
  (select string_agg(f.tag || '=' || coalesce(public.fan_highest_stage_key(f.id, d.tier), '-'), ',' order by f.tag collate "C")
     from public.home_ranking_daily d join fx f on f.id = d.subject_id where d.kind = 'fan_stamp_all'));
select pg_temp.expect('a stampless passport with a floor gives the stage', d.stage_key, 'silver-2')
  from public.home_ranking_daily d join fx f on f.id = d.subject_id where d.kind = 'fan_stamp_all' and f.tag = 'floor';
select pg_temp.expect('a proof reward gives the stage', d.stage_key, 'gold-2')
  from public.home_ranking_daily d join fx f on f.id = d.subject_id where d.kind = 'fan_stamp_all' and f.tag = 'proof';

-- A read of a stored snapshot asks no stage rule for the rows that have a stored stage.
create temporary table seen on commit drop as select pg_temp.calls('fan_highest_stage_key') as highest, pg_temp.calls('passport_stamp_stage_rank') as ranks;
create temporary table stored_answers on commit drop as select pg_temp.reads() as answers;
select pg_temp.expect('nine stored reads call no stage function',
  (pg_temp.calls('fan_highest_stage_key') - highest + pg_temp.calls('passport_stamp_stage_rank') - ranks)::text, '0') from seen;
select pg_temp.expect('the stored day list still carries a stage',
  (select (count(*) filter (where r ->> 'stage' is not null) > 0)::text
     from stored_answers, jsonb_array_elements(answers -> 'guest/day' -> 'rows') r), 'true');

-- A snapshot from before this change has no stored stage: the read works it out as before and answers the same.
update public.home_ranking_daily set stage_key = null where kind like 'fan\_stamp\_%';
select pg_temp.expect('stored and live reads answer the same', (pg_temp.reads() = answers)::text, 'true') from stored_answers;

-- Policy 3 stores nothing and the read answers from the live rule.
select public.activate_reward_policy(3, transaction_timestamp(), id, 'stored stage fixture back to v3') from fx where tag = 'admin';
select pg_temp.build();
select pg_temp.expect('policy 3 stores no stage', (select count(d.stage_key)::text from public.home_ranking_daily d), '0');
select pg_temp.expect('policy 3 read answers the live rule',
  (select (count(*) filter (where r ->> 'stage' is distinct from public.fan_highest_stage_key(
             (select d.subject_id from public.home_ranking_daily d where d.kind = 'fan_stamp_all' and d.rank = (r ->> 'rank')::integer), r ->> 'tier')))::text
     from jsonb_array_elements(public.read_home_fan_ranking_stamps(null, 'all', 50) -> 'rows') r), '0');

rollback;
