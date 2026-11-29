-- WEB-PUSH-ENABLE-1129 (20270117400000, 20270117400100): marked ads are never pushed, one promotional push per member
-- per local day across both push queues, a raffle result and the 10-minute reminder of a reserved LIVE are outside the
-- cap, and the preview is the creator's words once.
-- Run on a disposable database after every migration:
--   BYUS_CLEAN_DB_ASSERTION_FILE=supabase/tests/web_push_digest.sql bash scripts/verify-clean-migration-chain.sh
-- Local or disposable database only (loopback or Unix socket); everything rolls back.
do $$ begin if inet_server_addr() is not null and not inet_server_addr() << '127.0.0.0/8'::inet then
  raise exception 'Local database required'; end if; end $$;
begin;
create function pg_temp.assert(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'WEB_PUSH_TEST: %', label; end if; end $$;
create function pg_temp.doc(variadic parts text[]) returns jsonb language sql as $$
  select jsonb_build_object('type', 'doc', 'content', (select jsonb_agg(jsonb_build_object('type', 'paragraph',
    'content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', p))) order by o) from unnest(parts) with ordinality u(p, o)))
$$;

-- 1. Which words count as an advertising mark.
do $$
declare t text;
begin
  foreach t in array array[
    '새 앨범 #광고', '#ad 오늘의 립', '#AD', '착장 #협찬', '#의상협찬 감사해요', '#sponsored look', '#Sponsored', '유료광고 포함 영상', '유료 광고를 포함하고 있어요',
    'Paid partnership with Brand', 'paid-partnership', '#paidpartnership', '#PaidPartnershipWithBrand', 'Sponsored by Brand', '＃광고', '#ＡＤ',
    '[광고] 신상', '(협찬) 의상', '【PR】', '[AD]', '#광고입니다', '#유료광고', '#광고협찬', '#ad입니다', '#PR', '#PPL', '#제작지원', '#広告',
    '브랜드에서 협찬 받았어요', '소정의 원고료를 지원받아 작성', '제품을 무상으로 제공받아 씁니다', '광고 포함', '#a' || chr(8203) || 'd'
  ] loop
    perform pg_temp.assert(public.web_push_has_ad_mark(t), 'should be an ad mark: ' || t);
  end loop;
  foreach t in array array[
    '오늘 공연 후기', '#advent 첫날', '#address 바뀌었어요', '#adventure', '생일 광고 걸어줘서 고마워요 #생일광고', '지하철 광고 보러 갔어요',
    '#광고없는날', '#광고판앞에서', 'I read your letters', 'AD 2000 느낌', '#prettyday', '#private', '제공해 드릴게요', '#프리뷰', ''
  ] loop
    perform pg_temp.assert(not public.web_push_has_ad_mark(t), 'should not be an ad mark: ' || t);
  end loop;
  perform pg_temp.assert(not public.web_push_has_ad_mark(null), 'null is not a mark');
end $$;

-- 2. The preview is the creator's text once, in order (lax '$.**' used to return every piece twice).
select pg_temp.assert(public.web_push_plain_text(pg_temp.doc('와주셔서 고마워요.', '다음에 또 만나요'), 60)
  = '와주셔서 고마워요. 다음에 또 만나요', 'preview repeats text');

-- Fixtures: one creator, a passport holder and a member without one. Foreign keys and triggers are off only while inserting.
-- Queue rows below carry only their kind, so the per-kind source columns are not required here (rolled back with the rest).
alter table public.fan_notifications drop constraint fan_notifications_source_shape;
set local session_replication_role = replica;
insert into public.app_users(id, privy_user_id, verified_email, preferred_locale) values
  ('aaaaaaaa-0000-4000-8000-000000000001', 'wp-holder', 'wp-holder@example.test', 'ko'),
  ('aaaaaaaa-0000-4000-8000-000000000002', 'wp-outsider', 'wp-outsider@example.test', 'ko');
insert into public.celebrities(id, slug, image_url, roles, primary_role, status, published_at)
  values ('bbbbbbbb-0000-4000-8000-000000000001', 'wp-creator', '/images/wp.png', '{creator}', 'creator', 'published', now() - interval '30 days');
insert into public.celebrity_localizations(celebrity_id, locale, name, summary, image_alt)
  values ('bbbbbbbb-0000-4000-8000-000000000001', 'ko', '소라', '시험', '시험');
insert into public.fan_passports(app_user_id, celebrity_id, quiz_pass_id, business_status, blockchain_job_id)
  values ('aaaaaaaa-0000-4000-8000-000000000001', 'bbbbbbbb-0000-4000-8000-000000000001', extensions.gen_random_uuid(), 'issued', extensions.gen_random_uuid());
insert into public.push_subscriptions(id, app_user_id, endpoint, endpoint_hash, p256dh, auth_secret) values
  ('cccccccc-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/wp-a', repeat('a', 64), repeat('p', 30), repeat('s', 12)),
  ('cccccccc-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'https://fcm.googleapis.com/fcm/send/wp-b', repeat('b', 64), repeat('p', 30), repeat('s', 12)),
  ('cccccccc-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000002', 'https://fcm.googleapis.com/fcm/send/wp-c', repeat('c', 64), repeat('p', 30), repeat('s', 12));

-- A published post and the in-app official_post row for one member, created at p_at.
create function pg_temp.post(p_slug text, p_title text, p_body jsonb, p_at timestamptz, p_member uuid default 'aaaaaaaa-0000-4000-8000-000000000001')
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  select id into v_id from public.celebrity_notices where slug = p_slug;
  if v_id is null then
    v_id := extensions.gen_random_uuid();
    insert into public.celebrity_notices(id, celebrity_id, slug, publication_status, published_at, ever_published_at)
      values (v_id, 'bbbbbbbb-0000-4000-8000-000000000001', p_slug, 'published', p_at, p_at);
    insert into public.celebrity_notice_localizations(notice_id, locale, title, body_json) values (v_id, 'ko', p_title, p_body);
  end if;
  insert into public.fan_notifications(app_user_id, kind, source_key, scheduled_for, created_at, deep_link, payload, web_only)
    values (p_member, 'official_post', 'web:official_post:' || v_id, p_at, p_at, '/my',
      jsonb_build_object('targetType', 'notice', 'targetId', v_id, 'revision', 1), true);
  return v_id;
end $$;
-- One row of the older push queue, one delivery per device.
create function pg_temp.queued(p_kind public.notification_kind, p_key text, p_devices integer default 1)
returns uuid[] language plpgsql as $$
declare v_note uuid := extensions.gen_random_uuid(); v_ids uuid[] := '{}'; v_id uuid; i integer;
begin
  insert into public.fan_notifications(id, app_user_id, kind, source_key, scheduled_for, payload)
    values (v_note, 'aaaaaaaa-0000-4000-8000-000000000001', p_kind, p_key, now(), '{}');
  for i in 1..p_devices loop
    v_id := extensions.gen_random_uuid();
    insert into public.notification_delivery_outbox(id, notification_id, subscription_id, status, available_at, lease_owner, lease_expires_at)
      values (v_id, v_note, ('cccccccc-0000-4000-8000-00000000000' || i)::uuid, 'processing', now(), 'wp-test', now() + interval '1 hour');
    v_ids := v_ids || v_id;
  end loop;
  return v_ids;
end $$;
create function pg_temp.claim(p_at timestamptz) returns jsonb language sql as $$
  select public.claim_web_push_digests('wp-test', 10, 600, p_at)
$$;
-- Noon in Korea on day N counted from a fixed day.
create function pg_temp.kst(p_day integer, p_time time default '12:00') returns timestamptz language sql as $$
  select ((date '2027-03-01' + p_day) + p_time) at time zone 'Asia/Seoul'
$$;

select public.web_push_record_consent('aaaaaaaa-0000-4000-8000-000000000001', 'Asia/Seoul', 'raffle');
select public.web_push_record_consent('aaaaaaaa-0000-4000-8000-000000000002', 'Asia/Seoul', 'raffle');
update public.web_push_consents set post_cursor = pg_temp.kst(0, '00:00');
-- The recipient test: a member without the passport, with consent, a device and a forged official_post row.
select pg_temp.post('wp-plain-0', '보유자 글', pg_temp.doc('안녕하세요'), pg_temp.kst(0, '09:00'));
select pg_temp.post('wp-plain-0', '보유자 글', pg_temp.doc('안녕하세요'), pg_temp.kst(0, '09:00'), 'aaaaaaaa-0000-4000-8000-000000000002');

-- 3. Only marked ads: nothing is sent, no slot is used, and the cursor moves past them.
delete from public.fan_notifications where app_user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
select pg_temp.post('wp-ad-title', '#광고 새 립 후기', pg_temp.doc('정말 좋아요'), pg_temp.kst(0, '09:01'));
-- The mark sits far past the 60-character preview.
select pg_temp.post('wp-ad-tail', '오늘의 기록', pg_temp.doc(repeat('좋은 하루였어요 ', 20), '#sponsored'), pg_temp.kst(0, '09:02'));
-- One hashtag cut into two text pieces by a bold mark.
select pg_temp.post('wp-ad-split', '데일리', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"오늘 착장 #협"},{"type":"text","text":"찬","marks":[{"type":"bold"}]}]}]}', pg_temp.kst(0, '09:03'));
-- Only the English version carries the mark.
do $$ declare v uuid; begin
  v := pg_temp.post('wp-ad-english', '새 소식', pg_temp.doc('읽어 주세요'), pg_temp.kst(0, '09:04'));
  insert into public.celebrity_notice_localizations(notice_id, locale, title, body_json) values (v, 'en', 'News', pg_temp.doc('Paid partnership with Brand'));
end $$;
set local session_replication_role = origin;

select pg_temp.assert(public.fan_web_content_visible('aaaaaaaa-0000-4000-8000-000000000001', 'notice', (select id from public.celebrity_notices where slug = 'wp-ad-title')), 'fixture notice is visible');
select pg_temp.assert(pg_temp.claim(pg_temp.kst(0)) = '[]'::jsonb, 'ad-only posts were pushed, or a non-holder got a push');
select pg_temp.assert(not exists (select 1 from public.web_push_daily_slots), 'ads used a slot');
select pg_temp.assert((select post_cursor from public.web_push_consents where app_user_id = 'aaaaaaaa-0000-4000-8000-000000000001') = pg_temp.kst(0, '09:04'), 'cursor did not pass the ads');
select pg_temp.assert(public.fan_web_content_visible('aaaaaaaa-0000-4000-8000-000000000002', 'notice', (select id from public.celebrity_notices where slug = 'wp-plain-0')), 'the outsider can read the public post, so the passport check is what stopped the push');

-- 4. An ad between ordinary posts is left out of the count and the preview.
set local session_replication_role = replica;
select pg_temp.post('wp-ad-first', '#ad 먼저 올린 광고', pg_temp.doc('광고 본문'), pg_temp.kst(1, '09:00'));
select pg_temp.post('wp-day1', '오늘 공연 후기', pg_temp.doc('와주셔서 고마워요.', '다음에 또 만나요'), pg_temp.kst(1, '09:10'));
set local session_replication_role = origin;
create temp table wp_first on commit drop as select pg_temp.claim(pg_temp.kst(1)) as r;
select pg_temp.assert(jsonb_array_length(r) = 1 and r -> 0 ->> 'postCount' = '1' and r -> 0 ->> 'postTitle' = '오늘 공연 후기'
  and r -> 0 ->> 'postSnippet' = '와주셔서 고마워요. 다음에 또 만나요' and r -> 0 ->> 'creatorName' = '소라', 'ad left in the bundle: ' || r::text) from wp_first;

-- 5. Shared cap, digest first: the day-before LIVE push of the same day is capped; a win notice and the 10-minute
-- reminder of a reserved LIVE are not.
select pg_temp.assert(public.finish_web_push_digest((select (r -> 0 ->> 'digestId')::uuid from wp_first), 'wp-test', true), 'finish');
create temp table wp_q(key text, ids uuid[]) on commit drop;
set local session_replication_role = replica;
insert into wp_q values ('live', pg_temp.queued('live_24h', 'wp:live:1', 2)), ('won', pg_temp.queued('benefit_won', 'wp:won:1')),
  ('benefit', pg_temp.queued('benefit_available', 'wp:benefit:1')), ('soon', pg_temp.queued('live_10m', 'wp:soon:1'));
set local session_replication_role = origin;
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'live'), pg_temp.kst(1, '13:00')) = 'capped', 'LIVE after a post digest');
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'benefit'), pg_temp.kst(1, '13:00')) = 'capped', 'benefit news after a post digest');
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'won'), pg_temp.kst(1, '13:00')) = 'allowed', 'a win notice is outside the cap');
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'soon'), pg_temp.kst(1, '13:00')) = 'allowed', 'the 10-minute reminder is outside the cap');

-- 6. Shared cap, older queue first: both devices of the LIVE push go, other promotion is capped, posts wait, a result still goes.
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'live'), pg_temp.kst(2)) = 'allowed', 'first LIVE of the day');
select pg_temp.assert(public.web_push_take_daily_slot((select ids[2] from wp_q where key = 'live'), pg_temp.kst(2)) = 'allowed', 'second device of the same notice');
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'benefit'), pg_temp.kst(2, '12:01')) = 'capped', 'second promotion of the day');
set local session_replication_role = replica;
select pg_temp.post('wp-day2', '내일 만나요', pg_temp.doc('기다려요'), pg_temp.kst(2, '09:00'));
set local session_replication_role = origin;
select pg_temp.assert(pg_temp.claim(pg_temp.kst(2, '12:02')) = '[]'::jsonb, 'post digest after the LIVE push');
select pg_temp.assert((select post_cursor from public.web_push_consents where app_user_id = 'aaaaaaaa-0000-4000-8000-000000000001') < pg_temp.kst(2, '09:00'), 'waiting post was skipped');
set local session_replication_role = replica;
insert into public.signup_raffle_entries(app_user_id) values ('aaaaaaaa-0000-4000-8000-000000000001');
insert into public.signup_raffle_draws(event_id, seed, seed_sha256, closes_at, drawn_at, drawn_by_app_user_id, drawn_by_allowlist_id, candidates, winners)
  values ('wp-event-1', repeat('a', 64), repeat('b', 64), pg_temp.kst(2, '11:00'), pg_temp.kst(2, '12:03'), 'aaaaaaaa-0000-4000-8000-000000000001', extensions.gen_random_uuid(), '[]', '[1]');
set local session_replication_role = origin;
create temp table wp_result on commit drop as select pg_temp.claim(pg_temp.kst(2, '12:05')) as r;
select pg_temp.assert(jsonb_array_length(r) = 1 and (r -> 0 ->> 'raffleResult')::boolean and r -> 0 ->> 'postCount' = '0', 'result alone on a used slot: ' || r::text) from wp_result;
select public.finish_web_push_digest((select (r -> 0 ->> 'digestId')::uuid from wp_result), 'wp-test', true);
-- The next day the waiting post goes out.
create temp table wp_next on commit drop as select pg_temp.claim(pg_temp.kst(3, '08:30')) as r;
select pg_temp.assert(jsonb_array_length(r) = 1 and r -> 0 ->> 'postTitle' = '내일 만나요', 'waiting post next day: ' || r::text) from wp_next;

-- 7. A failed digest hands the slot back.
select public.finish_web_push_digest((select (r -> 0 ->> 'digestId')::uuid from wp_next), 'wp-test', false, 'PUSH_REJECTED');
select pg_temp.assert(not exists (select 1 from public.web_push_daily_slots where local_date = date '2027-03-04'), 'failed digest kept the slot');

-- 8. A result sent alone leaves the slot free.
set local session_replication_role = replica;
insert into public.signup_raffle_draws(event_id, seed, seed_sha256, closes_at, drawn_at, drawn_by_app_user_id, drawn_by_allowlist_id, candidates, winners)
  values ('wp-event-2', repeat('c', 64), repeat('d', 64), pg_temp.kst(9, '10:00'), pg_temp.kst(9, '11:00'), 'aaaaaaaa-0000-4000-8000-000000000001', extensions.gen_random_uuid(), '[]', '[1]');
set local session_replication_role = origin;
select pg_temp.assert(jsonb_array_length(pg_temp.claim(pg_temp.kst(9))) = 1, 'second result');
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'benefit'), pg_temp.kst(9, '12:10')) = 'allowed', 'a result alone used the slot');

-- The 10-minute reminder leaves a free day free, so the day's one promotional push still goes after it.
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'soon'), pg_temp.kst(12)) = 'allowed', '10-minute reminder on a free day');
select pg_temp.assert(not exists (select 1 from public.web_push_daily_slots where local_date = date '2027-03-13'), 'the 10-minute reminder used the slot');
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'benefit'), pg_temp.kst(12, '12:01')) = 'allowed', 'promotion after the 10-minute reminder');

-- 9. Release: kept while another device has it or is sending it, given back when no device got it.
select public.web_push_release_daily_slot((select ids[1] from wp_q where key = 'live'));
select pg_temp.assert(exists (select 1 from public.web_push_daily_slots where local_date = date '2027-03-03'), 'released while the other device was sending');
update public.notification_delivery_outbox set status = 'failed', lease_owner = null, lease_expires_at = null where id = (select ids[1] from wp_q where key = 'live');
select public.web_push_release_daily_slot((select ids[2] from wp_q where key = 'live'));
select pg_temp.assert(not exists (select 1 from public.web_push_daily_slots where local_date = date '2027-03-03'), 'slot not given back');

-- 10. Quiet hours 22:00-08:00 in the member's time zone for promotion; a win notice and the 10-minute reminder are not held.
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'benefit'), pg_temp.kst(20, '22:00')) = 'quiet', '22:00');
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'benefit'), pg_temp.kst(20, '07:59')) = 'quiet', '07:59');
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'won'), pg_temp.kst(20, '23:00')) = 'allowed', 'win notice at night');
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'soon'), pg_temp.kst(20, '23:00')) = 'allowed', '10-minute reminder at night');
update public.web_push_consents set time_zone = 'America/New_York' where app_user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'benefit'), pg_temp.kst(21, '12:00')) = 'quiet', 'noon in Korea is night in New York');
-- No stored time zone (subscribed before this feature): Korea time.
delete from public.web_push_consents where app_user_id = 'aaaaaaaa-0000-4000-8000-000000000001';
select pg_temp.assert(public.web_push_take_daily_slot((select ids[1] from wp_q where key = 'benefit'), pg_temp.kst(22, '12:00')) = 'allowed', 'Korea time fallback');

-- 11. Only the server role may ask.
select pg_temp.assert(not has_function_privilege('authenticated', 'public.web_push_take_daily_slot(uuid,timestamptz)', 'execute')
  and not has_function_privilege('anon', 'public.web_push_release_daily_slot(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.web_push_take_daily_slot(uuid,timestamptz)', 'execute')
  and not has_table_privilege('authenticated', 'public.web_push_daily_slots', 'select'), 'grants');

select 'WEB_PUSH_DIGEST_TEST_PASS' as result;
rollback;
