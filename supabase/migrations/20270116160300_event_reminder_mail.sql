-- RETAIN-D1-MAIL-1128: next-morning "today's +1 chance is open" mail, built so later events reuse the same rules.
-- Who: members who turned on the optional event/offer mail consent (notification_preferences.marketing_notifications),
-- whose mail channel is usable and never bounced permanently or complained, and for whom the campaign's opportunity is
-- really open today. When: the member's saved browser time zone at 08:00-09:00, otherwise 09:00-10:00 Korea time.
-- How much: one reminder per member per day across campaigns, and no more than 7 in a row without a response.
-- Release: a campaign starts 'off'. 'test' sends at most 20, waits 2 hours, then goes 'full' only if SES delivery
-- feedback arrived. A complaint, a bounce rate at or over 2%, or missing feedback stops it ('stopped').
-- Adding an event: a new kind in the check below plus a branch in event_reminder_open and event_reminder_last_response,
-- and the mail copy for that kind in apps/worker/src/event-reminder-mail-copy.ts.
-- Rollback: supabase/rollback/20270116160300_event_reminder_mail.sql
begin;
set local lock_timeout = '5s';

-- The browser's IANA zone, saved when a client turns the consent on. Validated by set_event_reminder_time_zone.
alter table public.notification_preferences
  add column reminder_time_zone text check (char_length(reminder_time_zone) between 1 and 64);

create table public.event_reminder_campaigns (
  key text primary key check (key ~ '^[a-z0-9][a-z0-9-]{0,59}$'),
  kind text not null check (kind in ('raffle_attendance')),
  state text not null default 'off' check (state in ('off','test','full','stopped')),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  -- Advertising mail is never sent at night (21:00-08:00).
  send_hour smallint not null default 8 check (send_hour between 8 and 20),
  fallback_time_zone text not null default 'Asia/Seoul',
  fallback_hour smallint not null default 9 check (fallback_hour between 8 and 20),
  max_unanswered smallint not null default 7 check (max_unanswered between 1 and 7),
  test_size smallint not null default 20 check (test_size between 1 and 20),
  watch interval not null default interval '2 hours',
  max_bounce_rate numeric not null default 0.02 check (max_bounce_rate > 0 and max_bounce_rate <= 0.02),
  released_at timestamptz,
  stopped_at timestamptz,
  stop_reason text check (stop_reason ~ '^[a-z_]{1,40}$'),
  created_at timestamptz not null default pg_catalog.now()
);

-- One row per attempt. No address is stored; to_hash binds the unsubscribe link to the address the mail went to.
create table public.event_reminder_sends (
  id uuid primary key default extensions.gen_random_uuid(),
  campaign_key text not null references public.event_reminder_campaigns(key),
  user_id uuid not null references public.app_users(id) on delete cascade,
  local_date date not null,
  time_zone text not null,
  locale text not null,
  to_hash text check (to_hash ~ '^[0-9a-f]{64}$'),
  status text not null default 'leased' check (status in ('leased','sent','failed')),
  lease_token uuid,
  lease_expires_at timestamptz,
  provider_message_id text check (length(provider_message_id) between 1 and 512),
  error_code text check (error_code ~ '^[A-Z_]{1,60}$'),
  claimed_at timestamptz not null,
  sent_at timestamptz,
  unique (campaign_key, user_id, local_date),
  check ((status = 'leased') = (lease_token is not null and lease_expires_at is not null)),
  check (status <> 'sent' or (sent_at is not null and provider_message_id is not null))
);
create index event_reminder_sends_user on public.event_reminder_sends(user_id, claimed_at);
create index event_reminder_sends_provider on public.event_reminder_sends(provider_message_id)
  where provider_message_id is not null;

-- The stop rules look every send up in the SES events on each claim.
create index email_delivery_events_provider_message on public.email_delivery_events(provider_message_id)
  where provider_message_id is not null;

alter table public.event_reminder_campaigns enable row level security;
alter table public.event_reminder_sends enable row level security;
revoke all on public.event_reminder_campaigns, public.event_reminder_sends from public, anon, authenticated, service_role;

-- The signup raffle: entry closes 2026-12-13 23:59:59.999 KST (features/benefit/domain/signup-event.ts).
insert into public.event_reminder_campaigns(key, kind, starts_at, ends_at)
values ('raffle-1125-d1', 'raffle_attendance', '2026-11-10T15:00:00Z', '2026-12-13T14:59:59.999Z');

create function public.set_event_reminder_time_zone(p_app_user_id uuid, p_time_zone text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_time_zone is null or length(p_time_zone) > 64 or not public.fan_web_time_zone(p_time_zone) then return false; end if;
  perform public.fan_web_lock_active_user(p_app_user_id);
  insert into public.notification_preferences(app_user_id) values (p_app_user_id) on conflict do nothing;
  update public.notification_preferences set reminder_time_zone = p_time_zone where app_user_id = p_app_user_id;
  return true;
end $$;

-- Is there really something open for this member today? Only a true answer may be written into a mail.
-- raffle_attendance: entered before the member's today began, still allowed to win (same exclusions as the draw),
-- and no check-in yet on today's raffle day (Korea time, the day the +1 is counted on).
create function public.event_reminder_open(p_kind text, p_user uuid, p_now timestamptz, p_day_start timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select case p_kind
    when 'raffle_attendance' then
      exists (select 1 from public.signup_raffle_entries e where e.app_user_id = p_user and e.entered_at < p_day_start)
      and not public.signup_raffle_referral_excluded(p_user)
      and not exists (select 1 from public.group_creator_attendance a
        where a.app_user_id = p_user and a.attendance_date = (p_now at time zone 'Asia/Seoul')::date)
    else false end
$$;

-- The last time the member did what the reminder asks for. Reminders sent after it count toward the run of 7.
create function public.event_reminder_last_response(p_kind text, p_user uuid)
returns timestamptz language sql stable set search_path = '' as $$
  select case p_kind when 'raffle_attendance' then
    (select max(a.created_at) from public.group_creator_attendance a where a.app_user_id = p_user) end
$$;

-- Every member the campaign may still mail today; due = it is that member's sending hour right now.
-- The one eligibility rule: claiming and the report both read it.
create function public.event_reminder_audience(p_campaign text, p_now timestamptz)
returns table(user_id uuid, destination text, to_hash text, locale text, time_zone text, local_date date, due boolean)
language sql stable set search_path = '' as $$
  select u.id, u.verified_email, c.destination_fingerprint, coalesce(u.preferred_locale, 'en'), z.name,
    (p_now at time zone z.name)::date,
    extract(hour from p_now at time zone z.name) = z.hour
  from public.event_reminder_campaigns k
  join public.notification_preferences p on p.marketing_notifications
  join public.app_users u on u.id = p.app_user_id and u.status = 'active'
  cross join lateral (
    select coalesce(p.reminder_time_zone, k.fallback_time_zone) as name,
      case when p.reminder_time_zone is null then k.fallback_hour else k.send_hour end as hour
  ) z
  join public.fan_notification_channels c on c.id = public.chemi_mail_channel(u.id)
    and c.consent_revoked_at is null
    and c.destination_fingerprint = public.email_destination_fingerprint(u.verified_email)
  where k.key = p_campaign and p_now between k.starts_at and k.ends_at
    and public.event_reminder_open(k.kind, u.id, p_now,
      (p_now at time zone z.name)::date::timestamp at time zone z.name)
    -- Any earlier permanent bounce or complaint for this address, from any kind of mail.
    and not exists (select 1 from public.email_delivery_events ev
      where ev.destination_fingerprint = c.destination_fingerprint
        and ((ev.event_type = 'complaint' and ev.complaint_feedback_type is distinct from 'not-spam')
          or (ev.event_type = 'bounce' and ev.bounce_type = 'Permanent')))
    -- Apple private relay that Apple reports as off (same rule as other member mail).
    and not exists (select 1 from public.apple_lifecycle_subjects s
      where s.privy_user_id = u.privy_user_id
        and (c.destination_fingerprint = s.apple_email_fingerprint or exists (
          select 1 from public.apple_relay_availability r
          where r.subject_hash = s.subject_hash and r.destination_fingerprint = c.destination_fingerprint))
        and (s.credential_state in ('revoked','deleted') or exists (
          select 1 from public.apple_relay_availability r
          where r.subject_hash = s.subject_hash and r.destination_fingerprint = c.destination_fingerprint
            and r.state = 'disabled')))
    -- One reminder a day, across campaigns; a time zone change cannot produce a second one.
    and not exists (select 1 from public.event_reminder_sends s
      where s.user_id = u.id and (s.claimed_at > p_now - interval '20 hours'
        or (s.campaign_key = k.key and s.local_date = (p_now at time zone z.name)::date)))
    and (select count(*) from public.event_reminder_sends s
      where s.user_id = u.id and s.campaign_key = k.key and s.status <> 'failed'
        and s.claimed_at > coalesce(public.event_reminder_last_response(k.kind, u.id), '-infinity')) < k.max_unanswered
$$;

-- SES events for these sends arrive through record_ses_email_event and are joined by the provider message id.
-- settled = sent at least one watch window ago, so SES has had time to report on it.
create function public.event_reminder_health(p_campaign text, p_now timestamptz)
returns table(attempted bigint, sent bigint, bounced bigint, complained bigint, settled bigint, settled_reported bigint,
  last_claimed_at timestamptz)
language sql stable set search_path = '' as $$
  with s as (
    select r.status, r.claimed_at, r.sent_at, k.watch,
      exists (select 1 from public.email_delivery_events e where e.provider_message_id = r.provider_message_id
        and e.event_type = 'bounce') as bounced,
      exists (select 1 from public.email_delivery_events e where e.provider_message_id = r.provider_message_id
        and e.event_type = 'complaint' and e.complaint_feedback_type is distinct from 'not-spam') as complained,
      exists (select 1 from public.email_delivery_events e where e.provider_message_id = r.provider_message_id
        and e.event_type in ('delivery','bounce','complaint')) as reported
    from public.event_reminder_sends r
    join public.event_reminder_campaigns k on k.key = r.campaign_key
    where r.campaign_key = p_campaign
  )
  select count(*), count(*) filter (where status = 'sent'),
    count(*) filter (where bounced), count(*) filter (where complained),
    count(*) filter (where status = 'sent' and sent_at <= p_now - watch),
    count(*) filter (where status = 'sent' and sent_at <= p_now - watch and reported),
    max(claimed_at)
  from s
$$;

-- Applies the release and stop rules, then claims at most one due member. Returns null (nothing to do),
-- {"stopped": key, "reason": ...} once when a campaign stops itself, or the mail to send.
create function public.claim_event_reminder_mail(p_now timestamptz default pg_catalog.now()) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.event_reminder_campaigns%rowtype;
  h record;
  a record;
  v_reason text;
  v_id uuid;
  v_token uuid := extensions.gen_random_uuid();
begin
  -- A lost or ambiguous provider response must never turn into a second mail.
  update public.event_reminder_sends set status = 'failed', error_code = 'DELIVERY_UNKNOWN',
      lease_token = null, lease_expires_at = null
    where status = 'leased' and lease_expires_at <= p_now;

  for k in select * from public.event_reminder_campaigns
    where state in ('test','full') and p_now between starts_at and ends_at order by key for update
  loop
    select * into h from public.event_reminder_health(k.key, p_now);
    v_reason := case
      when h.complained > 0 then 'complaint'
      when h.bounced > 0 and h.bounced >= k.max_bounce_rate * h.sent then 'bounce_rate'
      -- Without delivery reports the two rules above cannot see anything.
      when h.settled > 0 and h.settled_reported * 2 < h.settled then 'delivery_feedback_missing'
    end;
    -- Every test send must be a full watch window old, so the report rule above has judged all of them.
    if v_reason is null and k.state = 'test' and h.attempted > 0 and p_now >= h.last_claimed_at + k.watch
      and h.settled = h.sent then
      if h.sent = 0 then
        v_reason := 'send_failures';
      else
        update public.event_reminder_campaigns set state = 'full', released_at = p_now where key = k.key;
        k.state := 'full';
      end if;
    end if;
    if v_reason is not null then
      update public.event_reminder_campaigns set state = 'stopped', stopped_at = p_now, stop_reason = v_reason
        where key = k.key;
      return jsonb_build_object('stopped', k.key, 'reason', v_reason);
    end if;
    continue when k.state = 'test' and h.attempted >= k.test_size;

    select * into a from public.event_reminder_audience(k.key, p_now) x where x.due order by x.user_id limit 1;
    continue when not found;
    insert into public.event_reminder_sends(campaign_key, user_id, local_date, time_zone, locale, to_hash,
        lease_token, lease_expires_at, claimed_at)
      values (k.key, a.user_id, a.local_date, a.time_zone, a.locale, a.to_hash,
        v_token, p_now + interval '2 minutes', p_now)
      returning id into v_id;
    return jsonb_build_object('id', v_id, 'token', v_token, 'campaign', k.key, 'kind', k.kind,
      'destination', a.destination, 'locale', a.locale, 'closesAt', k.ends_at,
      'daysLeft', (k.ends_at at time zone 'Asia/Seoul')::date - (p_now at time zone 'Asia/Seoul')::date);
  end loop;
  return null;
end $$;

-- A provider message id means SES accepted the mail; anything else is a failed attempt that is not retried today.
create function public.finish_event_reminder_mail(p_id uuid, p_token uuid, p_provider_message_id text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.event_reminder_sends set
      status = case when p_provider_message_id is null then 'failed' else 'sent' end,
      provider_message_id = p_provider_message_id,
      sent_at = case when p_provider_message_id is not null then pg_catalog.now() end,
      error_code = case when p_provider_message_id is null then 'SEND_FAILED' end,
      lease_token = null, lease_expires_at = null
    where id = p_id and status = 'leased' and lease_token = p_token;
  return found;
end $$;

-- Counts only. Clicks are the site's own landing records carrying the campaign's UTM; the check-in and visit
-- windows are the 24 hours after each mail. d1 = members who signed up the Korea day before the mail, the group
-- comparable with the site's D1 figure.
create function public.event_reminder_report(p_campaign text, p_now timestamptz default pg_catalog.now())
returns jsonb language sql stable security definer set search_path = '' as $$
  with k as (select * from public.event_reminder_campaigns where key = p_campaign),
  audience as (select * from public.event_reminder_audience(p_campaign, p_now)),
  sends as (select * from public.event_reminder_sends where campaign_key = p_campaign and status = 'sent'),
  measured as (
    select s.user_id,
      exists (select 1 from public.fan_product_events f where f.app_user_id = s.user_id
        and f.source in ('acquisition.session_landing','acquisition.identified_handoff')
        and f.properties->>'utmCampaign' = s.campaign_key and f.properties->>'utmMedium' = 'reminder'
        and f.created_at >= s.sent_at and f.created_at < s.sent_at + interval '24 hours') as clicked,
      exists (select 1 from public.group_creator_attendance g where g.app_user_id = s.user_id
        and g.created_at >= s.sent_at and g.created_at < s.sent_at + interval '24 hours') as attended,
      exists (select 1 from public.fan_product_events f where f.app_user_id = s.user_id
        and f.created_at >= s.sent_at and f.created_at < s.sent_at + interval '24 hours') as visited,
      exists (select 1 from public.app_users u where u.id = s.user_id
        and (u.created_at at time zone 'Asia/Seoul')::date = (s.sent_at at time zone 'Asia/Seoul')::date - 1) as day_one
    from sends s
  )
  select jsonb_build_object(
    'campaign', k.key, 'state', k.state, 'stopReason', k.stop_reason, 'releasedAt', k.released_at,
    'audienceNow', (select count(*) from audience),
    'dueNow', (select count(*) from audience where due),
    'audienceByLocale', coalesce((select jsonb_object_agg(locale, n) from
      (select locale, count(*) n from audience group by locale) l), '{}'::jsonb),
    'consented', (select count(*) from public.notification_preferences where marketing_notifications),
    'consentedWithTimeZone', (select count(*) from public.notification_preferences
      where marketing_notifications and reminder_time_zone is not null),
    'attempted', h.attempted, 'sent', h.sent, 'bounced', h.bounced, 'complained', h.complained,
    'delivered', (select count(*) from sends s where exists (select 1 from public.email_delivery_events e
      where e.provider_message_id = s.provider_message_id and e.event_type = 'delivery')),
    'clickedMembers', (select count(distinct user_id) from measured where clicked),
    'attendedWithin24h', (select count(*) from measured where attended),
    'visitedWithin24h', (select count(*) from measured where visited),
    'd1Sends', (select count(*) from measured where day_one),
    'd1Visited', (select count(*) from measured where day_one and visited)
  )
  from k cross join lateral public.event_reminder_health(k.key, p_now) h
$$;

-- Account deletion keeps the counts and drops the address binding.
create function public.scrub_event_reminder_sends() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.event_reminder_sends set to_hash = null where user_id = new.app_user_id;
  return new;
end $$;
create trigger scrub_event_reminder_sends after insert on public.account_deletion_requests
for each row execute function public.scrub_event_reminder_sends();

revoke all on function public.set_event_reminder_time_zone(uuid,text),
  public.event_reminder_open(text,uuid,timestamptz,timestamptz), public.event_reminder_last_response(text,uuid),
  public.event_reminder_audience(text,timestamptz), public.event_reminder_health(text,timestamptz),
  public.claim_event_reminder_mail(timestamptz), public.finish_event_reminder_mail(uuid,uuid,text),
  public.event_reminder_report(text,timestamptz), public.scrub_event_reminder_sends()
  from public, anon, authenticated, service_role;
grant execute on function public.set_event_reminder_time_zone(uuid,text),
  public.claim_event_reminder_mail(timestamptz), public.finish_event_reminder_mail(uuid,uuid,text),
  public.event_reminder_report(text,timestamptz)
  to service_role;

-- Body of 20270111040100 plus the 'event_reminder' mail: its link resolves through event_reminder_sends and,
-- like the other advertising mail, switching it off withdraws the event/offer mail consent.
create or replace function public.apply_email_unsubscribe(
  p_notification_id uuid,
  p_template_key text,
  p_scope text,
  p_preference text,
  p_enabled boolean,
  p_now timestamptz default pg_catalog.now(),
  p_destination_binding text default null,
  p_via text default 'mail_page'
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_user uuid;
  v_channel public.fan_notification_channels%rowtype;
  v_has_channel boolean;
  v_chemi boolean := p_template_key in ('chemi_friend', 'chemi_remind', 'chemi_lucky_draw');
  v_reminder boolean := p_template_key = 'event_reminder';
  v_sent_fingerprint text;
begin
  if p_scope is null or p_via is null or p_scope not in ('activity','email') or p_via not in ('mail_page','one_click') or p_enabled is null
 then
    raise exception 'EMAIL_UNSUBSCRIBE_INVALID' using errcode='22023';
  end if;
  if v_chemi or v_reminder then
    if v_chemi then
      select m.user_id, m.to_hash into v_user, v_sent_fingerprint from public.chemi_mail_outbox m
        where m.id = p_notification_id and 'chemi_' || m.kind = p_template_key
          and m.status in ('leased', 'sent', 'failed') and m.to_hash is not null;
    else
      select s.user_id, s.to_hash into v_user, v_sent_fingerprint from public.event_reminder_sends s
        where s.id = p_notification_id and s.to_hash is not null;
    end if;
    if v_user is null then raise exception 'EMAIL_UNSUBSCRIBE_NOT_FOUND' using errcode='P0002'; end if;
    if p_destination_binding is distinct from
        public.email_unsubscribe_destination_binding(p_notification_id, v_sent_fingerprint) then
      raise exception 'EMAIL_UNSUBSCRIBE_DESTINATION_CHANGED' using errcode='55000';
    end if;
  else
    select n.app_user_id into v_user from public.fan_notifications n
      where n.id=p_notification_id and n.kind::text=p_template_key;
    if not found then raise exception 'EMAIL_UNSUBSCRIBE_NOT_FOUND' using errcode='P0002'; end if;
  end if;

  -- Lock the mail channel first so an address change cannot slip in between the check and the change.
  select * into v_channel from public.fan_notification_channels
   where app_user_id=v_user and kind='email' for update;
  v_has_channel := found;

  if p_destination_binding is not null then
    if not v_has_channel
       or public.email_unsubscribe_destination_binding(p_notification_id, v_channel.destination_fingerprint) <> p_destination_binding then
      raise exception 'EMAIL_UNSUBSCRIBE_DESTINATION_CHANGED' using errcode='55000';
    end if;
  elsif exists (
      select 1 from public.email_notification_send_attempts a
      join public.external_notification_delivery_outbox o on o.id=a.delivery_id
      where o.notification_id=p_notification_id and o.channel='email')
    and not (v_has_channel and exists (
      select 1 from public.email_notification_send_attempts a
      join public.external_notification_delivery_outbox o on o.id=a.delivery_id
      where o.notification_id=p_notification_id and o.channel='email'
        and a.destination_fingerprint=v_channel.destination_fingerprint)) then
    raise exception 'EMAIL_UNSUBSCRIBE_DESTINATION_CHANGED' using errcode='55000';
  elsif p_enabled and not exists (
      select 1 from public.email_notification_send_attempts a
      join public.external_notification_delivery_outbox o on o.id=a.delivery_id
      where o.notification_id=p_notification_id and o.channel='email') then
    -- No binding and no recorded send address: the address this link was sent to cannot be confirmed.
    -- Switching mail off is always safe to allow; turning it back on is not.
    raise exception 'EMAIL_UNSUBSCRIBE_DESTINATION_CHANGED' using errcode='55000';
  end if;

  if not p_enabled and (v_chemi or v_reminder) then
    update public.notification_preferences set marketing_notifications = false where app_user_id = v_user;
  end if;

  if p_scope='activity' then
    insert into public.notification_preferences(app_user_id) values(v_user) on conflict do nothing;
    update public.notification_preferences set activity_email_notifications=p_enabled, activity_email_updated_at=p_now, activity_email_updated_via=p_via where app_user_id=v_user;
  else
    if not v_has_channel then raise exception 'EMAIL_UNSUBSCRIBE_NO_CHANNEL' using errcode='P0002'; end if;
    -- Only undo a switch the member turned off. A channel closed for another reason stays closed.
    if p_enabled=false and v_channel.consent_revoked_at is null then
      perform public.set_owned_notification_channel_consent(v_user, v_channel.id, false, 'email-unsubscribe-v1', p_now);
    elsif p_enabled and v_channel.consent_revoked_at is not null then
      perform public.set_owned_notification_channel_consent(v_user, v_channel.id, true, 'email-unsubscribe-v1', p_now);
    end if;
  end if;
  return jsonb_build_object('scope', p_scope, 'enabled', p_enabled);
end $$;

revoke all on function public.apply_email_unsubscribe(uuid,text,text,text,boolean,timestamptz,text,text) from public,anon,authenticated;
grant execute on function public.apply_email_unsubscribe(uuid,text,text,text,boolean,timestamptz,text,text) to service_role;

notify pgrst, 'reload schema';
commit;
