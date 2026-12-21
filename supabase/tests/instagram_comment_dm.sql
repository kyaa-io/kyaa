-- Run through scripts/verify-instagram-comment-dm-local-db.mjs on a disposable database.
begin;
insert into public.instagram_dm_accounts(ig_user_id, ig_scoped_id, username, token_ciphertext, token_issued_at, token_expires_at, authorization_started_at)
values ('17', '9', 'sallylab_official', 'sealed', now(), now() + interval '60 days', now() - interval '1 minute'),
       ('18', '8', 'other', 'sealed', now(), now() + interval '60 days', now() - interval '1 minute');

-- Default settings of a newly connected account.
do $$ begin
  assert (select keyword = '오늘정보' and target_url = 'https://kyaa.io/' and utm_campaign = 'ig_comment_dm' and enabled from public.instagram_dm_accounts where ig_user_id = '17');
end $$;

-- Duplicate delivery of one comment leaves one row (the repository upserts with ignore-duplicates).
insert into public.instagram_comment_dms(comment_id, ig_user_id, comment_at) values ('100', '17', now()) on conflict (comment_id) do nothing;
insert into public.instagram_comment_dms(comment_id, ig_user_id, comment_at) values ('100', '17', now()) on conflict (comment_id) do nothing;
do $$ begin assert (select count(*) = 1 from public.instagram_comment_dms); end $$;

-- A claim hands the row out once; a second claim while leased gets nothing.
do $$ begin
  assert (select count(*) = 1 and bool_and(status = 'sending' and attempts = 1 and lease_until > now() + interval '160 seconds') from public.instagram_dm_claim(20, 750));
  assert (select count(*) = 0 from public.instagram_dm_claim(20, 750));
end $$;
-- An abandoned lease is handed out again.
update public.instagram_comment_dms set lease_until = now() - interval '1 second' where comment_id = '100';
do $$ begin assert (select count(*) = 1 and bool_and(attempts = 2) from public.instagram_dm_claim(20, 750)); end $$;

-- Seven days: older comments are skipped, never handed out.
insert into public.instagram_comment_dms(comment_id, ig_user_id, comment_at) values ('200', '17', now() - interval '7 days 1 second'), ('201', '17', now() - interval '6 days 23 hours');
do $$ begin
  assert (select array_agg(comment_id) = array['201'] from public.instagram_dm_claim(20, 750));
  assert (select status = 'skipped' and reason = 'comment_expired' from public.instagram_comment_dms where comment_id = '200');
end $$;

-- Hourly cap per account: 2 attempts already used on 17, so a cap of 3 leaves one. The other account is unaffected.
insert into public.instagram_comment_dms(comment_id, ig_user_id, comment_at) values ('300', '17', now()), ('301', '17', now()), ('400', '18', now()), ('401', '18', now());
do $$ begin
  assert (select count(*) filter (where ig_user_id = '17') = 1 and count(*) filter (where ig_user_id = '18') = 2 from public.instagram_dm_claim(20, 3));
  assert (select count(*) = 0 from public.instagram_dm_claim(20, 3));
  assert (select count(*) = 1 from public.instagram_comment_dms where status = 'pending');
end $$;
-- The window rolls: attempts older than an hour free the allowance.
update public.instagram_comment_dms set attempted_at = now() - interval '61 minutes' where attempted_at is not null;
update public.instagram_comment_dms set status = 'sent', finished_at = now() where status = 'sending';
do $$ begin assert (select count(*) = 1 from public.instagram_dm_claim(20, 3)); end $$;

-- A scheduled retry waits, and a disabled account is not sent.
update public.instagram_comment_dms set status = 'pending', next_attempt_at = now() + interval '5 minutes' where status = 'sending';
do $$ begin assert (select count(*) = 0 from public.instagram_dm_claim(20, 750)); end $$;
update public.instagram_comment_dms set next_attempt_at = now() where status = 'pending';
update public.instagram_dm_accounts set enabled = false;
do $$ begin assert (select count(*) = 0 from public.instagram_dm_claim(20, 750)); end $$;

-- Finished rows are removed after 30 days.
update public.instagram_comment_dms set finished_at = now() - interval '31 days' where comment_id = '100';
do $$ begin
  perform public.instagram_dm_claim(20, 750);
  assert not exists (select 1 from public.instagram_comment_dms where comment_id = '100');
end $$;

-- Settings reject what Meta would refuse.
do $$ begin
  begin update public.instagram_dm_accounts set button_label = repeat('가', 21) where ig_user_id = '17'; raise exception 'accepted'; exception when check_violation then null; end;
  begin update public.instagram_dm_accounts set target_url = 'http://kyaa.io/' where ig_user_id = '17'; raise exception 'accepted'; exception when check_violation then null; end;
  begin update public.instagram_dm_accounts set keyword = '   ' where ig_user_id = '17'; raise exception 'accepted'; exception when check_violation then null; end;
end $$;

-- Meta's signed deletion (app-scoped id) erases the account and its queue; an older request does not.
-- It keeps what the earlier definition did: pending owner flows of that subject go, and a revocation never expires sooner.
insert into public.app_users values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', 'did:dm:1', 'dm1@example.invalid', 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', 'did:dm:2', 'dm2@example.invalid', 'active');
insert into public.instagram_owner_flows(secret_hash, actor_app_user_id, browser_hash, stage, locale, authorization_started_at, payload, expires_at)
values (repeat('1', 64), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', repeat('2', 64), 'exchanging', 'ko', now() - interval '1 minute', '{"identity":{"id":"9"}}', now() + interval '10 minutes'),
       (repeat('3', 64), 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', repeat('4', 64), 'exchanging', 'ko', now() - interval '1 minute', '{"identity":{"id":"8"}}', now() + interval '10 minutes');
do $$ begin
  perform public.instagram_delete_subject('9', now() - interval '1 day', repeat('a', 64));
  assert exists (select 1 from public.instagram_dm_accounts where ig_user_id = '17');
  assert (select count(*) = 2 from public.instagram_owner_flows), 'an older request removed an owner flow';
  update public.instagram_revocations set expires_at = now() + interval '10 days';
  perform public.instagram_delete_subject('9', now(), repeat('b', 64));
  assert not exists (select 1 from public.instagram_dm_accounts where ig_user_id = '17');
  assert not exists (select 1 from public.instagram_comment_dms where ig_user_id = '17');
  assert exists (select 1 from public.instagram_dm_accounts where ig_user_id = '18');
  assert (select array_agg(payload->'identity'->>'id') = array['8'] from public.instagram_owner_flows), 'owner flow of the deleted subject was kept';
  assert (select expires_at > now() + interval '9 days' from public.instagram_revocations), 'revocation expiry was shortened';
end $$;

-- Browser roles see nothing and cannot claim.
do $$ begin
  assert not has_table_privilege('anon', 'public.instagram_dm_accounts', 'select');
  assert not has_table_privilege('authenticated', 'public.instagram_comment_dms', 'select');
  assert not has_function_privilege('anon', 'public.instagram_dm_claim(integer,integer)', 'execute');
  assert has_function_privilege('service_role', 'public.instagram_dm_claim(integer,integer)', 'execute');
end $$;
set local role service_role;
do $$ begin
  insert into public.instagram_comment_dms(comment_id, ig_user_id, comment_at) values ('500', '18', now());
  update public.instagram_dm_accounts set enabled = true where ig_user_id = '18';
  assert (select count(*) >= 1 from public.instagram_dm_claim(20, 750));
end $$;
reset role;
rollback;
