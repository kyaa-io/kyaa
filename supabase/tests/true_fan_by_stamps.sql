-- DOC-1pam0-STAMP-TIER-ON (20270117930000·930200): one true fan rule — the nine mission book stamp kinds, or hearts held from
-- before the claim was retired — for the tier gate, the fan list tab, the home head counts and the gauge.
-- Needs a database with every migration (superuser, disposable). One transaction, rolled back.
--   psql -X -v ON_ERROR_STOP=1 -d <db> -f supabase/tests/true_fan_by_stamps.sql
\set ON_ERROR_STOP on
\pset pager off
begin;

create temporary table fx(tag text primary key, id uuid not null default extensions.gen_random_uuid());
-- nine: all nine kinds. hearted: an old heart, four kinds. both: nine kinds and an older heart. eight: eight kinds.
-- gone: nine kinds, disabled member.
insert into fx(tag) values ('creator'), ('page'), ('admin'), ('nine'), ('hearted'), ('both'), ('eight'), ('gone');
grant select on fx to service_role;

set local session_replication_role = replica;
insert into public.celebrities(id, slug, status, image_url, published_at, roles, primary_role)
  select id, 'true-fan-fixture', 'published', '/x.webp', now(), '{creator}', 'creator' from fx where tag = 'creator';
insert into public.celebrity_localizations(celebrity_id, locale, name, summary, image_alt)
  select c.id, l::public.content_locale, 'true fan fixture', 's', 'a' from fx c, unnest(array['ko','en']) l where c.tag = 'creator';
insert into public.group_pages(id, kind, celebrity_id, name) select p.id, 'fan', c.id, 'true fan fixture' from fx p, fx c where p.tag = 'page' and c.tag = 'creator';
insert into public.app_users(id, privy_user_id, verified_email, status)
  select id, 'did:privy:true-fan-' || id, id || '@example.test', case when tag = 'gone' then 'disabled'::public.app_user_status else 'active' end
    from fx where tag not in ('creator', 'page');
insert into public.user_profiles(app_user_id, nickname, nickname_normalized) select id, 'tf_' || tag, 'tf_' || tag from fx where tag not in ('creator', 'page', 'admin');
insert into public.group_memberships(page_id, app_user_id, joined_at)
  select p.id, f.id, '2026-10-01' from fx p, fx f where p.tag = 'page' and f.tag not in ('creator', 'page', 'admin');
insert into public.social_profile_settings(app_user_id, profile_visible) select id, true from fx where tag not in ('creator', 'page', 'admin');
insert into public.fan_passports(app_user_id, celebrity_id, quiz_pass_id, fan_action_outbox_id, issued_at)
  select f.id, c.id, extensions.gen_random_uuid(), extensions.gen_random_uuid(), '2026-10-01'
    from fx f, fx c where c.tag = 'creator' and f.tag not in ('creator', 'page', 'admin');

-- n stamps: the first `kinds` take distinct kinds on page 1, the rest are comments on the following slots. Stamp i is issued on day i.
create function pg_temp.stamps(p_tag text, p_n integer, p_kinds integer) returns void language plpgsql as $$
declare u uuid := (select id from fx where tag = p_tag); c uuid := (select id from fx where tag = 'creator');
  pass uuid; i integer; sid uuid; k text;
  nine text[] := array['comment','post','daily_checkin','share','proof','live_attend','survey','mission','reaction'];
begin
  select id into pass from public.fan_passports where app_user_id = u and celebrity_id = c;
  for i in 1..p_n loop
    k := case when i <= p_kinds then nine[i] else 'comment' end;
    insert into public.community_stamps(app_user_id, celebrity_id, kind, source_key, onchain_hold_reason, onchain_held_at, issued_at)
      values (u, c, k::public.community_stamp_kind, 'true-fan:' || p_tag || ':' || i, 'PENDING_ENQUEUE', now(),
        timestamptz '2026-10-01 00:00+09' + make_interval(hours => i)) returning id into sid;
    insert into public.passport_page_slots(passport_id, page_no, slot_no, stamp_id, assigned_at)
      values (pass, (i - 1) / 9 + 1, (i - 1) % 9 + 1, sid, now());
  end loop;
end $$;
select pg_temp.stamps('nine', 9, 9);
select pg_temp.stamps('hearted', 200, 4);
select pg_temp.stamps('both', 12, 9);
select pg_temp.stamps('eight', 200, 8);
select pg_temp.stamps('gone', 9, 9);
insert into public.creator_heart_ledger(celebrity_id, app_user_id, amount, source_type, source_id, created_at)
  select c.id, f.id, 1, 'passport_page_claim', extensions.gen_random_uuid(), '2026-09-20 00:00+09' from fx f, fx c where f.tag = 'both' and c.tag = 'creator';
insert into public.fan_heart_conversions(app_user_id, celebrity_id, stamps_counted, hearts, remainder, cutoff_at, converted_at)
  select f.id, c.id, 9, 2, 0, '2026-09-25 00:00+09', '2026-09-25 00:00+09' from fx f, fx c where f.tag = 'hearted' and c.tag = 'creator';
set local session_replication_role = origin;

create function pg_temp.expect(p_what text, p_got text, p_want text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'FAIL %: got %, want %', p_what, p_got, p_want; end if;
  raise notice 'PASS %: %', p_what, p_got;
end $$;

select pg_temp.expect('true fans are the union of nine kinds and old hearts',
  (select string_agg(f.tag, ',' order by f.tag) from public.jjinfan_pairs() j join fx f on f.id = j.app_user_id), 'both,hearted,nine');
select pg_temp.expect('since ' || w.tag, (select to_char(public.jjinfan_since(f.id, c.id) at time zone 'Asia/Seoul', 'MM-DD HH24') from fx f, fx c where f.tag = w.tag and c.tag = 'creator'), w.want)
  from (values ('nine', '10-01 09'), ('hearted', '09-25 00'), ('both', '09-20 00'), ('eight', null), ('gone', null)) w(tag, want);
select pg_temp.expect('gauge counts the same people', (select public.creator_jjinfan_count(id)::text from fx where tag = 'creator'), '3');

-- The fan list: the 찐팬 tab and the "찐팬 <date>" value, called with the service role like the web.
create function pg_temp.list(p_mode text) returns jsonb language plpgsql as $$
declare page uuid := (select id from fx where tag = 'page'); r jsonb;
begin
  execute 'set local role service_role';
  r := public.read_group_fans(null, page, p_mode, '', null, 30);
  execute 'reset role';
  return r;
end $$;
select pg_temp.expect('찐팬 tab: nine kinds and old hearts, most stamps first',
  (select string_agg(replace(x ->> 'nickname', 'tf_', ''), ',' order by o) from jsonb_array_elements(pg_temp.list('jjinfans') -> 'items') with ordinality t(x, o)), 'hearted,both,nine');
select pg_temp.expect('date line only for true fans',
  (select string_agg(replace(x ->> 'nickname', 'tf_', ''), ',' order by x ->> 'nickname') from jsonb_array_elements(pg_temp.list('members') -> 'items') x where x ->> 'first_jjinfan_at' is not null), 'both,hearted,nine');

-- Tier gate (policy 4): 200 stamps are Gold 2 for a true fan; without it Silver 2.
select public.activate_reward_policy(4, transaction_timestamp(), id, 'true fan fixture v4') from fx where tag = 'admin';
select pg_temp.expect('gate ' || w.tag, (select public.get_fan_passport_stage(f.id, c.id) ->> 'stageKey' from fx f, fx c where f.tag = w.tag and c.tag = 'creator'), w.want)
  from (values ('hearted', 'gold-2'), ('eight', 'silver-2')) w(tag, want);
select pg_temp.expect('eight kinds need one more kind', (select public.passport_stamp_stage_progress(f.id, c.id) ->> 'remaining' from fx f, fx c where f.tag = 'eight' and c.tag = 'creator'), '1');

-- Home ranking build: the creator head counts and each fan's number of creators.
select public.refresh_home_rankings(clock_timestamp()) is not null as built;
create function pg_temp.row_of(p_kind text, p_subject uuid) returns public.home_ranking_daily language sql as $$
  select * from public.home_ranking_daily where kind = p_kind and subject_id = p_subject and day = (clock_timestamp() at time zone 'Asia/Seoul')::date $$;
select pg_temp.expect('creator 찐팬 list: head count and hearts', (select r.score || '/' || r.hearts from fx c, lateral pg_temp.row_of('creator_jjinfan', c.id) r where c.tag = 'creator'), '3/3');
select pg_temp.expect('creator likes list carries the same head count', (select r.jjinfan_count::text from fx c, lateral pg_temp.row_of('creator_like_all', c.id) r where c.tag = 'creator'), '3');
select pg_temp.expect('creator heart list keeps the heart amount', (select r.score::text from fx c, lateral pg_temp.row_of('creator_hearts', c.id) r where c.tag = 'creator'), '3');
select pg_temp.expect('stamp board fan counts ' || w.tag, (select r.jjinfan_count::text from fx f, lateral pg_temp.row_of('fan_stamp_all', f.id) r where f.tag = w.tag), w.want)
  from (values ('nine', '1'), ('hearted', '1'), ('eight', '0')) w(tag, want);
select pg_temp.expect('heart board holds heart holders only',
  (select string_agg(f.tag, ',' order by f.tag) from public.home_ranking_daily d join fx f on f.id = d.subject_id where d.kind = 'fan_hearts' and d.score > 0), 'both,hearted');
rollback;
