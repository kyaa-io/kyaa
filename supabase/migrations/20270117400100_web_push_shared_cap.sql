-- WEB-PUSH-ENABLE-1129 R2 and R3 (user 11/29, supervisor 11/29 and 11/30), on top of 20270117400000_web_push_digest.sql:
--   1. A post whose own text carries an advertising or sponsorship mark is never pushed.
--   2. One promotional push per member per local day, shared by the new-post digest and the older push queue
--      (LIVE, benefit news and so on). Notices about the member's own entry, win, receipt or reservation are outside the cap,
--      and so is the 10-minute reminder of a LIVE the member reserved (R3).
--   3. The push preview repeated every piece of post text: lax '$.**' returns each value twice. Strict returns it once.
begin;
set local lock_timeout = '5s';

create or replace function public.web_push_plain_text(p_doc jsonb, p_chars integer) returns text
language sql immutable set search_path = '' as $$
  select pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(
    coalesce(pg_catalog.string_agg(t.value #>> '{}', ' ' order by t.ord), ''), '\s+', ' ', 'g')), p_chars)
  from pg_catalog.jsonb_path_query(p_doc, 'strict $.**.text') with ordinality as t(value, ord)
$$;

-- Marks the writer puts on a post to say it is paid for. NFKC turns full-width ＃ and ＡＤ into # and AD.
-- A missed mark would send advertising without consent, a false hit only skips one push, so the list leans to skipping.
-- A fan's own birthday ad (#생일광고, "광고 걸어줘서 고마워") is not a mark and still goes out.
create function public.web_push_has_ad_mark(p_text text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(pg_catalog.regexp_replace(normalize(p_text, NFKC), U&'[\200B\200C\200D\2060\FEFF]', '', 'g') ~* any (array[
    -- hashtags
    '#(ad|ads|advertisement|sponsored|sponsor|sponsoredpost|sponsoredby[a-z0-9_]*|paidad|paidpromotion|paid_?partnership[a-z0-9_]*|ppl|pr)(?![a-z0-9_])',
    '#(유료)?광고(포함|입니다|임|글|협찬)?(?![가-힣a-z0-9_])',
    '#[가-힣a-z0-9_]*협찬',
    '#(제작지원|広告|广告|廣告)',
    -- bracketed labels
    '[\[(【〔<][[:space:]]*(광고|유료[[:space:]]*광고|협찬|광고[[:space:]]*/[[:space:]]*협찬|ad|pr|sponsored|広告|广告|廣告)[[:space:]]*[\])】〕>]',
    -- disclosure phrases
    '유료[[:space:]]*광고',
    'paid[[:space:]_-]*(partnership|promotion)',
    'sponsored[[:space:]]+by',
    '광고[[:space:]]*(를|가)?[[:space:]]*포함',
    '협찬[[:space:]]*(을|를)?[[:space:]]*(받|입니다|이에요|이야|제품|광고|by)',
    '(원고료|제작비|광고비)[[:space:]]*(를|을)?[[:space:]]*(지원|제공|받)',
    '(제품|서비스)[[:space:]]*(을|를)?[[:space:]]*(무료로|무상으로)?[[:space:]]*(제공|지원)[[:space:]]*받',
    '제작[[:space:]]*지원[[:space:]]*(을)?[[:space:]]*받'
  ]), false)
$$;

-- The whole original post: every language's title and full body, not only the preview. Text pieces are read once with
-- spaces between them and once joined, because bold or a link can cut one hashtag into two pieces.
create function public.web_push_notice_has_ad_mark(p_notice_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.celebrity_notice_localizations l
    where l.notice_id = p_notice_id
      and (public.web_push_has_ad_mark(l.title)
        or public.web_push_has_ad_mark(public.web_push_plain_text(l.body_json, 2147483647))
        or public.web_push_has_ad_mark((select pg_catalog.string_agg(t.value #>> '{}', '' order by t.ord)
             from pg_catalog.jsonb_path_query(l.body_json, 'strict $.**.text') with ordinality as t(value, ord))))
  )
$$;

-- The one promotional slot of a member's local day. The primary key is the cap.
create table public.web_push_daily_slots (
  app_user_id uuid not null references public.app_users(id) on delete cascade,
  local_date date not null,
  -- web_push_digests.id for a digest with posts; fan_notifications.id for the older queue, so all of one notice's devices share it.
  holder_id uuid not null,
  taken_at timestamptz not null default pg_catalog.clock_timestamp(),
  primary key (app_user_id, local_date)
);
create index web_push_daily_slots_holder_idx on public.web_push_daily_slots (holder_id);
alter table public.web_push_daily_slots enable row level security;
alter table public.web_push_daily_slots force row level security;
revoke all on public.web_push_daily_slots from public, anon, authenticated;

-- A raffle result alone is outside the cap, so "one digest a day" is no longer the rule. The slot table is.
drop index public.web_push_digests_one_per_day;

-- Kinds about the member's own win, receipt or reservation. Every other kind, including any added later, uses the slot.
-- live_10m is made only from the member's live_reservations (enqueue_due_fan_notifications). Like the others here it is
-- neither capped nor held at night: a LIVE reserved for the night is announced before it starts or not at all.
create function public.web_push_kind_is_transactional(p_kind text) returns boolean
language sql immutable set search_path = '' as $$
  select p_kind in ('benefit_won', 'recipient_information_required', 'fulfillment_meaningful_update',
    'live_reserved', 'live_changed', 'live_cancelled', 'live_10m')
$$;

-- Asked by the worker just before it sends one push of the older queue: 'allowed', 'capped' or 'quiet'.
create function public.web_push_take_daily_slot(p_delivery_id uuid, p_now timestamptz default pg_catalog.clock_timestamp())
returns text language plpgsql security definer set search_path = '' as $$
declare
  s public.web_push_settings%rowtype;
  v_user uuid; v_notification uuid; v_kind text; v_local timestamp;
begin
  select n.app_user_id, n.id, n.kind::text into v_user, v_notification, v_kind
    from public.notification_delivery_outbox o join public.fan_notifications n on n.id = o.notification_id
    where o.id = p_delivery_id;
  if not found or p_now is null then raise exception 'WEB_PUSH_SLOT_INVALID' using errcode = '22023'; end if;
  if public.web_push_kind_is_transactional(v_kind) then return 'allowed'; end if;
  select * into s from public.web_push_settings;
  -- A browser that said yes told us its time zone; older subscriptions are counted in Korea time.
  v_local := p_now at time zone coalesce((select c.time_zone from public.web_push_consents c where c.app_user_id = v_user), 'Asia/Seoul');
  if extract(hour from v_local) < s.quiet_end_hour or extract(hour from v_local) >= s.quiet_start_hour then return 'quiet'; end if;
  insert into public.web_push_daily_slots (app_user_id, local_date, holder_id, taken_at)
    values (v_user, v_local::date, v_notification, p_now) on conflict (app_user_id, local_date) do nothing;
  return case when exists (select 1 from public.web_push_daily_slots k
      where k.app_user_id = v_user and k.local_date = v_local::date and k.holder_id = v_notification)
    then 'allowed' else 'capped' end;
end $$;

-- The send failed. The day goes back unless another device of the same notice got it or is being sent now.
create function public.web_push_release_daily_slot(p_delivery_id uuid)
returns void language sql security definer set search_path = '' as $$
  delete from public.web_push_daily_slots k using public.notification_delivery_outbox o
  where o.id = p_delivery_id and k.holder_id = o.notification_id
    and not exists (select 1 from public.notification_delivery_outbox x
      where x.notification_id = o.notification_id and x.id <> o.id and x.status in ('sent', 'processing'))
$$;

create or replace function public.claim_web_push_digests(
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
    -- A failed try waits 30 minutes, and a day gets at most three tries.
    if exists (select 1 from public.web_push_digests d where d.app_user_id = c.app_user_id and d.local_date = v_date and d.status = 'failed' and d.claimed_at > p_now - interval '30 minutes')
       or (select pg_catalog.count(*) from public.web_push_digests d where d.app_user_id = c.app_user_id and d.local_date = v_date and d.status = 'failed') >= 3 then continue; end if;

    v_ad := s.post_requires_marketing_consent;
    v_post_count := 0; v_first_notice := null; v_cursor := null;
    -- With today's slot used, the posts are not read: the cursor stays and they go out in a later day's bundle.
    if not exists (select 1 from public.web_push_daily_slots k where k.app_user_id = c.app_user_id and k.local_date = v_date)
       and (not v_ad or coalesce((select pr.marketing_notifications from public.notification_preferences pr where pr.app_user_id = c.app_user_id), false)) then
      for n in
        select fn.created_at, (fn.payload ->> 'targetId')::uuid as notice_id
        from public.fan_notifications fn
        where fn.app_user_id = c.app_user_id and fn.kind::text = 'official_post' and fn.superseded_at is null
          and fn.created_at > c.post_cursor and fn.created_at > p_now - interval '48 hours' and fn.created_at <= p_now
        order by fn.created_at, fn.id
      loop
        -- The same visibility test the in-app notification uses, and the notice must still be live.
        -- Same audience as the in-app row: the creator's Fan Passport holder who can read the notice. Checked again here so a
        -- push can never reach someone the notice is not for, whatever rows exist. A marked ad is left out of the bundle.
        if exists (select 1 from public.celebrity_notices cn
                   join public.fan_passports fp on fp.celebrity_id = cn.celebrity_id and fp.app_user_id = c.app_user_id and fp.business_status = 'issued'
                   where cn.id = n.notice_id and cn.publication_status = 'published' and cn.archived_at is null)
           and public.fan_web_content_visible(c.app_user_id, 'notice', n.notice_id)
           and not public.web_push_notice_has_ad_mark(n.notice_id) then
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

    v_digest := extensions.gen_random_uuid();
    if v_post_count > 0 then
      insert into public.web_push_daily_slots (app_user_id, local_date, holder_id, taken_at)
        values (c.app_user_id, v_date, v_digest, p_now) on conflict (app_user_id, local_date) do nothing;
      -- The older queue took the slot a moment ago: keep the posts for later and send only a result, if there is one.
      if not found then v_post_count := 0; v_first_notice := null; v_cursor := null; end if;
    end if;

    if v_post_count = 0 and v_raffle is null then
      -- Nothing to say; skip past posts that are not to be pushed so they are not re-read every minute.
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

    insert into public.web_push_digests (id, app_user_id, local_date, status, post_count, raffle_event_id, target_path, advertising, post_cursor_before, worker_id, lease_expires_at, claimed_at)
    values (v_digest, c.app_user_id, v_date, 'sending', v_post_count, v_raffle, v_path, v_ad and v_post_count > 0, c.post_cursor, p_worker_id, p_now + pg_catalog.make_interval(secs => p_lease_seconds), p_now)
    on conflict do nothing;
    if not found then
      delete from public.web_push_daily_slots where holder_id = v_digest;
      continue;
    end if;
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

create or replace function public.finish_web_push_digest(p_digest_id uuid, p_worker_id text, p_delivered boolean, p_error text default null)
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
    -- Give the posts and the day's slot back so the next try (or the next day) still carries them.
    if d.post_count > 0 then
      delete from public.web_push_daily_slots where holder_id = d.id;
      update public.web_push_consents set post_cursor = least(post_cursor, d.post_cursor_before) where app_user_id = d.app_user_id;
    end if;
  end if;
  return true;
end $$;

revoke all on function public.web_push_has_ad_mark(text), public.web_push_notice_has_ad_mark(uuid), public.web_push_kind_is_transactional(text),
  public.web_push_take_daily_slot(uuid, timestamptz), public.web_push_release_daily_slot(uuid) from public, anon, authenticated;
grant execute on function public.web_push_has_ad_mark(text), public.web_push_notice_has_ad_mark(uuid), public.web_push_kind_is_transactional(text),
  public.web_push_take_daily_slot(uuid, timestamptz), public.web_push_release_daily_slot(uuid) to service_role;
notify pgrst, 'reload schema';
commit;
