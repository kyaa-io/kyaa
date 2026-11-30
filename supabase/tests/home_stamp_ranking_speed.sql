-- PERF-HOME-STAMP-RANK-1201: the faster stage and ranking build give the old answers and read each passport's stage once.
-- Needs a database with every migration (superuser, disposable). One transaction, rolled back.
--   psql -X -v ON_ERROR_STOP=1 -d <db> -f supabase/tests/home_stamp_ranking_speed.sql
\set ON_ERROR_STOP on
\pset pager off
begin;
set local client_min_messages = notice;
set local track_functions = 'all';

create temporary table fx(tag text primary key, id uuid not null default extensions.gen_random_uuid());
insert into fx(tag) values ('c1'), ('c2'), ('c3'), ('admin'), ('mixed'), ('gold'), ('nokinds'), ('oldgold'), ('one'), ('none');

set local session_replication_role = replica;
insert into public.celebrities(id, slug, status, image_url, published_at, roles, primary_role)
  select id, 'stamp-speed-' || tag, 'published', '/x.webp', now(), '{creator}', 'creator' from fx where tag in ('c1', 'c2', 'c3');
insert into public.celebrity_localizations(celebrity_id, locale, name, summary, image_alt)
  select id, 'ko', tag, 's', 'a' from fx where tag in ('c1', 'c2', 'c3');
insert into public.app_users(id, privy_user_id, verified_email)
  select id, 'did:privy:stamp-speed-' || tag, tag || '-speed@example.test' from fx where tag not in ('c1', 'c2', 'c3');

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
              'speed:' || p_fan || ':' || p_creator || ':' || i, 'PENDING_ENQUEUE', now(), now() - interval '2 days') returning id into sid;
    insert into public.passport_page_slots(passport_id, page_no, slot_no, stamp_id, assigned_at)
      values (pass, (i - 1) / 9 + 1, (i - 1) % 9 + 1, sid, now());
  end loop;
end $$;

-- 'mixed' holds different stages on three pages; 'gold' is a true fan; 'nokinds' has the count for Gold but not the nine kinds.
select pg_temp.passport('mixed', 'c1', 2, 2), pg_temp.passport('mixed', 'c2', 31, 5), pg_temp.passport('mixed', 'c3', 61, 9);
select pg_temp.passport('gold', 'c1', 205, 9), pg_temp.passport('gold', 'c2', 4, 4);
select pg_temp.passport('nokinds', 'c1', 150, 7);
select pg_temp.passport('oldgold', 'c1', 4, 4), pg_temp.passport('oldgold', 'c2', 6, 6);
select pg_temp.passport('one', 'c3', 1, 1);
insert into public.fan_heart_conversions(app_user_id, celebrity_id, stamps_counted, hearts, remainder, cutoff_at)
  select f.id, c.id, 9, 1, 0, now() from fx f, fx c where f.tag = 'oldgold' and c.tag = 'c1';
set local session_replication_role = origin;

-- The answers as 20270117300500 and 20270117930100 wrote them.
create function pg_temp.old_stage_key(p_user uuid, p_tier text) returns text language sql stable as $$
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
create function pg_temp.same_stage_keys(p_what text) returns void language plpgsql as $$
declare differ text; answered integer;
begin
  select string_agg(f.tag || '/' || t.tier, ', ') filter (where public.fan_highest_stage_key(f.id, t.tier) is distinct from pg_temp.old_stage_key(f.id, t.tier)),
         count(pg_temp.old_stage_key(f.id, t.tier))
    into differ, answered
    from fx f, unnest(array['Bronze','Silver','Gold','Platinum','Diamond']) t(tier) where f.tag not in ('c1','c2','c3','admin');
  if differ is not null or answered = 0 then raise exception 'FAIL %: differ=%, answered=%', p_what, differ, answered; end if;
  raise notice 'PASS %: % stage keys equal', p_what, answered;
end $$;
create function pg_temp.expect(p_what text, p_got text, p_want text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'FAIL %: got %, want %', p_what, p_got, p_want; end if;
  raise notice 'PASS %: %', p_what, p_got;
end $$;
create function pg_temp.calls(p_name text) returns bigint language sql as $$
  select coalesce((select calls from pg_stat_xact_user_functions where schemaname = 'public' and funcname = p_name), 0) $$;

select public.activate_reward_policy(3, transaction_timestamp(), id, 'stamp speed fixture v3') from fx where tag = 'admin';
select pg_temp.same_stage_keys('policy 3');
select public.activate_reward_policy(4, transaction_timestamp(), id, 'stamp speed fixture v4') from fx where tag = 'admin';
select pg_temp.same_stage_keys('policy 4');
select pg_temp.expect('policy 4 true fan stage', public.fan_highest_stage_key(id, 'Gold'), 'gold-2') from fx where tag = 'gold';
select pg_temp.expect('policy 4 no nine kinds stops at silver 2', public.fan_highest_stage_key(id, 'Silver'), 'silver-2') from fx where tag = 'nokinds';

-- One stage rule call per issued passport, and none of the layers that used to repeat it.
create temporary table seen on commit drop as
  select pg_temp.calls('passport_stamp_stage_rank') as ranks, pg_temp.calls('fan_public_stage_key') as public_keys, pg_temp.calls('get_fan_effective_tier') as tiers;
create temporary table one_row on commit drop as select public.fan_highest_stage_key(id, 'Silver') as stage from fx where tag = 'mixed';
select pg_temp.expect('stage rank once per passport', (pg_temp.calls('passport_stamp_stage_rank') - ranks)::text, '3') from seen;
select pg_temp.expect('no layered stage reads',
  (pg_temp.calls('fan_public_stage_key') - public_keys + pg_temp.calls('get_fan_effective_tier') - tiers)::text, '0') from seen;

-- The daily build: the stored tier is still the highest effective tier over the stamped passports.
delete from public.home_ranking_builds;
delete from public.home_ranking_kind_builds;
delete from public.home_ranking_daily;
update seen set ranks = pg_temp.calls('passport_stamp_stage_rank'), tiers = pg_temp.calls('get_fan_effective_tier');
select pg_temp.expect('build runs', public.ensure_home_rankings() ->> 'built', 'true');
create temporary table want on commit drop as
  select p.app_user_id, max(public.fan_level_rank(public.get_fan_effective_tier(p.app_user_id, p.celebrity_id))) as tier_rank
    from public.fan_passports p join fx f on f.id = p.app_user_id group by p.app_user_id;
select pg_temp.expect('build tier equals highest effective tier',
  (select count(*)::text from want w join public.home_ranking_daily d on d.kind = 'fan_stamp_all' and d.subject_id = w.app_user_id
    where public.fan_level_rank(d.tier) = w.tier_rank), (select count(*)::text from want));
select pg_temp.expect('build ranks the five stamped fans', (select count(*)::text from want), '5');
select pg_temp.expect('ranking rows keep both gold stages',
  (select string_agg(r ->> 'stage', ',' order by r ->> 'stage')
     from jsonb_array_elements(public.read_home_fan_ranking_stamps(null, 'all', 50) -> 'rows') r where r ->> 'tier' = 'Gold'), 'gold-1,gold-2');

rollback;
