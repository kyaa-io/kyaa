-- VIEW-ROOM-EARN-1130 (20270117600100, 20270117600200): record_view_room_earn pays 1 for opening a post (once a post a day,
-- 20 a day), entering a fan page chat room (once a room a day, 10 rooms a day) and a chat message (20 a day, no empty or repeated sentence). Nothing for test
-- accounts, one's own post or page, unreadable content or an Unverified page.
-- Local or disposable database only (loopback or Unix socket); everything rolls back. Needs one published Verified creator with a
-- listed fan page and two active passport holders, and 10 more Verified creators with a fan chat room (the local seed has them).
do $$ begin if inet_server_addr() is not null and not inet_server_addr() << '127.0.0.0/8'::inet then
  raise exception 'Local database required'; end if; end $$;
begin;
create function pg_temp.assert(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'VIEW_ROOM_EARN_TEST: %', label; end if; end $$;
create function pg_temp.earn(p_actor uuid, p_action text, p_source uuid) returns text language sql as $$
  select (r ->> 'points') || ':' || coalesce(r ->> 'reason', case when (r ->> 'replayed')::boolean then 'replay' else 'paid' end)
  from public.record_view_room_earn(p_actor, p_action, p_source) r
$$;
create function pg_temp.expect(p_actor uuid, p_action text, p_source uuid, p_want text, p_label text) returns void language plpgsql as $$
declare got text := pg_temp.earn(p_actor, p_action, p_source);
begin if got is distinct from p_want then raise exception 'VIEW_ROOM_EARN_TEST: % (got %, want %)', p_label, got, p_want; end if; end $$;

do $$
declare
  creator uuid; page uuid; room uuid; fans uuid[]; a uuid; b uuid; tester uuid; outsider uuid; hobby uuid;
  posts uuid[] := '{}'; other_pages uuid[]; id uuid; own_post uuid; members_post uuid; notice uuid; members_notice uuid; short_from_notice uuid;
  plain_short uuid; home_notice uuid; draft_home_notice uuid; group_post uuid; hobby_post uuid; first_message uuid; message uuid;
  i integer; n integer; balance_before bigint; r jsonb; label text;
begin
  select c.id, g.id into creator, page from public.celebrities c join public.group_pages g on g.celebrity_id = c.id and g.kind = 'fan'
    where c.status = 'published' and c.archived_at is null and c.verification = 'verified' and g.status = 'published' and g.listed
      and c.slug <> 'kyaa-wave-fanpage'
      and not exists(select 1 from public.group_pages o where o.celebrity_id = c.id and o.status = 'hidden')
      and (select count(*) from public.fan_passports fp join public.app_users u on u.id = fp.app_user_id and u.status = 'active'
        where fp.celebrity_id = c.id and fp.business_status = 'issued' and public.dukjil_b3_payable(u.id)
          and not exists(select 1 from public.group_artist_bindings x where x.app_user_id = u.id)) >= 2
    order by c.created_at limit 1;
  perform pg_temp.assert(creator is not null, 'fixture creator');
  select array_agg(u) into fans from (select fp.app_user_id u from public.fan_passports fp join public.app_users au on au.id = fp.app_user_id and au.status = 'active'
    where fp.celebrity_id = creator and fp.business_status = 'issued' and public.dukjil_b3_payable(fp.app_user_id)
      and not exists(select 1 from public.group_artist_bindings x where x.app_user_id = fp.app_user_id)
      and not exists(select 1 from public.mobile_store_sandbox_testers t where t.app_user_id = fp.app_user_id and t.enabled)
      and not exists(select 1 from public.dukjil_action_log l where l.app_user_id = fp.app_user_id and l.action_key in ('post_view', 'room_enter', 'room_chat'))
    order by fp.app_user_id limit 2) picked;
  perform pg_temp.assert(cardinality(fans) = 2, 'fixture fans');
  a := fans[1]; b := fans[2];
  select u.id into outsider from public.app_users u where u.status = 'active' and public.dukjil_b3_payable(u.id) and u.id not in (a, b)
    and not exists(select 1 from public.fan_passports fp where fp.app_user_id = u.id and fp.celebrity_id = creator)
    and not exists(select 1 from public.group_memberships m where m.app_user_id = u.id and m.page_id = page)
    and not exists(select 1 from public.group_artist_bindings x where x.app_user_id = u.id)
    order by u.id limit 1;
  perform pg_temp.assert(outsider is not null, 'fixture outsider');

  set local session_replication_role = replica;
  -- Local seed addresses are test domains, which are never paid. a, b and the outsider get real-looking ones for this transaction.
  update public.app_users set verified_email = 'viewearn-' || app_users.id::text || '@kyaa-earn.dev' where app_users.id in (a, b, outsider);
  tester := a;
  perform pg_temp.assert(not public.signup_raffle_referral_excluded(a) and not public.signup_raffle_referral_excluded(b), 'fixture accounts are payable');

  for i in 1..22 loop
    insert into public.fan_posts(celebrity_id, app_user_id, body, idempotency_key, create_request_hash)
      values (creator, b, 'view earn fixture post ' || i, extensions.gen_random_uuid(), repeat('0', 64)) returning fan_posts.id into id;
    posts := posts || id;
  end loop;
  insert into public.fan_posts(celebrity_id, app_user_id, body, idempotency_key, create_request_hash)
    values (creator, a, 'view earn own post', extensions.gen_random_uuid(), repeat('0', 64)) returning fan_posts.id into own_post;
  insert into public.fan_posts(celebrity_id, app_user_id, body, visibility, idempotency_key, create_request_hash)
    values (creator, b, 'view earn members post', 'members', extensions.gen_random_uuid(), repeat('0', 64)) returning fan_posts.id into members_post;
  insert into public.celebrity_notices(celebrity_id, slug, publication_status, published_at, ever_published_at, visibility)
    values (creator, 'view-earn-notice', 'published', now(), now(), 'public') returning celebrity_notices.id into notice;
  insert into public.celebrity_notices(celebrity_id, slug, publication_status, published_at, ever_published_at, visibility)
    values (creator, 'view-earn-members', 'published', now(), now(), 'members') returning celebrity_notices.id into members_notice;
  insert into public.celebrity_notice_localizations(notice_id, locale, title, body_json)
    select x, 'ko', 'view earn', '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"body"}]}]}'::jsonb
    from unnest(array[notice, members_notice]) x;
  insert into public.home_shortform(celebrity_id, video_id, title, href, published_at, platform, source_notice_id)
    values (creator, '900000000000000001', 'short from notice', 'https://www.tiktok.com/@kyaa/video/900000000000000001', now(), 'tiktok', notice)
    returning home_shortform.id into short_from_notice;
  insert into public.home_shortform(celebrity_id, video_id, title, href, published_at)
    values (creator, 'viewearn001', 'plain short', 'https://www.youtube.com/watch?v=viewearn001', now()) returning home_shortform.id into plain_short;
  insert into public.home_notices(slug, category, publication_status, published_at, ever_published_at)
    values ('view-earn-home', 'guide', 'published', now(), now()) returning home_notices.id into home_notice;
  insert into public.home_notices(slug, category) values ('view-earn-home-draft', 'guide') returning home_notices.id into draft_home_notice;
  insert into public.group_posts(page_id, author_id, title, body, visibility, anonymous)
    values (page, b, 'view earn', 'group post', 'public', false) returning group_posts.id into group_post;
  insert into public.group_pages(kind, name) values ('hobby', 'view earn hobby') returning group_pages.id into hobby;
  insert into public.group_posts(page_id, author_id, title, body, visibility, anonymous)
    values (hobby, b, 'view earn', 'hobby post', 'public', false) returning group_posts.id into hobby_post;
  set local session_replication_role = origin;

  balance_before := public.group_wallet_balance(a, 'fan_point');

  -- Post views: every source, once a post a day.
  perform pg_temp.expect(a, 'view_fan_post', posts[1], '1:paid', 'fan post pays');
  perform pg_temp.expect(a, 'view_fan_post', posts[1], '1:replay', 'same post the same day replays');
  perform pg_temp.expect(a, 'view_notice', notice, '1:paid', 'creator notice pays');
  perform pg_temp.expect(a, 'view_short', short_from_notice, '1:replay', 'a short made from that notice is the same post');
  perform pg_temp.expect(a, 'view_short', plain_short, '1:paid', 'plain short pays');
  perform pg_temp.expect(a, 'view_home_notice', home_notice, '1:paid', 'home notice pays');
  perform pg_temp.expect(a, 'view_group_post', group_post, '1:paid', 'group post pays');
  perform pg_temp.assert(public.group_wallet_balance(a, 'fan_point') = balance_before + 5, 'five posts add 5');

  -- Refusals write nothing.
  select count(*) into n from public.dukjil_action_log l where l.app_user_id in (a, b, outsider);
  perform pg_temp.expect(a, 'view_fan_post', own_post, '0:SELF_ACTION', 'own post');
  perform pg_temp.expect(b, 'view_group_post', group_post, '0:SELF_ACTION', 'own group post');
  perform pg_temp.expect(outsider, 'view_fan_post', members_post, '0:EARN_NOT_FOUND', 'members post without a passport');
  perform pg_temp.expect(outsider, 'view_notice', members_notice, '0:EARN_NOT_FOUND', 'members notice without a passport');
  perform pg_temp.expect(a, 'view_home_notice', draft_home_notice, '0:EARN_NOT_FOUND', 'draft home notice');
  perform pg_temp.expect(a, 'view_fan_post', extensions.gen_random_uuid(), '0:EARN_NOT_FOUND', 'unknown post');
  perform pg_temp.expect(a, 'view_group_post', hobby_post, '0:PAGE_UNVERIFIED', 'a page with no Verified creator');
  perform pg_temp.expect(outsider, 'room_enter', page, '0:EARN_NOT_FOUND', 'no passport, no room');
  set local session_replication_role = replica;
  update public.celebrities set verification = 'unverified' where celebrities.id = creator;
  set local session_replication_role = origin;
  perform pg_temp.expect(a, 'view_fan_post', posts[2], '0:PAGE_UNVERIFIED', 'Unverified post');
  perform pg_temp.expect(a, 'view_notice', members_notice, '0:PAGE_UNVERIFIED', 'Unverified notice');
  perform pg_temp.expect(a, 'room_enter', page, '0:PAGE_UNVERIFIED', 'Unverified room');
  set local session_replication_role = replica;
  update public.celebrities set verification = 'verified' where celebrities.id = creator;
  update public.app_users set verified_email = 'viewearn-' || app_users.id::text || '@staging.invalid' where app_users.id = tester;
  set local session_replication_role = origin;
  perform pg_temp.expect(tester, 'view_fan_post', posts[2], '0:ACCOUNT_EXCLUDED', 'test account');
  perform pg_temp.expect(tester, 'room_enter', page, '0:ACCOUNT_EXCLUDED', 'test account room');
  set local session_replication_role = replica;
  update public.app_users set verified_email = 'viewearn-' || app_users.id::text || '@kyaa-earn.dev' where app_users.id = tester;
  insert into public.admin_allowlist(email, role) select u.verified_email, 'viewer' from public.app_users u where u.id = outsider;
  set local session_replication_role = origin;
  perform pg_temp.expect(outsider, 'view_fan_post', posts[2], '0:ACCOUNT_EXCLUDED', 'admin account');
  perform pg_temp.assert((select count(*) from public.dukjil_action_log l where l.app_user_id in (a, b, outsider)) = n, 'refusals write no row');

  -- 20 a day over every post view: 5 are paid, 15 more reach the cap.
  for i in 2..16 loop perform pg_temp.expect(a, 'view_fan_post', posts[i], '1:paid', 'post ' || i); end loop;
  r := public.record_view_room_earn(a, 'view_fan_post', posts[17]);
  perform pg_temp.assert((r ->> 'points')::integer = 0 and (r ->> 'capped')::boolean and r ->> 'reason' = 'POINT_CAP', '21st view is capped');
  perform pg_temp.expect(a, 'view_fan_post', posts[1], '1:replay', 'a paid post still replays at the cap');
  perform pg_temp.assert(public.group_wallet_balance(a, 'fan_point') = balance_before + 20, 'views add exactly 20');

  -- Room entry: once a room a day, apart from the view cap.
  perform pg_temp.expect(a, 'room_enter', page, '1:paid', 'room entry pays at the view cap');
  perform pg_temp.expect(a, 'room_enter', page, '1:replay', 'second entry the same day');
  select g.id into room from public.group_rooms g where g.page_id = page and g.default_key = 'chat';

  -- 10 rooms a day: this fan gets a passport for 10 more rooms, so there are 11 in all.
  select array_agg(picked.page_id) into other_pages from (
    select g.id page_id from public.celebrities c join public.group_pages g on g.celebrity_id = c.id and g.kind = 'fan' and g.status = 'published'
      join public.group_rooms gr on gr.page_id = g.id and gr.default_key = 'chat'
      where c.id <> creator and c.status = 'published' and c.archived_at is null and c.verification = 'verified'
        and public.group_scope_visible(a, g.id)
        and not exists(select 1 from public.group_artist_bindings x join public.group_pages xg on xg.id = x.page_id
          where x.app_user_id = a and xg.celebrity_id = c.id)
      order by g.id limit 10) picked;
  perform pg_temp.assert(cardinality(other_pages) = 10, 'fixture rooms');
  set local session_replication_role = replica;
  insert into public.fan_passports(app_user_id, celebrity_id, quiz_pass_id, fan_action_outbox_id)
    select a, g.celebrity_id, extensions.gen_random_uuid(), extensions.gen_random_uuid() from public.group_pages g
    where g.id = any(other_pages) on conflict (app_user_id, celebrity_id) do nothing;
  set local session_replication_role = origin;
  for i in 1..9 loop perform pg_temp.expect(a, 'room_enter', other_pages[i], '1:paid', 'room ' || (i + 1)); end loop;
  select count(*) into n from public.dukjil_action_log l where l.app_user_id = a;
  r := public.record_view_room_earn(a, 'room_enter', other_pages[10]);
  perform pg_temp.assert((r ->> 'points')::integer = 0 and (r ->> 'capped')::boolean and r ->> 'reason' = 'POINT_CAP', '11th room is capped');
  perform pg_temp.assert((select count(*) from public.dukjil_action_log l where l.app_user_id = a) = n, 'capped room writes no row');
  perform pg_temp.expect(a, 'room_enter', page, '1:replay', 'a paid room still replays at the cap');
  perform pg_temp.assert(public.group_wallet_balance(a, 'fan_point') = balance_before + 30, 'views 20 + rooms 10');

  -- Chat: the actor's own text in the open room, a new sentence each time, 20 a day.
  set local session_replication_role = replica;
  insert into public.group_messages(room_id, author_id, body) values (room, a, 'Hello  Room') returning group_messages.id into first_message;
  set local session_replication_role = origin;
  perform pg_temp.expect(a, 'room_chat', first_message, '1:paid', 'first message pays');
  perform pg_temp.expect(a, 'room_chat', first_message, '1:replay', 'same message replays');
  perform pg_temp.expect(b, 'room_chat', first_message, '0:EARN_NOT_FOUND', 'someone else''s message');
  foreach label in array array['hello room', 'HELLOROOM', ' hello room '] loop
    set local session_replication_role = replica;
    insert into public.group_messages(room_id, author_id, body) values (room, a, label) returning group_messages.id into message;
    set local session_replication_role = origin;
    perform pg_temp.expect(a, 'room_chat', message, '0:REPEAT_TEXT', 'repeat: ' || label);
  end loop;
  set local session_replication_role = replica;
  insert into public.group_messages(room_id, author_id, body) values (room, a, E' \n\t ') returning group_messages.id into message;
  set local session_replication_role = origin;
  perform pg_temp.expect(a, 'room_chat', message, '0:EMPTY_MESSAGE', 'empty message');
  set local session_replication_role = replica;
  insert into public.group_messages(room_id, author_id, body, removed_at) values (room, a, 'removed one', now()) returning group_messages.id into message;
  set local session_replication_role = origin;
  perform pg_temp.expect(a, 'room_chat', message, '0:EARN_NOT_FOUND', 'removed message');
  for i in 2..21 loop
    set local session_replication_role = replica;
    insert into public.group_messages(room_id, author_id, body) values (room, a, 'sentence ' || i) returning group_messages.id into message;
    set local session_replication_role = origin;
    perform pg_temp.expect(a, 'room_chat', message, case when i <= 20 then '1:paid' else '0:POINT_CAP' end, 'message ' || i);
  end loop;
  perform pg_temp.assert(public.group_wallet_balance(a, 'fan_point') = balance_before + 50, 'views 20 + rooms 10 + chat 20');

  -- The room limit is per KST day: once today's entries are yesterday's, the 11th room pays.
  set local session_replication_role = replica;
  update public.dukjil_action_log l set kst_date = l.kst_date - 1,
      source_key = left(l.source_key, length(l.source_key) - 10) || (l.kst_date - 1)::text
    where l.app_user_id = a and l.action_key = 'room_enter';
  set local session_replication_role = origin;
  perform pg_temp.expect(a, 'room_enter', other_pages[10], '1:paid', 'the room limit resets the next day');

  -- The creator on their own page earns nothing from it.
  set local session_replication_role = replica;
  insert into public.group_artist_bindings(page_id, app_user_id, verified_by)
    select page, b, aa.id from public.admin_allowlist aa limit 1;
  insert into public.group_messages(room_id, author_id, body) values (room, b, 'creator says hi') returning group_messages.id into message;
  set local session_replication_role = origin;
  perform pg_temp.expect(b, 'room_enter', page, '0:SELF_ACTION', 'creator own room');
  perform pg_temp.expect(b, 'room_chat', message, '0:SELF_ACTION', 'creator chat in own room');
  perform pg_temp.expect(b, 'view_notice', notice, '0:SELF_ACTION', 'creator own notice');
  perform pg_temp.expect(b, 'view_short', plain_short, '0:SELF_ACTION', 'creator own short');

  -- Ledger rows only: no creator and no stamp, so opening posts never counts as a creator's activity.
  perform pg_temp.assert(not exists(select 1 from public.dukjil_action_log l where l.app_user_id = a
    and l.action_key in ('post_view', 'room_enter', 'room_chat') and (l.celebrity_id is not null or l.stamp_id is not null or l.points <> 1)), 'ledger only rows');
  perform pg_temp.assert((select count(*) from public.dukjil_action_log l join public.mobile_fan_economy_ledger m on m.id = l.ledger_id
    where l.app_user_id = a and l.action_key in ('post_view', 'room_enter', 'room_chat')) = 51, 'every row has its wallet entry');

  begin
    perform public.record_view_room_earn(a, 'chat', first_message);
    raise exception 'VIEW_ROOM_EARN_TEST: unknown action accepted';
  exception when raise_exception then
    if sqlerrm <> 'UNKNOWN_ACTION' then raise; end if;
  end;
  perform pg_temp.assert(not has_function_privilege('anon', 'public.record_view_room_earn(uuid,text,uuid)', 'execute')
    and not has_function_privilege('authenticated', 'public.record_view_room_earn(uuid,text,uuid)', 'execute')
    and has_function_privilege('service_role', 'public.record_view_room_earn(uuid,text,uuid)', 'execute'), 'server role only');
  raise notice 'VIEW_ROOM_EARN_TEST: PASS';
end $$;
rollback;
