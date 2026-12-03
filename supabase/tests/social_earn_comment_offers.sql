-- FB-1204-COMMENT-LIKE-MILEAGE (20270119973100): read_social_earn_comment_offers offers a comment heart or a reply exactly when
-- record_social_earn would pay it: first heart, replay, today's 20, own comment, no passport, reply once per parent, top level only.
-- Local or disposable database only (loopback or Unix socket); everything rolls back. Needs a published creator with at least two
-- payable passport holders and one payable member without that passport (the local seed has them).
do $$ begin if inet_server_addr() is not null and not inet_server_addr() << '127.0.0.0/8'::inet then
  raise exception 'Local database required'; end if; end $$;
begin;
create function pg_temp.assert(ok boolean, label text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'COMMENT_OFFERS_TEST: %', label; end if; end $$;
create function pg_temp.offered(p_actor uuid, p_ids uuid[], p_kind text, p_id uuid) returns boolean language sql as $$
  select public.read_social_earn_comment_offers(p_actor, p_ids) -> p_kind ? p_id::text $$;

do $$
declare
  creator uuid; a uuid; b uuid; outsider uuid; post uuid; ids uuid[] := '{}'; id uuid; child uuid; r jsonb; i integer; o jsonb;
begin
  select c.id into creator from public.celebrities c where c.status = 'published' and c.archived_at is null
    and (select count(*) from public.fan_passports fp where fp.celebrity_id = c.id and public.dukjil_b3_payable(fp.app_user_id)) >= 2
    order by c.created_at limit 1;
  perform pg_temp.assert(creator is not null, 'fixture creator');
  select fp.app_user_id into a from public.fan_passports fp where fp.celebrity_id = creator and public.dukjil_b3_payable(fp.app_user_id)
    and not exists(select 1 from public.dukjil_action_log l where l.app_user_id = fp.app_user_id and l.action_key in ('comment_like', 'comment_reply'))
    order by fp.app_user_id limit 1;
  select fp.app_user_id into b from public.fan_passports fp where fp.celebrity_id = creator and fp.app_user_id <> a order by fp.app_user_id limit 1;
  select u.id into outsider from public.app_users u where public.dukjil_b3_payable(u.id)
    and not exists(select 1 from public.fan_passports fp where fp.app_user_id = u.id and fp.celebrity_id = creator) order by u.id limit 1;
  perform pg_temp.assert(a is not null and b is not null and outsider is not null, 'fixture members');

  set local session_replication_role = replica;
  insert into public.fan_posts(celebrity_id, app_user_id, body, idempotency_key, create_request_hash)
    values (creator, b, 'comment offers fixture post', extensions.gen_random_uuid(), repeat('0', 64)) returning fan_posts.id into post;
  for i in 1..21 loop
    insert into public.fan_post_comments(post_id, app_user_id, body, idempotency_key)
      values (post, b, 'fixture comment ' || i, extensions.gen_random_uuid()) returning fan_post_comments.id into id;
    ids := ids || id;
  end loop;
  insert into public.fan_post_comments(post_id, parent_id, app_user_id, body, idempotency_key)
    values (post, ids[2], b, 'fixture reply under 2', extensions.gen_random_uuid()) returning fan_post_comments.id into child;
  set local session_replication_role = origin;

  -- Before anything: every comment of someone else offers a heart; only top-level ones offer a reply.
  o := public.read_social_earn_comment_offers(a, ids[1:3] || child);
  perform pg_temp.assert(jsonb_array_length(o -> 'like') = 4, 'four hearts offered');
  perform pg_temp.assert(jsonb_array_length(o -> 'reply') = 3 and not (o -> 'reply' ? child::text), 'replies on top level only');
  -- Own comments, a member without the page's passport, no actor or no ids: nothing.
  perform pg_temp.assert(public.read_social_earn_comment_offers(b, ids[1:3]) = '{"like": [], "reply": []}'::jsonb, 'own comments');
  perform pg_temp.assert(public.read_social_earn_comment_offers(outsider, ids[1:3]) = '{"like": [], "reply": []}'::jsonb, 'no passport');
  perform pg_temp.assert(public.read_social_earn_comment_offers(null, ids[1:3]) = '{"like": [], "reply": []}'::jsonb, 'no actor');
  perform pg_temp.assert(public.read_social_earn_comment_offers(a, '{}') = '{"like": [], "reply": []}'::jsonb, 'no ids');
  begin
    perform public.read_social_earn_comment_offers(a, array(select extensions.gen_random_uuid() from generate_series(1, 51)));
    raise exception 'COMMENT_OFFERS_TEST: 51 ids accepted';
  exception when raise_exception then
    if sqlerrm not like '%GROUP_WALLET_INVALID%' then raise; end if;
  end;

  -- Offered exactly when paid: each heart is offered, pays 1, then is no longer offered (a replay pays nothing).
  set local session_replication_role = replica;
  for i in 1..21 loop
    insert into public.mobile_content_comment_reactions(target_type, target_id, app_user_id, emoji) values ('fan_post_comment', ids[i], a, '❤');
  end loop;
  set local session_replication_role = origin;
  for i in 1..21 loop
    perform pg_temp.assert(pg_temp.offered(a, ids, 'like', ids[i]) = (i <= 20), 'heart ' || i || ' offered before');
    r := public.record_social_earn(a, 'comment_like', ids[i]);
    perform pg_temp.assert(((r ->> 'points')::integer = 1) = (i <= 20), 'heart ' || i || ' paid as offered');
    perform pg_temp.assert(not pg_temp.offered(a, ids, 'like', ids[i]), 'heart ' || i || ' not offered after');
  end loop;
  perform pg_temp.assert((r ->> 'capped')::boolean, '21st heart capped');
  r := public.record_social_earn(a, 'comment_like', ids[1]);
  perform pg_temp.assert((r ->> 'replayed')::boolean and jsonb_array_length(public.read_social_earn_comment_offers(a, ids) -> 'like') = 0, 'replay and limit');

  -- Replies: offered under a parent until one reply under it is paid.
  perform pg_temp.assert(pg_temp.offered(a, ids, 'reply', ids[3]), 'reply offered before');
  set local session_replication_role = replica;
  insert into public.fan_post_comments(post_id, parent_id, app_user_id, body, idempotency_key)
    values (post, ids[3], a, 'a reply', extensions.gen_random_uuid()) returning fan_post_comments.id into id;
  set local session_replication_role = origin;
  r := public.record_social_earn(a, 'comment_reply', id);
  perform pg_temp.assert((r ->> 'points')::integer = 1, 'reply paid');
  perform pg_temp.assert(not pg_temp.offered(a, ids, 'reply', ids[3]) and pg_temp.offered(a, ids, 'reply', ids[4]), 'reply offered once per parent');

  -- Read only: no row for b, the outsider or a beyond what record_social_earn wrote.
  perform pg_temp.assert((select count(*) from public.dukjil_action_log l where l.app_user_id = a and l.action_key in ('comment_like', 'comment_reply')) = 21,
    'only the paid rows');
end $$;
select 'COMMENT_OFFERS_TEST PASS' as result;
rollback;
