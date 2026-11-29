-- WEB-PUSH-ENABLE-1129: browser (web push) notifications for members who allowed them.
-- Two kinds only, bundled into at most one push per person per local day:
--   1. a new post from a creator whose Fan Passport the member holds (same recipients and visibility as the in-app official_post row)
--   2. the result of the signup raffle the member entered
-- The cap is a unique index, so no worker or retry can send a second one. Nothing is sent between quiet_start_hour and quiet_end_hour
-- in the member's own time zone. Existing push kinds (live reminders, benefits) keep their own queue and are not touched here.
begin;
set local lock_timeout = '5s';

create table public.web_push_settings (
  singleton boolean primary key default true check (singleton),
  -- Set to true if counsel rules that a creator-post push is advertising: only members with marketing consent get it, with "(광고)".
  post_requires_marketing_consent boolean not null default false,
  quiet_start_hour smallint not null default 22 check (quiet_start_hour between 1 and 23),
  quiet_end_hour smallint not null default 8 check (quiet_end_hour between 0 and 22),
  snippet_chars smallint not null default 60 check (snippet_chars between 20 and 200),
  check (quiet_end_hour < quiet_start_hour)
);
insert into public.web_push_settings default values;

create table public.web_push_consents (
  app_user_id uuid primary key references public.app_users(id) on delete cascade,
  time_zone text not null check (char_length(time_zone) between 1 and 64),
  source text not null check (source in ('raffle', 'favorite', 'settings')),
  consented_at timestamptz not null default pg_catalog.clock_timestamp(),
  -- Posts created at or before this time are already covered (or were before the member said yes).
  post_cursor timestamptz not null default pg_catalog.clock_timestamp()
);

create table public.web_push_digests (
  id uuid primary key default extensions.gen_random_uuid(),
  app_user_id uuid not null references public.app_users(id) on delete cascade,
  local_date date not null,
  status text not null check (status in ('sending', 'sent', 'failed')),
  post_count integer not null default 0 check (post_count >= 0),
  raffle_event_id text,
  target_path text not null check (target_path ~ '^/[A-Za-z0-9/_-]*$'),
  advertising boolean not null default false,
  post_cursor_before timestamptz,
  worker_id text,
  lease_expires_at timestamptz,
  claimed_at timestamptz not null default pg_catalog.clock_timestamp(),
  sent_at timestamptz,
  clicked_at timestamptz,
  last_error text check (last_error is null or last_error ~ '^[A-Z][A-Z0-9_]{2,63}$'),
  check (post_count > 0 or raffle_event_id is not null)
);
create unique index web_push_digests_one_per_day on public.web_push_digests (app_user_id, local_date)
  where status in ('sending', 'sent');
create unique index web_push_digests_raffle_once on public.web_push_digests (app_user_id, raffle_event_id)
  where raffle_event_id is not null and status in ('sending', 'sent');
create index web_push_digests_sent_idx on public.web_push_digests (sent_at) where status = 'sent';

alter table public.web_push_settings enable row level security;
alter table public.web_push_settings force row level security;
alter table public.web_push_consents enable row level security;
alter table public.web_push_consents force row level security;
alter table public.web_push_digests enable row level security;
alter table public.web_push_digests force row level security;
revoke all on public.web_push_settings, public.web_push_consents, public.web_push_digests from public, anon, authenticated;

-- 50:50 by a hash of the member id. Only arm 0 is asked; both arms get the same pushes if they turn them on in Settings.
create function public.web_push_arm(p_app_user_id uuid) returns integer
language sql immutable security definer set search_path = '' as $$
  select pg_catalog.get_byte(extensions.digest(p_app_user_id::text, 'sha256'), 0) % 2
$$;

create function public.web_push_record_consent(p_app_user_id uuid, p_time_zone text, p_source text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_app_user_id is null or p_source is null or p_source not in ('raffle', 'favorite', 'settings')
     or p_time_zone is null or not exists (select 1 from pg_catalog.pg_timezone_names n where n.name = p_time_zone) then
    raise exception 'WEB_PUSH_CONSENT_INVALID' using errcode = '22023';
  end if;
  insert into public.web_push_consents (app_user_id, time_zone, source)
  values (p_app_user_id, p_time_zone, p_source)
  on conflict (app_user_id) do update set time_zone = excluded.time_zone;
end $$;

-- Strips the Tiptap document to plain text, first p_chars characters, the creator's own words unchanged.
create function public.web_push_plain_text(p_doc jsonb, p_chars integer) returns text
language sql immutable set search_path = '' as $$
  select pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(
    coalesce(pg_catalog.string_agg(t.value #>> '{}', ' ' order by t.ord), ''), '\s+', ' ', 'g')), p_chars)
  from pg_catalog.jsonb_path_query(p_doc, 'lax $.**.text') with ordinality as t(value, ord)
$$;

create function public.claim_web_push_digests(
  p_worker_id text, p_batch_size integer, p_lease_seconds integer, p_now timestamptz default pg_catalog.clock_timestamp()
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  s public.web_push_settings%rowtype;
  c record; n record;
  v_local timestamp; v_date date; v_hour integer;
  v_post_count integer; v_first_notice uuid; v_cursor timestamptz;
  v_raffle text; v_path text; v_digest uuid; v_ad boolean;
  v_locale text; v_title text; v_body text; v_creator text; v_slug text;
  v_subs jsonb; v_quiet_start integer; v_result jsonb := '[]'::jsonb;
begin
  if p_worker_id is null or p_worker_id !~ '^[A-Za-z0-9:._-]{1,120}$' or p_batch_size not between 1 and 200
     or p_lease_seconds not between 30 and 900 or p_now is null then
    raise exception 'WEB_PUSH_CLAIM_INVALID' using errcode = '22023';
  end if;
  select * into s from public.web_push_settings;
  -- Advertising may not be sent from 21:00 to 08:00 Korea time, so in advertising mode nobody gets a push from 21:00.
  v_quiet_start := case when s.post_requires_marketing_consent then least(s.quiet_start_hour, 21) else s.quiet_start_hour end;
  -- A worker that died after sending may have sent it. Count it as sent so the day cap is never exceeded.
  update public.web_push_digests set status = 'sent', sent_at = coalesce(sent_at, p_now), lease_expires_at = null,
    last_error = 'LEASE_EXPIRED_ASSUMED_SENT'
    where status = 'sending' and lease_expires_at < p_now;

  for c in
    select cs.*, u.preferred_locale
    from public.web_push_consents cs join public.app_users u on u.id = cs.app_user_id and u.status = 'active'
    where exists (select 1 from public.push_subscriptions p where p.app_user_id = cs.app_user_id and p.disabled_at is null)
    order by cs.consented_at
    for update of cs skip locked
  loop
    exit when pg_catalog.jsonb_array_length(v_result) >= p_batch_size;
    v_local := p_now at time zone c.time_zone;
    v_hour := extract(hour from v_local)::integer;
    if v_hour < s.quiet_end_hour or v_hour >= v_quiet_start then continue; end if;
    v_date := v_local::date;
    if exists (select 1 from public.web_push_digests d where d.app_user_id = c.app_user_id and d.local_date = v_date and d.status in ('sending', 'sent')) then continue; end if;
    -- A failed try waits 30 minutes, and a day gets at most three tries.
    if exists (select 1 from public.web_push_digests d where d.app_user_id = c.app_user_id and d.local_date = v_date and d.status = 'failed' and d.claimed_at > p_now - interval '30 minutes')
       or (select pg_catalog.count(*) from public.web_push_digests d where d.app_user_id = c.app_user_id and d.local_date = v_date and d.status = 'failed') >= 3 then continue; end if;

    v_ad := s.post_requires_marketing_consent;
    v_post_count := 0; v_first_notice := null; v_cursor := null;
    if not v_ad or coalesce((select pr.marketing_notifications from public.notification_preferences pr where pr.app_user_id = c.app_user_id), false) then
      for n in
        select fn.created_at, (fn.payload ->> 'targetId')::uuid as notice_id
        from public.fan_notifications fn
        where fn.app_user_id = c.app_user_id and fn.kind::text = 'official_post' and fn.superseded_at is null
          and fn.created_at > c.post_cursor and fn.created_at > p_now - interval '48 hours' and fn.created_at <= p_now
        order by fn.created_at, fn.id
      loop
        -- The same visibility test the in-app notification uses, and the notice must still be live.
        -- Same audience as the in-app row: the creator's Fan Passport holder who can read the notice. Checked again here so a
        -- push can never reach someone the notice is not for, whatever rows exist.
        if exists (select 1 from public.celebrity_notices cn
                   join public.fan_passports fp on fp.celebrity_id = cn.celebrity_id and fp.app_user_id = c.app_user_id and fp.business_status = 'issued'
                   where cn.id = n.notice_id and cn.publication_status = 'published' and cn.archived_at is null)
           and public.fan_web_content_visible(c.app_user_id, 'notice', n.notice_id) then
          v_post_count := v_post_count + 1;
          if v_first_notice is null then v_first_notice := n.notice_id; end if;
        end if;
        v_cursor := n.created_at;
      end loop;
    end if;

    select d.event_id into v_raffle
    from public.signup_raffle_draws d
    where d.drawn_at > p_now - interval '3 days' and d.drawn_at <= p_now
      and exists (select 1 from public.signup_raffle_entries e where e.app_user_id = c.app_user_id)
      and not exists (select 1 from public.web_push_digests x where x.app_user_id = c.app_user_id and x.raffle_event_id = d.event_id and x.status in ('sending', 'sent'))
    order by d.drawn_at desc limit 1;

    if v_post_count = 0 and v_raffle is null then
      -- Nothing to say; skip past posts that were not visible so they are not re-read every minute.
      if v_cursor is not null then update public.web_push_consents set post_cursor = v_cursor where app_user_id = c.app_user_id; end if;
      continue;
    end if;

    v_locale := case when c.preferred_locale = 'en' then 'en' else 'ko' end;
    v_path := case when v_raffle is not null then '/s/raffle' when v_post_count = 1 then null else '/notifications' end;
    v_title := null; v_body := null; v_creator := null;
    if v_first_notice is not null then
      select cn.slug, ce.slug into v_slug, v_creator from public.celebrity_notices cn join public.celebrities ce on ce.id = cn.celebrity_id where cn.id = v_first_notice;
      if v_path is null then v_path := '/c/' || v_creator || '/notices/' || v_slug; end if;
      select l.title, public.web_push_plain_text(l.body_json, s.snippet_chars) into v_title, v_body
      from public.celebrity_notice_localizations l where l.notice_id = v_first_notice
      order by (l.locale::text = v_locale) desc, (l.locale::text = 'ko') desc limit 1;
      select cl.name into v_creator from public.celebrity_localizations cl where cl.celebrity_id = (select celebrity_id from public.celebrity_notices where id = v_first_notice)
      order by (cl.locale::text = v_locale) desc, (cl.locale::text = 'ko') desc limit 1;
    end if;

    insert into public.web_push_digests (app_user_id, local_date, status, post_count, raffle_event_id, target_path, advertising, post_cursor_before, worker_id, lease_expires_at, claimed_at)
    values (c.app_user_id, v_date, 'sending', v_post_count, v_raffle, v_path, v_ad and v_post_count > 0, c.post_cursor, p_worker_id, p_now + pg_catalog.make_interval(secs => p_lease_seconds), p_now)
    on conflict do nothing returning id into v_digest;
    if v_digest is null then continue; end if;
    if v_cursor is not null then update public.web_push_consents set post_cursor = v_cursor where app_user_id = c.app_user_id; end if;

    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('endpoint', p.endpoint, 'p256dh', p.p256dh, 'authSecret', p.auth_secret)) into v_subs
    from public.push_subscriptions p where p.app_user_id = c.app_user_id and p.disabled_at is null;
    v_result := v_result || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'digestId', v_digest, 'appUserId', c.app_user_id, 'locale', v_locale, 'raffleResult', v_raffle is not null, 'postCount', v_post_count,
      'creatorName', v_creator, 'postTitle', v_title, 'postSnippet', v_body, 'advertising', v_ad and v_post_count > 0,
      'subscriptions', coalesce(v_subs, '[]'::jsonb)));
  end loop;
  return v_result;
end $$;

create function public.finish_web_push_digest(p_digest_id uuid, p_worker_id text, p_delivered boolean, p_error text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare d public.web_push_digests%rowtype;
begin
  select * into d from public.web_push_digests where id = p_digest_id and status = 'sending' and worker_id = p_worker_id for update;
  if not found then return false; end if;
  if p_delivered then
    update public.web_push_digests set status = 'sent', sent_at = pg_catalog.clock_timestamp(), lease_expires_at = null where id = d.id;
  else
    update public.web_push_digests set status = 'failed', lease_expires_at = null,
      last_error = case when p_error ~ '^[A-Z][A-Z0-9_]{2,63}$' then p_error else 'WEB_PUSH_FAILED' end where id = d.id;
    -- Give the posts back so the next try (or the next day) still carries them.
    if d.post_count > 0 then
      update public.web_push_consents set post_cursor = least(post_cursor, d.post_cursor_before) where app_user_id = d.app_user_id;
    end if;
  end if;
  return true;
end $$;

-- The open link in the push goes through here: remember the first click, then send the member to the stored page.
create function public.web_push_record_click(p_digest_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_path text;
begin
  update public.web_push_digests set clicked_at = coalesce(clicked_at, pg_catalog.clock_timestamp())
    where id = p_digest_id and status = 'sent' returning target_path into v_path;
  return v_path;
end $$;

-- Operator report: asked/allowed/sent/opened/turned off, and the next-day return of the asked half vs the other half.
create function public.web_push_report(p_since timestamptz default pg_catalog.now() - interval '14 days')
returns jsonb language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'consents', (select pg_catalog.count(*) from public.web_push_consents where consented_at >= p_since),
    'consentsBySource', coalesce((select pg_catalog.jsonb_object_agg(source, n) from (select source, pg_catalog.count(*) n from public.web_push_consents where consented_at >= p_since group by 1) x), '{}'::jsonb),
    'activeSubscribers', (select pg_catalog.count(*) from public.web_push_consents cs where exists (select 1 from public.push_subscriptions p where p.app_user_id = cs.app_user_id and p.disabled_at is null)),
    'turnedOff', (select pg_catalog.count(*) from public.web_push_consents cs where cs.consented_at >= p_since and not exists (select 1 from public.push_subscriptions p where p.app_user_id = cs.app_user_id and p.disabled_at is null)),
    'sent', (select pg_catalog.count(*) from public.web_push_digests where status = 'sent' and sent_at >= p_since),
    'opened', (select pg_catalog.count(*) from public.web_push_digests where status = 'sent' and sent_at >= p_since and clicked_at is not null),
    'openedWithin24h', (select pg_catalog.count(*) from public.web_push_digests where status = 'sent' and sent_at >= p_since and clicked_at <= sent_at + interval '24 hours'),
    'failed', (select pg_catalog.count(*) from public.web_push_digests where status = 'failed' and claimed_at >= p_since),
    'nextDayReturnByArm', coalesce((select pg_catalog.jsonb_object_agg('arm' || arm, pg_catalog.jsonb_build_object('members', members, 'returned', returned)) from (
      select public.web_push_arm(u.id) arm, pg_catalog.count(*) members,
        pg_catalog.count(*) filter (where exists (select 1 from public.fan_product_events e where e.app_user_id = u.id and e.occurred_at >= u.created_at + interval '20 hours')) returned
      from public.app_users u where u.created_at >= p_since and u.created_at < pg_catalog.now() - interval '48 hours' group by 1) x), '{}'::jsonb))
$$;

revoke all on function public.web_push_arm(uuid), public.web_push_record_consent(uuid, text, text), public.web_push_plain_text(jsonb, integer),
  public.claim_web_push_digests(text, integer, integer, timestamptz), public.finish_web_push_digest(uuid, text, boolean, text),
  public.web_push_record_click(uuid), public.web_push_report(timestamptz) from public, anon, authenticated;
grant execute on function public.web_push_arm(uuid), public.web_push_record_consent(uuid, text, text), public.web_push_plain_text(jsonb, integer),
  public.claim_web_push_digests(text, integer, integer, timestamptz), public.finish_web_push_digest(uuid, text, boolean, text),
  public.web_push_record_click(uuid), public.web_push_report(timestamptz) to service_role;
grant select, insert, update on public.web_push_consents, public.web_push_digests to service_role;
grant select on public.web_push_settings to service_role;
commit;
