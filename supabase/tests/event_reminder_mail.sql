-- RETAIN-D1-MAIL-1128: who gets the reminder, when, how many, and when the campaign stops itself.
-- Runs on a database with every migration applied; everything is rolled back.
-- SES feedback goes through record_ses_email_event, the function the feedback Lambda calls.
begin;

create function pg_temp.member(p_name text, p_consent boolean default true, p_zone text default null,
  p_locale text default 'en', p_entered timestamptz default '2026-11-27T03:00:00Z') returns uuid
language plpgsql as $$
declare u uuid := extensions.gen_random_uuid(); address text := p_name || '@reminder-fixture.kyaa.io';
begin
  insert into public.app_users(id, privy_user_id, verified_email, preferred_locale) values (u, 'did:privy:' || u, address, p_locale);
  insert into public.fan_notification_channels(app_user_id, kind, status, destination_fingerprint, destination_label, verified_at)
    values (u, 'email', 'eligible', public.email_destination_fingerprint(address), 'fixture', now());
  insert into public.notification_preferences(app_user_id, marketing_notifications, reminder_time_zone)
    values (u, p_consent, p_zone);
  if p_entered is not null then
    insert into public.signup_raffle_entries(app_user_id, entered_at) values (u, p_entered);
  end if;
  return u;
end $$;

create function pg_temp.check_in(p_user uuid, p_at timestamptz) returns void language plpgsql as $$
begin
  -- A check-in row only; its passport, stamp and ledger rows do not matter to the reminder.
  set local session_replication_role = replica;
  insert into public.group_creator_attendance(app_user_id, celebrity_id, attendance_date, streak, points, stamp_id, ledger_id,
      request_key, policy_version, created_at)
    values (p_user, extensions.gen_random_uuid(), (p_at at time zone 'Asia/Seoul')::date, 1, 1, extensions.gen_random_uuid(),
      extensions.gen_random_uuid(), extensions.gen_random_uuid(), 1, p_at);
  set local session_replication_role = origin;
end $$;

create function pg_temp.feedback(p_send uuid, p_type text, p_bounce text default null) returns void language plpgsql as $$
begin
  perform public.record_ses_email_event(jsonb_strip_nulls(jsonb_build_object(
    'sns_message_id', 'fixture-' || extensions.gen_random_uuid(), 'event_type', p_type,
    'ses_message_id', (select provider_message_id from public.event_reminder_sends where id = p_send),
    'occurred_at', now(), 'recipients', jsonb_build_array('someone@reminder-fixture.kyaa.io'), 'bounce_type', p_bounce)));
end $$;

-- Claims and finishes as the worker does; returns the claim.
create function pg_temp.send_one(p_now timestamptz) returns jsonb language plpgsql as $$
declare job jsonb := public.claim_event_reminder_mail(p_now);
begin
  if job ? 'id' then
    assert public.finish_event_reminder_mail((job->>'id')::uuid, (job->>'token')::uuid, 'ses-' || (job->>'id'));
    -- finish stamps the wall clock; the scenario's clock is what the health window reads.
    update public.event_reminder_sends set sent_at = p_now where id = (job->>'id')::uuid;
  end if;
  return job;
end $$;

do $$
declare
  -- 00:05 UTC = 09:05 in Korea, the fallback sending hour.
  t0 constant timestamptz := '2026-11-29T00:05:00Z';
  campaign constant text := 'raffle-1125-d1';
  korea uuid; la uuid; none uuid; attended uuid; today uuid; bounced uuid; fixture uuid; off uuid; tired uuid;
  job jsonb; second jsonb; report jsonb; n integer;
begin
  korea := pg_temp.member('korea', true, null, 'ja');
  none := pg_temp.member('no-consent', false);
  attended := pg_temp.member('attended');
  perform pg_temp.check_in(attended, t0 - interval '1 hour');
  today := pg_temp.member('entered-today', true, null, 'en', t0 - interval '5 minutes');
  bounced := pg_temp.member('bounced-before');
  perform public.record_ses_email_event(jsonb_build_object('sns_message_id', 'old-bounce', 'event_type', 'bounce',
    'bounce_type', 'Permanent', 'occurred_at', t0 - interval '30 days',
    'recipients', jsonb_build_array('bounced-before@reminder-fixture.kyaa.io')));
  fixture := pg_temp.member('draw-excluded');
  update public.app_users set verified_email = 'draw-excluded@example.invalid' where id = fixture;
  update public.fan_notification_channels set destination_fingerprint =
    public.email_destination_fingerprint('draw-excluded@example.invalid') where app_user_id = fixture;
  off := pg_temp.member('mail-off');
  update public.fan_notification_channels set status = 'disabled', consent_revoked_at = now() where app_user_id = off;
  la := pg_temp.member('los-angeles', true, 'America/Los_Angeles', 'es');

  assert (select array_agg(user_id) from public.event_reminder_audience(campaign, t0) where due) = array[korea],
    'only the consenting Korea-time member is due at 09:05 KST';
  assert (select count(*) from public.event_reminder_audience(campaign, t0)) = 2, 'Korea and Los Angeles can still be mailed today';
  assert (select destination = 'korea@reminder-fixture.kyaa.io' and locale = 'ja' and time_zone = 'Asia/Seoul'
    from public.event_reminder_audience(campaign, t0) where due);
  -- 16:05 UTC = 08:05 in Los Angeles; in Korea it is the next raffle day at 01:05, outside the sending hour.
  assert (select array_agg(user_id) from public.event_reminder_audience(campaign, '2026-11-29T16:05:00Z') where due) = array[la];
  assert not exists (select 1 from public.event_reminder_audience(campaign, '2026-11-29T15:05:00Z') where due), '07:05 is too early';

  assert public.claim_event_reminder_mail(t0) is null, 'an off campaign sends nothing';
  -- The sending flow below uses Korea-time members only.
  update public.notification_preferences set marketing_notifications = false where app_user_id = la;
  perform pg_temp.member('korea-two');
  perform pg_temp.member('korea-three');
  update public.event_reminder_campaigns set state = 'test', test_size = 2 where key = campaign;
  job := pg_temp.send_one(t0);
  assert (job->>'daysLeft')::int = 14, job::text;
  second := pg_temp.send_one(t0 + interval '1 minute');
  assert second ? 'id' and second->>'destination' <> job->>'destination', 'one mail a member a day';
  -- Test group full: nothing more until two hours have passed.
  assert public.claim_event_reminder_mail(t0 + interval '30 minutes') is null, 'the test group is full';
  assert (select state from public.event_reminder_campaigns where key = campaign) = 'test';
  perform pg_temp.feedback((job->>'id')::uuid, 'delivery');
  -- Half of the settled sends reported: the campaign opens, and the third member is mailed in the same call.
  second := pg_temp.send_one(t0 + interval '2 hours 2 minutes');
  assert (select state from public.event_reminder_campaigns where key = campaign) = 'full';
  assert second is null, 'at 11:07 KST the third member is past the sending hour';
  second := pg_temp.send_one(t0 + interval '1 day');
  assert second ? 'id', 'the next morning the released campaign sends';

  -- A bounce at or over 2% stops it, once, and nothing more goes out.
  perform pg_temp.feedback((second->>'id')::uuid, 'bounce', 'Permanent');
  assert public.claim_event_reminder_mail(t0 + interval '1 day 1 minute') = jsonb_build_object('stopped', campaign, 'reason', 'bounce_rate');
  assert public.claim_event_reminder_mail(t0 + interval '1 day 2 minutes') is null;

  report := public.event_reminder_report(campaign, t0 + interval '1 day 2 minutes');
  assert report->>'state' = 'stopped' and (report->>'sent')::int = 3 and (report->>'bounced')::int = 1
    and (report->>'delivered')::int = 1, report::text;

  -- A single complaint stops it too.
  delete from public.email_delivery_events where event_type = 'bounce' and sns_message_id like 'fixture-%';
  update public.event_reminder_campaigns set state = 'full', stop_reason = null where key = campaign;
  perform pg_temp.feedback((job->>'id')::uuid, 'complaint');
  assert public.claim_event_reminder_mail(t0 + interval '1 day 3 minutes')->>'reason' = 'complaint';
  delete from public.email_delivery_events where event_type = 'complaint';

  -- No SES reports at all: the campaign cannot see bounces, so it stops instead of widening.
  delete from public.email_delivery_events where sns_message_id like 'fixture-%';
  delete from public.event_reminder_sends;
  update public.event_reminder_campaigns set state = 'test', stop_reason = null, test_size = 20 where key = campaign;
  job := pg_temp.send_one(t0 + interval '2 days');
  assert job ? 'id';
  -- SES accepts a few seconds after the claim: two hours after the claim that send is not yet two hours old, so
  -- its missing report cannot be judged and the campaign must not widen.
  update public.event_reminder_sends set sent_at = t0 + interval '2 days 3 seconds' where id = (job->>'id')::uuid;
  assert public.claim_event_reminder_mail(t0 + interval '2 days 2 hours') is null;
  assert (select state from public.event_reminder_campaigns where key = campaign) = 'test',
    'a test send younger than the watch window cannot release the campaign';
  assert public.claim_event_reminder_mail(t0 + interval '2 days 2 hours 1 minute')->>'reason' = 'delivery_feedback_missing';

  -- An attempt that never finished is not sent again; a refused send is recorded as failed.
  delete from public.event_reminder_sends;
  update public.event_reminder_campaigns set state = 'test', stop_reason = null where key = campaign;
  job := public.claim_event_reminder_mail(t0 + interval '3 days');
  second := public.claim_event_reminder_mail(t0 + interval '3 days 3 minutes');
  assert (select status = 'failed' and error_code = 'DELIVERY_UNKNOWN' from public.event_reminder_sends where id = (job->>'id')::uuid);
  assert second->>'id' is distinct from job->>'id' and second->>'destination' is distinct from job->>'destination';
  assert not public.finish_event_reminder_mail((job->>'id')::uuid, (job->>'token')::uuid, 'late');
  assert public.finish_event_reminder_mail((second->>'id')::uuid, (second->>'token')::uuid, null);
  assert (select status from public.event_reminder_sends where id = (second->>'id')::uuid) = 'failed';

  -- Seven unanswered reminders end the run; checking in starts it again.
  delete from public.event_reminder_sends;
  tired := korea;
  insert into public.event_reminder_sends(campaign_key, user_id, local_date, time_zone, locale, status, provider_message_id, claimed_at, sent_at)
  select campaign, tired, date '2026-11-29' + d, 'Asia/Seoul', 'ja', 'sent', 'run-' || d, t0 + make_interval(days => d), t0 + make_interval(days => d)
  from generate_series(0, 6) d;
  assert not exists (select 1 from public.event_reminder_audience(campaign, t0 + interval '7 days') where user_id = tired);
  perform pg_temp.check_in(tired, t0 + interval '7 days 2 hours');
  assert exists (select 1 from public.event_reminder_audience(campaign, t0 + interval '8 days') where user_id = tired and due);
  delete from public.event_reminder_sends;

  -- Nothing after the raffle closes.
  assert not exists (select 1 from public.event_reminder_audience(campaign, '2026-12-14T00:05:00Z'));

  -- One-click unsubscribe from the reminder withdraws the event/offer consent.
  update public.event_reminder_campaigns set state = 'test', stop_reason = null where key = campaign;
  job := pg_temp.send_one(t0 + interval '9 days');
  tired := (select user_id from public.event_reminder_sends where id = (job->>'id')::uuid);
  begin
    perform public.apply_email_unsubscribe((job->>'id')::uuid, 'event_reminder', 'activity', null, false, now(), repeat('0', 64), 'one_click');
    raise exception 'wrong binding accepted';
  exception when sqlstate '55000' then null;
  end;
  perform public.apply_email_unsubscribe((job->>'id')::uuid, 'event_reminder', 'activity', null, false, now(),
    public.email_unsubscribe_destination_binding((job->>'id')::uuid,
      public.email_destination_fingerprint(job->>'destination')), 'one_click');
  assert (select not marketing_notifications and marketing_withdrawn_at is not null from public.notification_preferences where app_user_id = tired);
  assert not exists (select 1 from public.event_reminder_audience(campaign, t0 + interval '10 days') where user_id = tired);

  -- The browser zone is saved only when PostgreSQL knows it.
  assert public.set_event_reminder_time_zone(la, 'Asia/Bangkok');
  assert not public.set_event_reminder_time_zone(la, 'Mars/Olympus');
  assert (select reminder_time_zone from public.notification_preferences where app_user_id = la) = 'Asia/Bangkok';

  -- Account deletion drops the address binding.
  insert into public.account_deletion_requests(app_user_id) values (tired);
  assert not exists (select 1 from public.event_reminder_sends where user_id = tired and to_hash is not null);

  select count(*) into n from information_schema.role_table_grants
    where table_name in ('event_reminder_campaigns','event_reminder_sends') and grantee in ('anon','authenticated','service_role');
  assert n = 0, 'tables are reachable only through the functions';
  assert not has_function_privilege('authenticated', 'public.claim_event_reminder_mail(timestamptz)', 'execute');
  assert has_function_privilege('service_role', 'public.claim_event_reminder_mail(timestamptz)', 'execute');
end $$;

rollback;
