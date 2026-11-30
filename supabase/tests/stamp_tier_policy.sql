-- DOC-1pam0-STAMP-TIER-ON: policy 4 (cumulative stamps) with the floor of stages held at the switch.
-- Needs a database with every migration (superuser, disposable). One transaction, rolled back.
--   psql -X -v ON_ERROR_STOP=1 -d <db> -f supabase/tests/stamp_tier_policy.sql
\set ON_ERROR_STOP on
\pset pager off
begin;

create temporary table fx(tag text primary key, id uuid not null default extensions.gen_random_uuid());
insert into fx(tag) values ('creator'), ('admin'), ('bronze'), ('oldsilver'), ('oldsilver2'), ('oldgold'), ('goldnew'), ('nokinds'), ('late');

set local session_replication_role = replica;
insert into public.celebrities(id, slug, status, image_url, published_at, roles, primary_role)
  select id, 'stamp-tier-fixture', 'published', '/x.webp', now(), '{creator}', 'creator' from fx where tag = 'creator';
insert into public.celebrity_localizations(celebrity_id, locale, name, summary, image_alt)
  select id, 'ko', 'stamp tier fixture', 's', 'a' from fx where tag = 'creator';
insert into public.app_users(id, privy_user_id, verified_email) select id, 'did:privy:stamp-tier-' || id, id || '@example.test' from fx where tag <> 'creator';
insert into public.fan_passports(app_user_id, celebrity_id, quiz_pass_id, fan_action_outbox_id, issued_at)
  select f.id, c.id, extensions.gen_random_uuid(), extensions.gen_random_uuid(), now() - interval '30 days' from fx f, fx c where c.tag = 'creator' and f.tag not in ('creator', 'admin');

-- n stamps for one fan: the first `kinds` take distinct kinds on page 1, the rest are comments on the following slots.
create function pg_temp.stamps(p_tag text, p_n integer, p_kinds integer) returns void language plpgsql as $$
declare u uuid := (select id from fx where tag = p_tag); c uuid := (select id from fx where tag = 'creator');
  pass uuid; i integer; sid uuid; k text;
  nine text[] := array['comment','post','daily_checkin','share','proof','live_attend','survey','mission','reaction'];
begin
  select id into pass from public.fan_passports where app_user_id = u and celebrity_id = c;
  for i in 1..p_n loop
    k := case when i <= p_kinds then nine[i] else 'comment' end;
    insert into public.community_stamps(app_user_id, celebrity_id, kind, source_key, onchain_hold_reason, onchain_held_at)
      values (u, c, k::public.community_stamp_kind, 'fixture:' || p_tag || ':' || i, 'PENDING_ENQUEUE', now()) returning id into sid;
    insert into public.passport_page_slots(passport_id, page_no, slot_no, stamp_id, assigned_at)
      values (pass, (i - 1) / 9 + 1, (i - 1) % 9 + 1, sid, now());
  end loop;
end $$;

select pg_temp.stamps('bronze', 2, 2);
select pg_temp.stamps('oldsilver', 3, 3);   -- policy 3: three slots = Silver 1
select pg_temp.stamps('oldsilver2', 6, 6);  -- policy 3: six slots = Silver 2
select pg_temp.stamps('oldgold', 4, 4);     -- policy 3: one heart = Gold 1
insert into public.fan_heart_conversions(app_user_id, celebrity_id, stamps_counted, hearts, remainder, cutoff_at)
  select f.id, c.id, 9, 1, 0, now() from fx f, fx c where f.tag = 'oldgold' and c.tag = 'creator';
set local session_replication_role = origin;

create function pg_temp.stage(p_tag text) returns text language sql as $$
  select public.get_fan_passport_stage(f.id, c.id) ->> 'stageKey' from fx f, fx c where f.tag = p_tag and c.tag = 'creator' $$;
create function pg_temp.tier(p_tag text) returns text language sql as $$
  select public.get_fan_effective_tier(f.id, c.id) from fx f, fx c where f.tag = p_tag and c.tag = 'creator' $$;
create function pg_temp.progress(p_tag text) returns jsonb language sql as $$
  select public.get_fan_passport_stage_progress(p.app_user_id, p.id, 0, null) from public.fan_passports p join fx f on f.id = p.app_user_id where f.tag = p_tag $$;
create function pg_temp.expect(p_what text, p_got text, p_want text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'FAIL %: got %, want %', p_what, p_got, p_want; end if;
  raise notice 'PASS %: %', p_what, p_got;
end $$;

select public.activate_reward_policy(3, transaction_timestamp(), id, 'stamp tier fixture v3') from fx where tag = 'admin';
set local session_replication_role = replica;
-- The new-rule candidates get their stamps while policy 3 is on: Silver under policy 3, no heart.
select pg_temp.stamps('goldnew', 100, 9);
select pg_temp.stamps('nokinds', 150, 7);
set local session_replication_role = origin;

select pg_temp.expect('v3 bronze', pg_temp.stage('bronze'), 'bronze-1');
select pg_temp.expect('v3 old silver 1', pg_temp.stage('oldsilver'), 'silver-1');
select pg_temp.expect('v3 old silver 2', pg_temp.stage('oldsilver2'), 'silver-2');
select pg_temp.expect('v3 old gold', pg_temp.stage('oldgold'), 'gold-1');
select pg_temp.expect('v3 gold candidate is silver', pg_temp.stage('goldnew'), 'silver-2');
select pg_temp.expect('v3 free games stay 3', public.chemi_free_plays((select id from fx where tag = 'goldnew'))::text, '3');
select pg_temp.expect('v3 no floors stored', (select count(*)::text from public.fan_tier_stage_floors), '0');

select public.activate_reward_policy(4, transaction_timestamp(), id, 'stamp tier fixture v4') from fx where tag = 'admin';

select pg_temp.expect('v4 bronze stays', pg_temp.stage('bronze'), 'bronze-1');
select pg_temp.expect('v4 bronze next', pg_temp.progress('bronze') #>> '{next,key}', 'silver-1');
select pg_temp.expect('v4 bronze remaining 28', pg_temp.progress('bronze') ->> 'remaining', '28');
select pg_temp.expect('v4 bronze unit', pg_temp.progress('bronze') ->> 'unit', 'stamps');
-- Floor: 3, 6 and 4 stamps are Bronze by the new numbers, but the held stage stays.
select pg_temp.expect('v4 old silver 1 kept', pg_temp.stage('oldsilver'), 'silver-1');
select pg_temp.expect('v4 old silver 2 kept', pg_temp.stage('oldsilver2'), 'silver-2');
select pg_temp.expect('v4 old gold kept', pg_temp.stage('oldgold'), 'gold-1');
select pg_temp.expect('v4 old gold tier', pg_temp.tier('oldgold'), 'Gold');
select pg_temp.expect('v4 old silver 1 to silver 2', pg_temp.progress('oldsilver') ->> 'remaining', '57');
select pg_temp.expect('v4 old gold to gold 2', pg_temp.progress('oldgold') ->> 'remaining', '196');
-- Gold candidate: 100 stamps with all nine kinds.
select pg_temp.expect('v4 gold candidate', pg_temp.stage('goldnew'), 'gold-1');
select pg_temp.expect('v4 gold candidate next 100', pg_temp.progress('goldnew') ->> 'remaining', '100');
-- 150 stamps, seven kinds: stops at Silver 2 and the next step is the two missing kinds.
select pg_temp.expect('v4 no true fan stops at silver 2', pg_temp.stage('nokinds'), 'silver-2');
select pg_temp.expect('v4 no true fan remaining 2', pg_temp.progress('nokinds') ->> 'remaining', '2');
select pg_temp.expect('v4 no true fan percent below 100', pg_temp.progress('nokinds') ->> 'progressPercent', '99');
-- Every reader agrees.
select pg_temp.expect('v4 for_score agrees',
  (select string_agg(public.get_fan_effective_tier_for_score(p.app_user_id, p.celebrity_id, 99999, 4), ',' order by f.tag) from public.fan_passports p join fx f on f.id = p.app_user_id),
  (select string_agg(public.get_fan_effective_tier(p.app_user_id, p.celebrity_id), ',' order by f.tag) from public.fan_passports p join fx f on f.id = p.app_user_id));
select pg_temp.expect('v4 mobile score picks the same stage',
  (select count(*)::text from public.fan_passports p join fx f on f.id = p.app_user_id
    where public.get_fan_stage_progress(public.fan_stage_input(p.app_user_id, p.id, 99999), public.get_fan_effective_tier(p.app_user_id, p.celebrity_id)) #>> '{current,key}'
      is distinct from public.get_fan_passport_stage(p.app_user_id, p.celebrity_id) ->> 'stageKey'), '0');

-- Daily limits follow the highest tier.
select pg_temp.expect('limits ' || f.tag, (select concat_ws('/', tier, free_games, vote_mileage, draw_entries) from public.fan_daily_limits(f.id)), w.want)
  from fx f join (values ('bronze', 'Bronze/3/500/100'), ('oldsilver', 'Silver/4/600/120'), ('goldnew', 'Gold/5/800/150'), ('late', 'Bronze/3/500/100'), ('admin', 'Bronze/3/500/100')) w(tag, want) on w.tag = f.tag;
select pg_temp.expect('vote limit matches limits',
  (select count(*)::text from fx f where f.tag <> 'creator' and public.donation_vote_limit(f.id) <> (select vote_mileage from public.fan_daily_limits(f.id))), '0');

-- A fan with no floor earns Silver 1 at the 30th stamp, not the 29th.
set local session_replication_role = replica;
select pg_temp.stamps('late', 29, 9);
set local session_replication_role = origin;
select pg_temp.expect('v4 29 stamps', pg_temp.stage('late'), 'bronze-1');
set local session_replication_role = replica;
with s as (
  insert into public.community_stamps(app_user_id, celebrity_id, kind, source_key, onchain_hold_reason, onchain_held_at)
  select f.id, c.id, 'comment', 'fixture:late:30', 'PENDING_ENQUEUE', now() from fx f, fx c where f.tag = 'late' and c.tag = 'creator' returning id, app_user_id)
insert into public.passport_page_slots(passport_id, page_no, slot_no, stamp_id, assigned_at)
  select p.id, 4, 3, s.id, now() from s join public.fan_passports p on p.app_user_id = s.app_user_id;
set local session_replication_role = origin;
select pg_temp.expect('v4 30 stamps', pg_temp.stage('late'), 'silver-1');

-- Chemi: the real issue and lobby functions. A Gold fan gets 5 free games per game, a Bronze fan 3; extra games open after them.
create function pg_temp.plays(p_tag text, p_game text, p_n integer) returns text language plpgsql as $$
declare u uuid := (select id from fx where tag = p_tag); made integer := 0;
begin
  for i in 1..p_n loop
    begin
      if p_game = 'course' then perform public.chemi_course_issue_play(u, 'andong', extensions.gen_random_uuid(), false);
      else perform public.chemi_issue_play(u, extensions.gen_random_uuid(), p_game, 'elina', false); end if;
      made := made + 1;
    exception when raise_exception then
      if sqlerrm <> 'CHEMI_LIMIT' then raise; end if;
    end;
  end loop;
  return made::text;
end $$;
select pg_temp.expect('chemi gold match 5 of 8', pg_temp.plays('goldnew', 'match', 8), '5');
select pg_temp.expect('chemi gold run 5 of 8', pg_temp.plays('goldnew', 'run', 8), '5');
select pg_temp.expect('chemi gold course 5 of 8', pg_temp.plays('goldnew', 'course', 8), '5');
select pg_temp.expect('chemi bronze match 3 of 8', pg_temp.plays('bronze', 'match', 8), '3');
select pg_temp.expect('chemi lobby ' || w.name, (w.lobby ->> 'freeLimit') || '/' || (w.lobby ->> 'freeRemaining'), w.want)
  from (select 'match gold used 5' name, public.chemi_match_lobby((select id from fx where tag = 'goldnew')) lobby, '5/0' want
        union all select 'run silver unused', public.chemi_run_lobby((select id from fx where tag = 'oldsilver')), '4/4'
        union all select 'course silver unused', public.chemi_course_lobby((select id from fx where tag = 'oldsilver'), 'andong'), '4/4') w;
-- Next tier bonus (a dukjil policy row with the tier_bonus rule): stamps and the policy 4 target, never hearts.
create function pg_temp.bonus(p_tag text) returns text language sql as $$
  select concat_ws('/', b #>> '{nextTierBonus,tier}', b #>> '{nextTierBonus,progress}', b #>> '{nextTierBonus,target}')
    from fx f, fx c, lateral public.read_dukjil_b3_today(f.id, c.id, jsonb_populate_record(null::public.dukjil_policy_versions,
      '{"rules":{"actions":{"tier_bonus":{"pointsByTier":{"Silver":10,"Gold":20,"Platinum":30,"Diamond":40}}}}}'::jsonb)) b
   where f.tag = p_tag and c.tag = 'creator' $$;
select pg_temp.expect('next bonus bronze', pg_temp.bonus('bronze'), 'Silver/2/30');
select pg_temp.expect('next bonus without true fan stays short of the target', pg_temp.bonus('nokinds'), 'Gold/99/100');

-- Home 찐팬 list by cumulative stamps: a real day build, then the reader and the profile locator.
set local session_replication_role = replica;
insert into public.group_pages(kind, celebrity_id, name) select 'fan', id, 'stamp tier fixture' from fx where tag = 'creator';
insert into public.user_profiles(app_user_id, nickname, nickname_normalized) select id, 'st_' || tag, 'st_' || tag from fx where tag not in ('creator', 'admin');
set local session_replication_role = origin;
select public.refresh_home_rankings(clock_timestamp()) is not null as built;
create temporary table board as select public.read_home_fan_ranking_stamps((select id from fx where tag = 'bronze'), 'all', 50) as data;
select pg_temp.expect('stamp board metric and state', (data ->> 'metric') || '/' || (data ->> 'state'), 'stamps/ready') from board;
select pg_temp.expect('stamp board order and counts',
  (select string_agg(replace(r ->> 'nickname', 'st_', '') || ':' || (r ->> 'score') || ':' || (r ->> 'tier'), ' ' order by (r ->> 'rank')::integer)
     from board, jsonb_array_elements(data -> 'rows') r where r ->> 'nickname' like 'st\_%'),
  'nokinds:150:Silver goldnew:100:Gold late:30:Silver oldsilver2:6:Silver oldgold:4:Gold oldsilver:3:Silver bronze:2:Bronze');
-- The stage behind the badge (Roman numeral) comes with the row, like the other home fan lists (20270117300500).
select pg_temp.expect('stamp board stage keys',
  (select string_agg(replace(r ->> 'nickname', 'st_', '') || ':' || coalesce(r ->> 'stage', '-'), ' ' order by (r ->> 'rank')::integer)
     from board, jsonb_array_elements(data -> 'rows') r where r ->> 'nickname' like 'st\_%'),
  'nokinds:silver-2 goldnew:gold-1 late:silver-1 oldsilver2:silver-2 oldgold:gold-1 oldsilver:silver-1 bronze:bronze-1');
select pg_temp.expect('stamp board favorite', (select r #>> '{favorite,slug}' from board, jsonb_array_elements(data -> 'rows') r where r ->> 'nickname' = 'st_goldnew'), 'stamp-tier-fixture');
select pg_temp.expect('stamp board my row', data #>> '{me,score}', '2') from board;
select pg_temp.expect('stamp board today equals all for stamps issued today',
  (select r ->> 'score' from jsonb_array_elements(public.read_home_fan_ranking_stamps(null, 'day', 10) -> 'rows') r where r ->> 'nickname' = 'st_goldnew'), '100');
select pg_temp.expect('stamp profile locator',
  (select public.home_ranking_profile_subject((select id from fx where tag = 'bronze'), r -> 'profileRef')::text
     from board, jsonb_array_elements(data -> 'rows') r where r ->> 'nickname' = 'st_goldnew'),
  (select id::text from fx where tag = 'goldnew'));
select pg_temp.expect('mileage board is unchanged', public.read_home_fan_ranking_v3(null, 'all', 10) ->> 'metric', 'points');

-- Back to 3 and on to 4 again: floors never go down.
select public.activate_reward_policy(3, transaction_timestamp(), id, 'stamp tier fixture rollback') from fx where tag = 'admin';
select pg_temp.expect('rollback to v3 gold candidate', pg_temp.stage('goldnew'), 'silver-2');
select public.activate_reward_policy(4, transaction_timestamp(), id, 'stamp tier fixture again') from fx where tag = 'admin';
select pg_temp.expect('second v4 keeps old gold', pg_temp.stage('oldgold'), 'gold-1');

select pg_temp.expect('tier policy read', (public.read_fan_tier_policy() ->> 'policyVersion') || ':' || (public.read_fan_tier_policy() #>> '{stages,3,minimumScore}') || ':' || (public.read_fan_tier_policy() #>> '{freeGames,Diamond}'), '4:100:7');
rollback;
