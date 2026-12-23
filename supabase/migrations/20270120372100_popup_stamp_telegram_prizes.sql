-- Pop-up stamp tour R3: an operator Telegram line for every stamp and every lucky-draw entry, the brand key in the
-- check-in answer (the route pays the event_checkin points per booth), and the prize photos and order of the R4 design.
-- The Telegram line is written in the same transaction as the stamp, so a failed send never undoes a check-in.
-- It carries no email, name or phone: only the first letter of the nickname, the brand and the counts.
begin;

create table public.popup_stamp_telegram_deliveries (
  id uuid primary key default extensions.gen_random_uuid(),
  tour_slug text not null references public.popup_stamp_tours(slug) on delete cascade,
  body text not null check (length(body) between 1 and 400),
  created_at timestamptz not null default clock_timestamp(),
  state text not null default 'pending' check (state in ('pending', 'claimed', 'sending', 'sent', 'failed', 'unknown')),
  attempts integer not null default 0 check (attempts between 0 and 5),
  next_retry_at timestamptz not null default clock_timestamp(),
  claim_token uuid,
  lease_until timestamptz,
  chat_id text,
  message_id bigint check (message_id > 0),
  finished_at timestamptz,
  reason text check (reason in ('sent', 'rate_limited', 'provider_rejected', 'delivery_unknown'))
);
alter table public.popup_stamp_telegram_deliveries enable row level security;
alter table public.popup_stamp_telegram_deliveries force row level security;
create index popup_stamp_telegram_due on public.popup_stamp_telegram_deliveries(next_retry_at) where state in ('pending', 'claimed', 'sending');

-- Same rules as before (one stamp per booth, wrong-code pause, automatic entry at the last booth); adds brandKey to the answer
-- and queues the operator lines.
create or replace function public.popup_stamp_check_in(p_user uuid, p_slug text, p_code text, p_method text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  tour public.popup_stamp_tours;
  booth public.popup_stamp_booths;
  normalized text := upper(btrim(coalesce(p_code, '')));
  wrong integer;
  inserted integer;
  stamped integer;
  total integer;
  newly_entered boolean := false;
  who text;
  today_count integer;
  entry_count integer;
begin
  if p_user is null or p_method not in ('code', 'qr') then raise exception 'POPUP_STAMP_INVALID_REQUEST'; end if;
  select * into tour from public.popup_stamp_tours where slug = p_slug;
  if not found then raise exception 'POPUP_STAMP_NOT_FOUND'; end if;
  if clock_timestamp() < tour.starts_at or clock_timestamp() >= tour.ends_at then
    return jsonb_build_object('status', 'closed');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('popup_stamp:' || p_slug || ':' || p_user::text, 0));
  select count(*) into wrong from public.popup_stamp_wrong_codes
    where app_user_id = p_user and tour_slug = p_slug and created_at > clock_timestamp() - interval '10 minutes';
  if wrong >= 8 then return jsonb_build_object('status', 'rate_limited'); end if;
  select * into booth from public.popup_stamp_booths where tour_slug = p_slug and code = normalized;
  if not found then
    insert into public.popup_stamp_wrong_codes(tour_slug, app_user_id) values (p_slug, p_user);
    return jsonb_build_object('status', 'wrong_code', 'attemptsLeft', greatest(0, 7 - wrong));
  end if;
  insert into public.popup_stamp_checkins(tour_slug, position, app_user_id, method)
    values (p_slug, booth.position, p_user, p_method) on conflict do nothing;
  get diagnostics inserted = row_count;
  select count(*) into stamped from public.popup_stamp_checkins where tour_slug = p_slug and app_user_id = p_user;
  select count(*) into total from public.popup_stamp_booths where tour_slug = p_slug;
  if stamped = total then
    insert into public.popup_stamp_entries(tour_slug, app_user_id) values (p_slug, p_user) on conflict do nothing;
    get diagnostics newly_entered = row_count;
  end if;
  if inserted = 1 then
    select coalesce(nullif(left(btrim(p.nickname), 1), ''), '?') || '***' into who
      from public.user_profiles p where p.app_user_id = p_user;
    select count(*) into today_count from public.popup_stamp_checkins c
      where c.tour_slug = p_slug
        and (c.created_at at time zone 'Asia/Seoul')::date = (clock_timestamp() at time zone 'Asia/Seoul')::date;
    insert into public.popup_stamp_telegram_deliveries(tour_slug, body) values (p_slug,
      format('[FLENO 팝업] 스탬프 %s/%s · %s · %s · 오늘 누적 출석 %s', stamped, total, booth.brand_name, coalesce(who, '?***'), today_count));
    if newly_entered then
      select count(*) into entry_count from public.popup_stamp_entries where tour_slug = p_slug;
      insert into public.popup_stamp_telegram_deliveries(tour_slug, body) values (p_slug,
        format('[FLENO 팝업] 럭키드로우 응모 완료 · 누적 응모 %s', entry_count));
    end if;
  end if;
  return jsonb_build_object('status', case when inserted = 1 then 'checked_in' else 'already' end,
    'position', booth.position, 'brandKey', booth.brand_key, 'brandName', booth.brand_name, 'stamped', stamped, 'total', total,
    'entered', stamped = total, 'newlyEntered', newly_entered);
end $$;

-- Claim / begin / finish, the same fencing as the RUNMUSIC lines: a crash after begin may have reached Telegram, so it becomes
-- 'unknown' and is never sent again; a throttle waits for retry_after and tries again up to five times.
create function public.claim_popup_stamp_telegram_delivery()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.popup_stamp_telegram_deliveries%rowtype; ts timestamptz := clock_timestamp();
begin
  update public.popup_stamp_telegram_deliveries set state = 'unknown', reason = 'delivery_unknown', finished_at = ts,
    claim_token = null, lease_until = null where state = 'sending' and lease_until <= ts;
  select * into d from public.popup_stamp_telegram_deliveries
    where attempts < 5 and ((state = 'pending' and next_retry_at <= ts) or (state = 'claimed' and lease_until <= ts))
    order by next_retry_at, created_at, id for update skip locked limit 1;
  if not found then return null; end if;
  update public.popup_stamp_telegram_deliveries set state = 'claimed', claim_token = extensions.gen_random_uuid(),
    lease_until = ts + interval '60 seconds' where id = d.id returning * into d;
  return jsonb_build_object('id', d.id, 'claimToken', d.claim_token);
end $$;

create function public.begin_popup_stamp_telegram_delivery(p_delivery_id uuid, p_claim_token uuid, p_chat_id text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare d public.popup_stamp_telegram_deliveries%rowtype; ts timestamptz := clock_timestamp();
begin
  if p_chat_id is null or p_chat_id !~ '^-[0-9]{1,20}$' then raise exception 'POPUP_STAMP_INVALID_REQUEST'; end if;
  select * into d from public.popup_stamp_telegram_deliveries where id = p_delivery_id for update;
  if not found or d.state <> 'claimed' or d.claim_token is distinct from p_claim_token or d.lease_until <= ts then return null; end if;
  update public.popup_stamp_telegram_deliveries set state = 'sending', attempts = attempts + 1, chat_id = p_chat_id,
    lease_until = ts + interval '60 seconds' where id = d.id;
  return jsonb_build_object('body', d.body);
end $$;

create function public.finish_popup_stamp_telegram_delivery(p_delivery_id uuid, p_claim_token uuid, p_outcome text,
  p_message_id bigint default null, p_retry_after integer default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare d public.popup_stamp_telegram_deliveries%rowtype; ts timestamptz := clock_timestamp(); new_state text;
begin
  if p_outcome is null or p_outcome not in ('sent', 'throttled', 'rejected', 'unknown')
    or (p_outcome = 'sent' and (p_message_id is null or p_message_id <= 0)) then
    raise exception 'POPUP_STAMP_INVALID_REQUEST';
  end if;
  select * into d from public.popup_stamp_telegram_deliveries where id = p_delivery_id for update;
  if not found or d.state <> 'sending' or d.claim_token is distinct from p_claim_token then return false; end if;
  if d.lease_until <= ts then
    update public.popup_stamp_telegram_deliveries set state = 'unknown', reason = 'delivery_unknown', finished_at = ts,
      claim_token = null, lease_until = null where id = d.id;
    return false;
  end if;
  new_state := case p_outcome when 'sent' then 'sent' when 'throttled' then case when d.attempts < 5 then 'pending' else 'failed' end
    when 'unknown' then 'unknown' else 'failed' end;
  update public.popup_stamp_telegram_deliveries set state = new_state,
    reason = case p_outcome when 'sent' then 'sent' when 'throttled' then 'rate_limited' when 'rejected' then 'provider_rejected' else 'delivery_unknown' end,
    message_id = case when p_outcome = 'sent' then p_message_id end,
    next_retry_at = case when new_state = 'pending' then ts + make_interval(secs => greatest(1, least(coalesce(p_retry_after, 60), 86400))) else next_retry_at end,
    finished_at = case when new_state <> 'pending' then ts end, claim_token = null, lease_until = null
  where id = d.id;
  return true;
end $$;

-- The fan page a notice's reactions and comments pay through, when the notice belongs to a pop-up tour (null otherwise).
create function public.popup_stamp_notice_host(p_notice_slug text)
returns text language sql stable security definer set search_path = '' as $$
  select t.host_page_slug from public.popup_stamp_tours t where t.notice_slug = p_notice_slug and t.host_page_slug is not null limit 1
$$;

-- R4 design order and real product photos for all six prizes (no winners drawn yet; positions are only referenced by winners).
do $$
begin
  if exists (select 1 from public.popup_stamp_winners where tour_slug = 'fleno-holiday-2026') then return; end if;
  update public.popup_stamp_prizes set position = position + 20 where tour_slug = 'fleno-holiday-2026';
  update public.popup_stamp_prizes p set position = v.next_position, image_url = v.image_url
  from (values
    ('fleno', 'Wire Oversized Shirt', 1, '/images/events/fleno-holiday-2026/prize-fleno-wire-shirt-v2.webp'),
    ('fleno', 'Basic Logo T-shirt', 2, '/images/events/fleno-holiday-2026/prize-fleno-basic-tee-v2.webp'),
    ('le-yiel', 'Muffler', 3, '/images/events/fleno-holiday-2026/prize-le-yiel-muffler-v2.webp'),
    ('f8ke-chemical-club', 'Bandana', 4, '/images/events/fleno-holiday-2026/prize-f8ke-bandana-v2.webp'),
    ('tose', 'T-shirt', 5, '/images/events/fleno-holiday-2026/prize-tose-tee-v2.webp'),
    ('lunecave', 'T-shirt', 6, '/images/events/fleno-holiday-2026/prize-lunecave-tee-v2.webp')
  ) as v(brand_key, item_name, next_position, image_url)
  where p.tour_slug = 'fleno-holiday-2026' and p.brand_key = v.brand_key and p.item_name = v.item_name;
end $$;

do $$
declare
  role_name text;
  function_name text;
  functions text[] := array[
    'public.popup_stamp_check_in(uuid,text,text,text)',
    'public.claim_popup_stamp_telegram_delivery()',
    'public.begin_popup_stamp_telegram_delivery(uuid,uuid,text)',
    'public.finish_popup_stamp_telegram_delivery(uuid,uuid,text,bigint,integer)',
    'public.popup_stamp_notice_host(text)'
  ];
begin
  execute 'revoke all on public.popup_stamp_telegram_deliveries from public';
  foreach function_name in array functions loop
    execute format('revoke all on function %s from public', function_name);
  end loop;
  for role_name in select rolname from pg_catalog.pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on public.popup_stamp_telegram_deliveries from %I', role_name);
    foreach function_name in array functions loop
      execute format('revoke all on function %s from %I', function_name, role_name);
      if role_name = 'service_role' then
        execute format('grant execute on function %s to %I', function_name, role_name);
      end if;
    end loop;
  end loop;
end $$;
commit;
