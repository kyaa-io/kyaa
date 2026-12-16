-- kyaa wave round 2 (2026-12-26 volunteer visit) applications.
-- Public submit through the app server only (service_role). No mail or Telegram alert: contact details stay in this table.
create table public.wave_volunteer_applications (
  id uuid primary key,
  round smallint not null default 2 check(round=2),
  locale text not null check(locale in ('ko','en')),
  name text not null check(char_length(name) between 1 and 80 and name !~ '[[:cntrl:]]'),
  phone_e164 text not null check(phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  email_normalized text not null check(char_length(email_normalized)<=254 and email_normalized=lower(email_normalized) and email_normalized ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  affiliation text not null check(char_length(affiliation) between 1 and 120 and affiliation !~ '[[:cntrl:]]'),
  sponsor_intent boolean not null,
  consented_at timestamptz not null default clock_timestamp(),
  ip_hash text not null check(ip_hash ~ '^[0-9a-f]{64}$'),
  payload_hash text not null check(payload_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp(),
  unique(round,email_normalized,phone_e164)
);

create table public.wave_volunteer_rate_limits (
  ip_hash text primary key check(ip_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  submission_count integer not null check(submission_count>0)
);

create table public.wave_volunteer_idempotency (
  id uuid primary key,
  payload_hash text not null check(payload_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp()
);

alter table public.wave_volunteer_applications enable row level security;
alter table public.wave_volunteer_applications force row level security;
alter table public.wave_volunteer_rate_limits enable row level security;
alter table public.wave_volunteer_rate_limits force row level security;
alter table public.wave_volunteer_idempotency enable row level security;
alter table public.wave_volunteer_idempotency force row level security;
revoke all on public.wave_volunteer_applications,public.wave_volunteer_rate_limits,public.wave_volunteer_idempotency from public,anon,authenticated,service_role;

-- The page asks this before drawing the form: an app deployed before this migration gets "function not found" and shows "applications open soon".
create function public.wave_volunteer_applications_open() returns boolean
language sql stable security definer set search_path='' as $$select clock_timestamp()<'2026-12-26 00:00:00+09'::timestamptz$$;

create function public.submit_wave_volunteer_application(
  p_id uuid,p_locale text,p_name text,p_phone_e164 text,p_email text,p_affiliation text,p_sponsor_intent boolean,p_consent boolean,
  p_ip_hash text,p_payload_hash text
) returns boolean language plpgsql security definer set search_path=pg_catalog,public as $$
declare old_hash text; total integer; now_at timestamptz:=clock_timestamp();
begin
  if now_at>='2026-12-26 00:00:00+09'::timestamptz then raise exception 'VOLUNTEER_CLOSED'; end if;
  if p_id is null or p_locale is null or p_locale not in ('ko','en') or p_consent is distinct from true or p_sponsor_intent is null
    or p_name is null or char_length(btrim(p_name)) not between 1 and 80 or p_name ~ '[[:cntrl:]]'
    or p_phone_e164 is null or p_phone_e164 !~ '^\+[1-9][0-9]{7,14}$'
    or p_affiliation is null or char_length(btrim(p_affiliation)) not between 1 and 120 or p_affiliation ~ '[[:cntrl:]]'
    or p_email is null or p_email<>lower(p_email) or char_length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or p_email ~ '[[:cntrl:]]'
    or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' or p_payload_hash is null or p_payload_hash !~ '^[0-9a-f]{64}$'
  then raise exception 'VOLUNTEER_INVALID'; end if;

  -- ponytail: one lock for a single small event; shard only if contention is measured.
  perform pg_advisory_xact_lock(12262026,2);
  select payload_hash into old_hash from public.wave_volunteer_idempotency where id=p_id;
  if found then
    if old_hash<>p_payload_hash then raise exception 'VOLUNTEER_IDEMPOTENCY_CONFLICT'; end if;
    return true;
  end if;

  -- Every new key spends the request budget before the contact lookup, so existing contacts cannot be enumerated.
  insert into public.wave_volunteer_rate_limits(ip_hash,window_started_at,submission_count)
  values(p_ip_hash,now_at,1)
  on conflict(ip_hash) do update set
    window_started_at=case when public.wave_volunteer_rate_limits.window_started_at<=now_at-interval '1 hour' then now_at else public.wave_volunteer_rate_limits.window_started_at end,
    submission_count=case when public.wave_volunteer_rate_limits.window_started_at<=now_at-interval '1 hour' then 1 else public.wave_volunteer_rate_limits.submission_count+1 end;
  select submission_count into total from public.wave_volunteer_rate_limits where ip_hash=p_ip_hash;
  if total>5 then raise exception 'VOLUNTEER_RATE_LIMITED'; end if;
  insert into public.wave_volunteer_idempotency(id,payload_hash) values(p_id,p_payload_hash);
  if exists(select 1 from public.wave_volunteer_applications where round=2 and email_normalized=p_email and phone_e164=p_phone_e164) then return true; end if;

  insert into public.wave_volunteer_applications(id,locale,name,phone_e164,email_normalized,affiliation,sponsor_intent,ip_hash,payload_hash)
  values(p_id,p_locale,btrim(p_name),p_phone_e164,p_email,btrim(p_affiliation),p_sponsor_intent,p_ip_hash,p_payload_hash);
  return true;
end $$;

-- Read-only roster for admins; request hashes stay private.
create function public.list_admin_wave_volunteer_applications(
  p_actor_app_user_id uuid, p_actor_admin_allowlist_id uuid
) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  begin
    perform public.assert_active_admin(p_actor_app_user_id,p_actor_admin_allowlist_id,false);
  exception when others then
    raise exception 'VOLUNTEER_ADMIN_FORBIDDEN' using errcode='42501';
  end;
  return jsonb_build_object('applicants',coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',a.id,'round',a.round,'name',a.name,'affiliation',a.affiliation,
      'phone',a.phone_e164,'email',a.email_normalized,'sponsorIntent',a.sponsor_intent,
      'createdAt',a.created_at
    ) order by a.created_at desc,a.id desc)
    from public.wave_volunteer_applications a
  ),'[]'::jsonb));
end $$;

revoke all on function public.wave_volunteer_applications_open() from public,anon,authenticated,service_role;
revoke all on function public.submit_wave_volunteer_application(uuid,text,text,text,text,text,boolean,boolean,text,text) from public,anon,authenticated,service_role;
revoke all on function public.list_admin_wave_volunteer_applications(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.wave_volunteer_applications_open() to service_role;
grant execute on function public.submit_wave_volunteer_application(uuid,text,text,text,text,text,boolean,boolean,text,text) to service_role;
grant execute on function public.list_admin_wave_volunteer_applications(uuid,uuid) to service_role;
