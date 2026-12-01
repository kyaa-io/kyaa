-- FB-1201-PROD-WAVE3-FIX: the tier marks name exactly the records the tier leaves out and give the tier's own total.
-- Needs a database with every migration (superuser, disposable). One transaction, rolled back.
--   psql -X -v ON_ERROR_STOP=1 -d <db> -f supabase/tests/owned_stamp_tier_marks.sql
\set ON_ERROR_STOP on
\pset pager off
begin;
set local client_min_messages = notice;

create temporary table fx(tag text primary key, id uuid not null default extensions.gen_random_uuid());
insert into fx(tag) values ('c1'), ('c2'), ('c3'), ('fan'), ('other'), ('empty'),
  ('plain1'), ('plain2'), ('like'), ('reply'), ('friend'), ('revoked'), ('c2like'), ('c3like'), ('theirs');

set local session_replication_role = replica;
insert into public.celebrities(id, slug, status, image_url, published_at, roles, primary_role)
  select id, 'tier-marks-' || tag, 'published', '/x.webp', now(), '{creator}', 'creator' from fx where tag in ('c1', 'c2', 'c3');
insert into public.app_users(id, privy_user_id, verified_email)
  select id, 'did:privy:tier-marks-' || tag, tag || '-marks@example.test' from fx where tag in ('fan', 'other', 'empty');
-- The fan holds passports for c1 and c2, not for c3.
insert into public.fan_passports(app_user_id, celebrity_id, quiz_pass_id, fan_action_outbox_id, issued_at)
  select f.id, c.id, extensions.gen_random_uuid(), extensions.gen_random_uuid(), now() - interval '30 days'
    from fx f, fx c where f.tag = 'fan' and c.tag in ('c1', 'c2');
insert into public.community_stamps(id, app_user_id, celebrity_id, kind, source_key, onchain_hold_reason, onchain_held_at, issued_at, revoked_at, revoked_reason)
  select s.id, u.id, c.id, v.kind::public.community_stamp_kind, v.source_key, 'PENDING_ENQUEUE', now(), now() - interval '2 days',
         case when v.tag = 'revoked' then now() end, case when v.tag = 'revoked' then 'fixture' end
    from (values
      ('plain1', 'fan', 'c1', 'comment', 'marks:plain1'), ('plain2', 'fan', 'c1', 'reaction', 'marks:plain2'),
      ('like', 'fan', 'c1', 'reaction', 'social:comment-like:1'), ('reply', 'fan', 'c1', 'comment', 'social:comment-reply:1'),
      ('friend', 'fan', 'c1', 'social_friend', 'marks:friend'), ('revoked', 'fan', 'c1', 'reaction', 'social:comment-like:2'),
      ('c2like', 'fan', 'c2', 'reaction', 'social:comment-like:3'), ('c3like', 'fan', 'c3', 'reaction', 'social:comment-like:4'),
      ('theirs', 'other', 'c1', 'reaction', 'social:comment-like:5')
    ) v(tag, fan, creator, kind, source_key)
    join fx s on s.tag = v.tag join fx u on u.tag = v.fan join fx c on c.tag = v.creator;
set local session_replication_role = origin;

create function pg_temp.expect(p_what text, p_got text, p_want text) returns void language plpgsql as $$
begin
  if p_got is distinct from p_want then raise exception 'FAIL %: got %, want %', p_what, p_got, p_want; end if;
  raise notice 'PASS %: %', p_what, p_got;
end $$;
create function pg_temp.tags(p_answer jsonb) returns text language sql as $$
  select coalesce(string_agg(f.tag, ',' order by f.tag), '') from jsonb_array_elements_text(p_answer -> 'excludedIds') e join fx f on f.id = e::uuid $$;
create function pg_temp.counted(p_answer jsonb) returns text language sql as $$
  select coalesce(string_agg(c.key || '=' || c.value, ',' order by c.key), '') from jsonb_each_text(p_answer -> 'counted') c $$;
create temporary table answer on commit drop as
  select public.read_owned_stamp_tier_marks(id) as everything, public.read_owned_stamp_tier_marks(id, 'tier-marks-c1') as c1 from fx where tag = 'fan';

select pg_temp.expect('left out: social sources and social kinds, not revoked, own only', pg_temp.tags(everything), 'c2like,c3like,friend,like,reply') from answer;
select pg_temp.expect('tier totals where a passport counts', pg_temp.counted(everything), 'tier-marks-c1=2,tier-marks-c2=0') from answer;
select pg_temp.expect('one creator', pg_temp.tags(c1) || ' / ' || pg_temp.counted(c1), 'friend,like,reply / tier-marks-c1=2') from answer;
select pg_temp.expect('total is the tier total', (select (a.c1 -> 'counted' ->> 'tier-marks-c1') from answer a),
  public.read_passport_stamp_total(f.id, c.id)::text) from fx f, fx c where f.tag = 'fan' and c.tag = 'c1';
-- The records on screen (every unrevoked stamp) minus the marked ones are the tier total.
select pg_temp.expect('records minus marks equal the total',
  ((select count(*) from public.community_stamps s where s.app_user_id = f.id and s.celebrity_id = c.id and s.revoked_at is null)
   - (select jsonb_array_length(a.c1 -> 'excludedIds') from answer a))::text, '2') from fx f, fx c where f.tag = 'fan' and c.tag = 'c1';
select pg_temp.expect('a fan without records', public.read_owned_stamp_tier_marks(id)::text, '{"counted": {}, "excludedIds": []}') from fx where tag = 'empty';
select pg_temp.expect('only the server role runs it',
  concat_ws(',', has_function_privilege('service_role', 'public.read_owned_stamp_tier_marks(uuid,text)', 'execute'),
    has_function_privilege('anon', 'public.read_owned_stamp_tier_marks(uuid,text)', 'execute'),
    has_function_privilege('authenticated', 'public.read_owned_stamp_tier_marks(uuid,text)', 'execute')), 't,f,f');
-- As the server calls it.
grant select on fx to service_role;
set local role service_role;
select pg_temp.expect('server role answer', jsonb_array_length(public.read_owned_stamp_tier_marks(id) -> 'excludedIds')::text, '5') from fx where tag = 'fan';
reset role;
-- The real answer, as the route contract fixture keeps it.
select 'ROUTE_FIXTURE ' || c1::text from answer;
rollback;
