-- KPEX-FANPAGE-LEADFORM-MAP-1229: the KPEX recruiting form (broadcast sponsorship, brand booths) and the three-day schedule.
-- A lead is kept in kpex_leads. The operator mail goes through the existing partner inquiry queue (same recipients, same rate
-- limits, same worker), in the same transaction: a lead is never saved without its mail or mailed without being saved.
-- Rollback: supabase/rollback/20270120578000_kpex_leads.sql.
begin;
set local lock_timeout = '5s';

create table public.kpex_leads (
  id uuid primary key,
  locale text not null check(locale ~ '^[a-z]{2}(-[A-Za-z]{2,4})?$'),
  interest text not null check(interest in ('broadcast','booth','both','other')),
  company text not null check(char_length(company) between 1 and 120),
  contact_name text not null check(char_length(contact_name) between 1 and 80),
  email_normalized text not null check(char_length(email_normalized)<=254 and email_normalized=lower(email_normalized)),
  phone text check(char_length(phone) between 1 and 40),
  categories text[] not null default '{}' check(categories <@ array['kpop','kdrama','kcomics','kbeauty','kfood','kgaming','ktourism','kbusiness']::text[]),
  message text check(char_length(message) between 1 and 3000),
  consent_text_version text not null check(consent_text_version ~ '^[a-z0-9-]{1,40}$'),
  consented_at timestamptz not null default clock_timestamp(),
  utm_source text check(char_length(utm_source)<=200),
  utm_medium text check(char_length(utm_medium)<=200),
  utm_campaign text check(char_length(utm_campaign)<=200),
  utm_content text check(char_length(utm_content)<=200),
  payload_hash text not null check(payload_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default clock_timestamp()
);
create index kpex_leads_repeat_idx on public.kpex_leads(email_normalized,interest,created_at);

alter table public.kpex_leads enable row level security;
alter table public.kpex_leads force row level security;
revoke all on public.kpex_leads from public,anon,authenticated,service_role;

-- 'accepted': saved and queued for mail (or the same request sent again). 'duplicate': this address already asked about this
-- interest within a day; nothing new is saved or mailed.
create function public.submit_kpex_lead(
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

  perform public.submit_categorized_business_inquiry(p_id,case when p_locale='ko' then 'ko' else 'en' end,p_name,p_company,p_email,p_mail_message,p_consent,p_ip_hash,p_payload_hash,'partner');
  insert into public.kpex_leads(id,locale,interest,company,contact_name,email_normalized,phone,categories,message,consent_text_version,utm_source,utm_medium,utm_campaign,utm_content,payload_hash)
    values(p_id,p_locale,p_interest,btrim(p_company),btrim(p_name),p_email,p_phone,coalesce(p_categories,'{}'),p_message,p_consent_version,p_utm_source,p_utm_medium,p_utm_campaign,p_utm_content,p_payload_hash);
  return 'accepted';
end $$;
revoke all on function public.submit_kpex_lead(uuid,text,text,text,text,text,text,text[],text,boolean,text,text,text,text,text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.submit_kpex_lead(uuid,text,text,text,text,text,text,text[],text,boolean,text,text,text,text,text,text,text,text) to service_role;

-- KPEX 2027 runs May 29 to 31 in New York; no opening hours are fixed. Midnight to midnight in the venue's zone is how the
-- calendar reads an all-day event. The revision moves so that anyone who subscribed gets the corrected reminder.
update public.celebrity_schedules
  set starts_at='2027-05-29 00:00:00-04', ends_at='2027-06-01 00:00:00-04', revision=revision+1, updated_at=statement_timestamp()
  where idempotency_key='0f6a2f6e-7a3c-4f19-8d3a-5b2f9c1d7e10' and starts_at<>'2027-05-29 00:00:00-04';

commit;
