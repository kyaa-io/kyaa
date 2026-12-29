-- Rollback of 20270120578000_kpex_leads.sql. The saved leads are lost. Mail already queued in business_inquiries stays.
-- Run the rollback of 20270120584000 first: the shared inquiry functions read kpex_leads.
begin;
drop function if exists public.submit_kpex_lead(uuid,text,text,text,text,text,text,text[],text,boolean,text,text,text,text,text,text,text,text);
drop table if exists public.kpex_leads;
update public.celebrity_schedules
  set starts_at='2027-05-29 10:00:00-04', ends_at='2027-05-31 16:00:00-04', revision=revision+1, updated_at=statement_timestamp()
  where idempotency_key='0f6a2f6e-7a3c-4f19-8d3a-5b2f9c1d7e10' and starts_at='2027-05-29 00:00:00-04';
commit;
