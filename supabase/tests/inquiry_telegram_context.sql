begin;
create function pg_temp.expect(ok boolean,label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'FAIL %',label; end if; end $$;
insert into public.telegram_alert_settings(singleton) values(true) on conflict do nothing;
select public.configure_telegram_alerts('-1001234567890',true);
update public.telegram_alert_settings set activated_at='2000-01-01';
delete from public.telegram_alert_outbox;

-- New inquiry: type, company and a masked 80-character excerpt reach the operator room; contact details do not.
create temp table business_inquiries as select * from public.business_inquiries with no data;
create trigger capture after insert or update on business_inquiries for each row execute function public.capture_telegram_activity();
insert into business_inquiries(id,status,created_at,inquiry_type,company,message) values(gen_random_uuid(),'pending',clock_timestamp(),'partner','  Acme    Studio  ',
  E'안녕하세요 hello@acme.example 입니다.\n연락처 010-1234-5678 또는 01012345678 로 연락 주세요. 협업 일정과 예산을 의논하고 싶어요. 아주 긴 문장이 이어집니다 아주 긴 문장이 이어집니다');
select pg_temp.expect((select count(*)=1 from public.telegram_alert_outbox where kind='business_received'),'received captured');
select pg_temp.expect((select activity_context like '파트너 협업 · Acme Studio · 안녕하세요 [이메일] 입니다. 연락처 [번호] 또는 [번호] 로%' from public.telegram_alert_outbox where kind='business_received'),'received context masked');
select pg_temp.expect((select char_length(activity_context)<=160 and activity_context not like '%@%' and activity_context !~ '[0-9]{4}' from public.telegram_alert_outbox where kind='business_received'),'received context short and free of contact details');
-- Rows with no payload (a sent row, or a bare legacy row) still produce the alert.
insert into business_inquiries(id,status,created_at) values(gen_random_uuid(),'pending',clock_timestamp());
select pg_temp.expect((select count(*)=2 and bool_or(activity_context='문의') from public.telegram_alert_outbox where kind='business_received'),'bare row captured');

-- Failure and unknown outcome keep the reason first and add type and company.
update business_inquiries set status='delivery_unknown' where company is not null;
select pg_temp.expect((select count(*)=1 and min(activity_context)='전송 결과 불명 · 중복 재발송 전 확인 · 파트너 협업 · Acme Studio' from public.telegram_alert_outbox where kind='business_failed'),'unknown outcome context');

-- A later SES bounce, delay, complaint or reject for a stored inquiry mail raises one warning per mail and event type.
insert into public.business_inquiries(id,locale,status,created_at,inquiry_type,ip_hash,payload_hash,provider_message_id)
  values(gen_random_uuid(),'ko','sent',timestamptz '2026-12-05 03:04:00+09','creator',repeat('a',64),repeat('b',64),'ses-inquiry-1');
delete from public.telegram_alert_outbox;
insert into public.email_delivery_events(sns_message_id,event_type,provider_message_id,match_status,occurred_at) values('sns-i-1','delivery','ses-inquiry-1','unmatched',now());
select pg_temp.expect((select count(*)=0 from public.telegram_alert_outbox),'delivery is not an alert');
insert into public.email_delivery_events(sns_message_id,event_type,bounce_type,provider_message_id,match_status,occurred_at) values('sns-i-2','bounce','Permanent','ses-inquiry-1','unmatched',now());
select pg_temp.expect((select count(*)=1 and min(activity_context)='메일 반송 · 팬 활동 · 12/05 03:04 접수' from public.telegram_alert_outbox where kind='business_failed'),'bounce alert');
insert into public.email_delivery_events(sns_message_id,event_type,provider_message_id,match_status,occurred_at) values('sns-i-3','bounce','ses-inquiry-1','unmatched',now());
select pg_temp.expect((select count(*)=1 from public.telegram_alert_outbox where kind='business_failed'),'second bounce of the same mail deduped');
insert into public.email_delivery_events(sns_message_id,event_type,provider_message_id,match_status,occurred_at) values('sns-i-4','delivery_delay','ses-inquiry-1','unmatched',now());
select pg_temp.expect((select count(*)=2 and bool_or(activity_context like '메일 전달 지연 · 수신 서버 확인 · 팬 활동%') from public.telegram_alert_outbox where kind='business_failed'),'delay alert');
insert into public.email_delivery_events(sns_message_id,event_type,provider_message_id,match_status,occurred_at) values('sns-i-5','bounce','not-an-inquiry','unmatched',now());
select pg_temp.expect((select count(*)=2 from public.telegram_alert_outbox where kind='business_failed'),'other mail is ignored');

-- An alert that cannot be written never stops SES feedback from being recorded.
alter table public.telegram_alert_outbox add constraint tmp_alert_refuses check (kind<>'business_failed') not valid;
insert into public.email_delivery_events(sns_message_id,event_type,provider_message_id,match_status,occurred_at) values('sns-i-6','complaint','ses-inquiry-1','unmatched',now());
select pg_temp.expect((select count(*)=1 from public.email_delivery_events where sns_message_id='sns-i-6'),'feedback still recorded when the alert fails');
select pg_temp.expect((select count(*)=2 from public.telegram_alert_outbox where kind='business_failed'),'no alert row from the failed write');
rollback;
