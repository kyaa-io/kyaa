-- FB-1201-STAMP-COUNT-ISSUED: the tier counts the issued stamps every screen shows (social stamps left out), the counts
-- stay equal while the real issuers keep leaving stamps without a slot, an unslotted stamp records the rise and the drop,
-- and no stage goes down against the old slot count.
-- Needs a database with every migration (superuser, disposable). One transaction, rolled back.
--   psql -X -v ON_ERROR_STOP=1 -d <db> -f supabase/tests/issued_stamp_tier_count.sql
\set ON_ERROR_STOP on
\pset pager off
begin;

create temporary table fx(tag text primary key, id uuid not null default extensions.gen_random_uuid());
insert into fx(tag) values ('creator'), ('page'), ('admin'), ('a'), ('viewer'), ('floor'), ('nopass');

set local session_replication_role = replica;
insert into public.celebrities(id, slug, status, image_url, published_at, roles, primary_role)
  select id, 'issued-stamp-fixture', 'published', '/x.webp', now(), '{creator}', 'creator' from fx where tag = 'creator';
insert into public.celebrity_localizations(celebrity_id, locale, name, summary, image_alt)
  select id, 'ko', 'issued stamp fixture', 's', 'a' from fx where tag = 'creator';
insert into public.app_users(id, privy_user_id, verified_email)
  select id, 'did:privy:issued-stamp-' || tag, tag || '-issued@example.test' from fx where tag not in ('creator', 'page');
insert into public.user_profiles(app_user_id, nickname, nickname_normalized)
  select id, 'is_' || tag, 'is_' || tag from fx where tag not in ('creator', 'page', 'admin');
insert into public.social_profile_settings(app_user_id, profile_visible)
  select id, true from fx where tag in ('a', 'viewer', 'floor', 'nopass');
insert into public.user_wallets(app_user_id, address, chain_id, provider, wallet_type)
  select id, '0x' || lpad(to_hex(row_number() over (order by tag)), 40, 'b'), 91342, 'privy', 'embedded' from fx where tag in ('a', 'floor', 'nopass');
insert into public.fan_passports(app_user_id, celebrity_id, quiz_pass_id, fan_action_outbox_id, issued_at)
  select f.id, c.id, extensions.gen_random_uuid(), extensions.gen_random_uuid(), now() - interval '30 days'
    from fx f, fx c where c.tag = 'creator' and f.tag in ('a', 'floor');
insert into public.group_pages(id, kind, celebrity_id, name)
  select p.id, 'fan', c.id, 'issued stamp fixture' from fx p, fx c where p.tag = 'page' and c.tag = 'creator';
insert into public.group_memberships(page_id, app_user_id, joined_at)
  select p.id, f.id, now() - interval '20 days' from fx p, fx f where p.tag = 'page' and f.tag in ('a', 'viewer', 'floor', 'nopass');
insert into public.community_stamp_share_links(token, owner_app_user_id, celebrity_id, fan_passport_id, include_nickname, include_public_stamps)
  select repeat('a1', 16), p.app_user_id, p.celebrity_id, p.id, true, true
    from public.fan_passports p join fx f on f.id = p.app_user_id where f.tag = 'a';

-- A stamp written the way the old data looks: `p_slot` is null for a stamp that never reached the mission book.
create function pg_temp.seed(p_tag text, p_kind text, p_key text, p_slot integer) returns uuid language plpgsql as $$
declare u uuid := (select id from fx where tag = p_tag); c uuid := (select id from fx where tag = 'creator'); sid uuid;
begin
  insert into public.community_stamps(app_user_id, celebrity_id, kind, source_key, policy_version, onchain_hold_reason, onchain_held_at, issued_at)
    values (u, c, p_kind::public.community_stamp_kind, p_key, 2, 'PENDING_ENQUEUE', now(), now() - interval '2 days') returning id into sid;
  if p_slot is not null then
    insert into public.passport_page_slots(passport_id, page_no, slot_no, stamp_id, assigned_at)
      select p.id, (p_slot - 1) / 9 + 1, (p_slot - 1) % 9 + 1, sid, now() from public.fan_passports p where p.app_user_id = u and p.celebrity_id = c;
  end if;
  return sid;
end $$;
-- 'a': 28 slotted stamps (two short of Silver 1). 'floor': two stamps and a stored Silver 2. 'nopass': stamps, no passport.
select pg_temp.seed('a', 'comment', 'seed:a:' || i, i) from generate_series(1, 28) i;
select pg_temp.seed('floor', 'comment', 'seed:floor:' || i, i) from generate_series(1, 2) i;
select pg_temp.seed('nopass', 'comment', 'seed:nopass:' || i, null) from generate_series(1, 3) i;
insert into public.fan_tier_stage_floors(app_user_id, celebrity_id, stage_rank, source_policy_version)
  select f.id, c.id, 3, 3 from fx f, fx c where f.tag = 'floor' and c.tag = 'creator';
set local session_replication_role = origin;

create function pg_temp.expect(p_what text, p_got text, p_want text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'FAIL %: got %, want %', p_what, p_got, p_want; end if;
  raise notice 'PASS %: %', p_what, p_got;
end $$;
create function pg_temp.counts(p_tag text) returns text language sql as $$
  select concat_ws('/', n.stamps, n.first_page_kinds) from fx f, fx c, lateral public.passport_stamp_counts(f.id, c.id) n
   where f.tag = p_tag and c.tag = 'creator' $$;
create function pg_temp.stage(p_tag text) returns text language sql as $$
  select public.get_fan_passport_stage(f.id, c.id) ->> 'stageKey' from fx f, fx c where f.tag = p_tag and c.tag = 'creator' $$;
create function pg_temp.progress(p_tag text) returns jsonb language sql as $$
  select public.get_fan_passport_stage_progress(p.app_user_id, p.id, 0, null) from public.fan_passports p join fx f on f.id = p.app_user_id where f.tag = p_tag $$;
create function pg_temp.history(p_tag text) returns text language sql as $$
  select coalesce(string_agg(h.kind || ':' || h.tier, ' ' order by h.occurred_at, h.id), '') from public.fan_tier_history h
    join fx f on f.id = h.app_user_id where f.tag = p_tag $$;
-- What the filled slots would have counted: the rule before this change.
create function pg_temp.slotted(p_tag text) returns integer language sql as $$
  select count(*)::integer from public.fan_passports p join fx f on f.id = p.app_user_id
    join public.passport_page_slots slot on slot.passport_id = p.id
    join public.community_stamps s on s.id = slot.stamp_id and s.revoked_at is null
   where f.tag = p_tag $$;

-- Every place that shows or uses one fan's total, in one line.
create function pg_temp.screens(p_tag text) returns text language plpgsql as $$
declare u uuid := (select id from fx where tag = p_tag); v uuid := (select id from fx where tag = 'viewer');
  c uuid := (select id from fx where tag = 'creator'); pg uuid := (select id from fx where tag = 'page'); board jsonb;
begin
  delete from public.home_ranking_daily;
  delete from public.home_ranking_kind_builds;
  delete from public.home_ranking_builds;
  perform public.ensure_home_rankings();
  board := public.read_home_fan_ranking_stamps(u, 'all', 50);
  return concat_ws(' ',
    'tier=' || (select n.stamps from public.passport_stamp_counts(u, c) n),
    'wallet=' || public.read_passport_stamp_total(u, c),
    'fanlist=' || (select r ->> 'stamps' from jsonb_array_elements(public.read_group_fans(v, pg) -> 'items') r where r ->> 'nickname' = 'is_' || p_tag),
    'members=' || (select r ->> 'stamps' from jsonb_array_elements(public.read_group_people(v, pg) -> 'items') r where r ->> 'nickname' = 'is_' || p_tag),
    'card=' || (public.read_social_profile_card(v, u, pg, 'ko') #>> '{stats,stamps}'),
    -- A web share link also adds two older stamp tables (first reaction and collectible stamps) that the tier never counted.
    'shared=' || ((public.read_shared_passport_activity(repeat('a1', 16)) ->> 'stampCount')::integer
      - (select count(*) from public.first_reaction_stamps o where o.app_user_id = u and o.celebrity_id = c)
      - (select count(*) from public.stamps o join public.fan_passports p on p.id = o.passport_id where p.app_user_id = u and p.celebrity_id = c)),
    'homerank=' || (board #>> '{me,score}'));
end $$;
create function pg_temp.all_screens(p_n integer) returns text language sql as $$
  select format('tier=%1$s wallet=%1$s fanlist=%1$s members=%1$s card=%1$s shared=%1$s homerank=%1$s', p_n) $$;
create function pg_temp.creator_total() returns text language sql as $$
  select public.read_creator_rank_stats(array['issued-stamp-fixture']) #>> '{issued-stamp-fixture,stamps}' $$;

select public.activate_reward_policy(4, transaction_timestamp(), id, 'issued stamp fixture v4') from fx where tag = 'admin';
-- With a dukjil policy in force the real issuers accept the new stamp kinds.
update public.dukjil_policy_versions set status = 'active', effective_from = now() - interval '1 hour', activated_at = now() where version = 2;
select public.observe_fan_tiers(id) is not null as observed from fx where tag in ('a', 'floor');

select pg_temp.expect('start counts', pg_temp.counts('a'), '28/1');
select pg_temp.expect('start stage', pg_temp.stage('a'), 'bronze-1');
select pg_temp.expect('start screens', pg_temp.screens('a'), pg_temp.all_screens(28));
select pg_temp.expect('floor stage is kept', pg_temp.stage('floor'), 'silver-2');
select pg_temp.expect('floor counts', pg_temp.counts('floor'), '2/1');
select pg_temp.expect('no passport counts nothing', pg_temp.counts('nopass'), '0/0');
select pg_temp.expect('creator total counts every fan', pg_temp.creator_total(), '33');

-- The real new issuer: a second survey of the day gets no slot (daily cap, kinds without a page 1 slot) yet counts.
select public.dukjil_issue_stamp(f.id, c.id, 'survey', 'issued:survey:1', 2) is not null as issued from fx f, fx c where f.tag = 'a' and c.tag = 'creator';
select pg_temp.expect('29th stamp screens', pg_temp.screens('a'), pg_temp.all_screens(29));
select pg_temp.expect('29th stamp remaining', pg_temp.progress('a') ->> 'remaining', '1');
select pg_temp.expect('history before the 30th', pg_temp.history('a'), 'start:Bronze');

-- The real legacy issuer (first comment, no slot kind) gives the 30th stamp: it moves the tier and records the rise.
create temporary table before_30 on commit drop as select pg_temp.slotted('a') as slots;
set local session_replication_role = replica;
with post as (
  insert into public.fan_posts(celebrity_id, app_user_id, body, idempotency_key, create_request_hash, first_comment_eligible)
  select c.id, f.id, 'issued stamp first comment', extensions.gen_random_uuid(), repeat('0', 64), true from fx f, fx c where f.tag = 'a' and c.tag = 'creator'
  returning id)
insert into fx(tag, id) select 'post', id from post;
set local session_replication_role = origin;
select pg_temp.expect('legacy first comment issued',
  public.issue_community_stamp(f.id, c.id, 'first_comment', 'first-comment:post:' || p.id)::text, 'true')
  from fx f, fx c, fx p where f.tag = 'a' and c.tag = 'creator' and p.tag = 'post';
select pg_temp.expect('the legacy stamp takes no slot', pg_temp.slotted('a')::text, slots::text) from before_30;
select pg_temp.expect('30th stamp screens', pg_temp.screens('a'), pg_temp.all_screens(30));
select pg_temp.expect('30th stamp stage', pg_temp.stage('a'), 'silver-1');
select pg_temp.expect('30th stamp records the rise without a slot', pg_temp.history('a'), 'start:Bronze up:Silver');
select pg_temp.expect('the slot count would still be bronze', (pg_temp.slotted('a') < 30)::text, 'true');

-- Social stamps leave a record but move no number.
select public.dukjil_issue_stamp(f.id, c.id, k.kind::public.community_stamp_kind, k.key, 2) is not null as issued
  from fx f, fx c, (values ('social_friend', 'social:friend:1'), ('social_chat', 'social:chat:1'), ('reaction', 'social:comment-like:1'), ('comment', 'social:comment-reply:1')) k(kind, key)
 where f.tag = 'a' and c.tag = 'creator';
select pg_temp.expect('social stamps are stored', (select count(*)::text from public.community_stamps s join fx f on f.id = s.app_user_id where f.tag = 'a' and s.source_key like 'social:%'), '4');
select pg_temp.expect('social stamps move no screen', pg_temp.screens('a'), pg_temp.all_screens(30));
select pg_temp.expect('social stamps leave the creator total', pg_temp.creator_total(), '35');
insert into public.fan_profile_public_fields(app_user_id, favorite_celebrity_id) select f.id, c.id from fx f, fx c where f.tag = 'a' and c.tag = 'creator';
select pg_temp.expect('profile ref card counts the same', public.social_profile_public_card(id, 'ko') #>> '{stats,stamps}', '30') from fx where tag = 'a';

-- The next tier bonus progress uses the same total.
select pg_temp.expect('next bonus progress is the issued total',
  (select concat_ws('/', b #>> '{nextTierBonus,tier}', b #>> '{nextTierBonus,progress}', b #>> '{nextTierBonus,target}')
     from fx f, fx c, lateral public.read_dukjil_b3_today(f.id, c.id, jsonb_populate_record(null::public.dukjil_policy_versions,
       '{"rules":{"actions":{"tier_bonus":{"pointsByTier":{"Silver":10,"Gold":20,"Platinum":30,"Diamond":40}}}}}'::jsonb)) b
    where f.tag = 'a' and c.tag = 'creator'), 'Gold/30/100');

-- Voiding the unslotted stamp takes it off every screen and records the drop.
update public.group_wallet_release set enabled = true, write_fenced = false, legacy_writers_verified = true,
  migration_evidence_sha256 = repeat('b', 64), rewards_start_on = current_date;
select public.void_passport_stamp(s.app_user_id, s.id, 'issued stamp fixture void', false, 'issued-stamp-void-1') is not null as voided
  from public.community_stamps s join fx f on f.id = s.app_user_id where f.tag = 'a' and s.kind = 'first_comment';
select pg_temp.expect('void screens', pg_temp.screens('a'), pg_temp.all_screens(29));
select pg_temp.expect('void records the drop without a slot', pg_temp.history('a'), 'start:Bronze up:Silver down:Bronze');

-- Every creator stamp kind but the two social ones counts, so a new kind cannot count on one side only ('welcome' has no creator; the voided first comment
-- above is the one this fan may hold).
set local session_replication_role = replica;
select pg_temp.seed('a', k::text, 'kind:' || k::text, null) from unnest(enum_range(null::public.community_stamp_kind)) k where k::text not in ('welcome', 'first_comment');
set local session_replication_role = origin;
select pg_temp.expect('every kind', pg_temp.screens('a'),
  pg_temp.all_screens(29 + array_length(enum_range(null::public.community_stamp_kind), 1) - 4));

-- No passport row loses a stamp against the old slot count, so no stage can go down; the first page stays on slots.
select pg_temp.expect('never below the slot count',
  (select count(*)::text from public.fan_passports p, lateral public.passport_stamp_counts(p.app_user_id, p.celebrity_id) n
    where n.stamps < (select count(*) from public.passport_page_slots slot join public.community_stamps s on s.id = slot.stamp_id and s.revoked_at is null where slot.passport_id = p.id)), '0');
select pg_temp.expect('unslotted stamps add no first page kind', split_part(pg_temp.counts('a'), '/', 2), '1');
select pg_temp.expect('floor stage still kept', pg_temp.stage('floor'), 'silver-2');

-- The wallet total is a server read only.
select pg_temp.expect('wallet total rights', concat_ws('/',
  has_function_privilege('service_role', 'public.read_passport_stamp_total(uuid,uuid)', 'execute'),
  has_function_privilege('anon', 'public.read_passport_stamp_total(uuid,uuid)', 'execute'),
  has_function_privilege('authenticated', 'public.read_passport_stamp_total(uuid,uuid)', 'execute')), 't/f/f');

rollback;
