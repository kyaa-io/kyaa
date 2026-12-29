-- KPEX-FANPAGE-LEADFORM-MAP-R2-1229: KPEX leads are mailed through the partner inquiry queue, so each of them also sat in
-- business_inquiries and used up the 100-a-day limit of the other inquiry forms. That limit now leaves KPEX leads out, and
-- KPEX leads get a 100-a-day limit of their own. Everything else in the three functions is unchanged.
-- create or replace keeps the grants. Rollback: supabase/rollback/20270120584000_kpex_lead_quota.sql.
begin;
set local lock_timeout = '5s';

create or replace function public.submit_business_inquiry(p_id uuid,p_locale text,p_name text,p_company text,p_email text,p_message text,p_consent boolean,p_ip_hash text,p_payload_hash text)
returns boolean language plpgsql security definer set search_path = pg_catalog,public as $$
declare old_hash text;
begin
  if p_id is null or p_locale is null or p_locale not in ('ko','en') or p_consent is distinct from true
    or p_name is null or char_length(btrim(p_name)) not between 1 and 80 or p_name ~ '[[:cntrl:]]'
    or p_company is null or char_length(btrim(p_company)) not between 1 and 120 or p_company ~ '[[:cntrl:]]'
    or p_email is null or char_length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or p_email ~ '[[:cntrl:]]'
    or p_message is null or char_length(btrim(p_message)) not between 1 and 4000
    or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' or p_payload_hash is null or p_payload_hash !~ '^[0-9a-f]{64}$'
  then raise exception 'INQUIRY_INVALID'; end if;
  -- One global lock is small and bounded (at most 100 new submissions/day).
  -- It serializes idempotency and BOTH limits without race-prone count/insert gaps.
  perform pg_advisory_xact_lock(9102026,1300);
  select payload_hash into old_hash from public.business_inquiries where id=p_id;
  if found then
    if old_hash<>p_payload_hash then raise exception 'INQUIRY_IDEMPOTENCY_CONFLICT'; end if;
    return true;
  end if;
  if (select count(*) from public.business_inquiries where ip_hash=p_ip_hash and created_at>now()-interval '1 hour')>=3
    or (select count(*) from public.business_inquiries b where b.created_at>now()-interval '24 hours'
      and not exists(select 1 from public.kpex_leads k where k.id=b.id))>=100
  then raise exception 'INQUIRY_RATE_LIMITED'; end if;
  insert into public.business_inquiries(id,locale,contact_name,company,email,message,ip_hash,payload_hash)
    values(p_id,p_locale,btrim(p_name),btrim(p_company),p_email,btrim(p_message),p_ip_hash,p_payload_hash);
  return false;
end $$;

create or replace function public.submit_categorized_business_inquiry(
  p_id uuid,
  p_locale text,
  p_name text,
  p_company text,
  p_email text,
  p_message text,
  p_consent boolean,
  p_ip_hash text,
  p_payload_hash text,
  p_inquiry_type text
)
returns boolean language plpgsql security definer set search_path = pg_catalog,public as $$
declare old_hash text; old_type text;
begin
  if p_id is null or p_locale is null or p_locale not in ('ko','en') or p_consent is distinct from true
    or p_inquiry_type is null or p_inquiry_type not in ('creator','partner','wave_creator','wave_partner')
    or p_name is null or char_length(btrim(p_name)) not between 1 and 80 or p_name ~ '[[:cntrl:]]'
    or p_company is null or char_length(btrim(p_company)) not between 1 and 120 or p_company ~ '[[:cntrl:]]'
    or p_email is null or char_length(p_email)>254 or p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or p_email ~ '[[:cntrl:]]'
    or p_message is null or char_length(btrim(p_message)) not between 1 and 4000
    or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$' or p_payload_hash is null or p_payload_hash !~ '^[0-9a-f]{64}$'
  then raise exception 'INQUIRY_INVALID'; end if;

  -- This is the same shared lock and quota window as the legacy RPC.
  perform pg_advisory_xact_lock(9102026,1300);
  select payload_hash,inquiry_type into old_hash,old_type from public.business_inquiries where id=p_id;
  if found then
    if old_hash<>p_payload_hash or old_type<>p_inquiry_type then raise exception 'INQUIRY_IDEMPOTENCY_CONFLICT'; end if;
    return true;
  end if;
  if (select count(*) from public.business_inquiries where ip_hash=p_ip_hash and created_at>now()-interval '1 hour')>=3
    or (select count(*) from public.business_inquiries b where b.created_at>now()-interval '24 hours'
      and not exists(select 1 from public.kpex_leads k where k.id=b.id))>=100
  then raise exception 'INQUIRY_RATE_LIMITED'; end if;
  insert into public.business_inquiries(id,locale,contact_name,company,email,message,ip_hash,payload_hash,inquiry_type)
    values(p_id,p_locale,btrim(p_name),btrim(p_company),p_email,btrim(p_message),p_ip_hash,p_payload_hash,p_inquiry_type);
  return false;
end $$;

create or replace function public.submit_kpex_lead(
  p_id uuid,p_locale text,p_interest text,p_company text,p_name text,p_email text,p_phone text,p_categories text[],p_message text,
  p_consent boolean,p_consent_version text,p_utm_source text,p_utm_medium text,p_utm_campaign text,p_utm_content text,
  p_mail_message text,p_ip_hash text,p_payload_hash text
) returns text language plpgsql security definer set search_path=pg_catalog,public as $$
declare old_hash text;
begin
  if p_id is null or p_consent is distinct from true or p_email is null or p_email<>lower(p_email)
    or p_payload_hash is null or p_ip_hash is null or p_ip_hash !~ '^[0-9a-f]{64}$'
  then raise exception 'INQUIRY_INVALID'; end if;
  if not exists(select 1 from public.celebrities where slug='kpex' and status='published' and archived_at is null) then raise exception 'KPEX_NOT_OPEN'; end if;

  -- The same lock as the inquiry functions, so the checks below and the insert cannot interleave.
  perform pg_advisory_xact_lock(9102026,1300);
  select payload_hash into old_hash from public.kpex_leads where id=p_id;
  if found then
    if old_hash<>p_payload_hash then raise exception 'INQUIRY_IDEMPOTENCY_CONFLICT'; end if;
    return 'accepted';
  end if;
  -- Before the repeat check, so "duplicate" cannot be used to probe addresses without limit.
  if (select count(*) from public.business_inquiries where ip_hash=p_ip_hash and created_at>now()-interval '1 hour')>=3
  then raise exception 'INQUIRY_RATE_LIMITED'; end if;
  if exists(select 1 from public.kpex_leads where email_normalized=p_email and interest=p_interest and created_at>now()-interval '24 hours') then return 'duplicate'; end if;
  -- KPEX has its own daily limit: its mail shares the partner queue but not the partner quota.
  if (select count(*) from public.kpex_leads where created_at>now()-interval '24 hours')>=100
  then raise exception 'INQUIRY_RATE_LIMITED'; end if;

  perform public.submit_categorized_business_inquiry(p_id,case when p_locale='ko' then 'ko' else 'en' end,p_name,p_company,p_email,p_mail_message,p_consent,p_ip_hash,p_payload_hash,'partner');
  insert into public.kpex_leads(id,locale,interest,company,contact_name,email_normalized,phone,categories,message,consent_text_version,utm_source,utm_medium,utm_campaign,utm_content,payload_hash)
    values(p_id,p_locale,p_interest,btrim(p_company),btrim(p_name),p_email,p_phone,coalesce(p_categories,'{}'),p_message,p_consent_version,p_utm_source,p_utm_medium,p_utm_campaign,p_utm_content,p_payload_hash);
  return 'accepted';
end $$;

commit;
