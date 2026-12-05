-- New business inquiries show their type, company and a short masked excerpt in the operator room, and a mail that
-- SES later reports as bounced, delayed, complained about or rejected raises the same warning. Mail sending is untouched.
begin;
set local lock_timeout='5s';

create function public.telegram_business_inquiry_context(p_type text, p_company text, p_message text, p_with_summary boolean)
returns text language sql immutable set search_path = '' as $$
  select pg_catalog.concat_ws(' · ',
    case p_type when 'fanmeeting' then '미국 팬미팅' when 'creator' then '팬 활동' when 'partner' then '파트너 협업'
      when 'wave_creator' then 'Wave 크리에이터' when 'wave_partner' then 'Wave 파트너십' else '문의' end,
    nullif(pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(coalesce(p_company, ''), '\s+', ' ', 'g')), 30), ''),
    case when p_with_summary then nullif(pg_catalog.left(pg_catalog.btrim(pg_catalog.regexp_replace(
      pg_catalog.regexp_replace(pg_catalog.regexp_replace(coalesce(p_message, ''),
        '[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+', '[이메일]', 'g'),
        '(\+?[0-9]{1,3}[ .-])?\(?[0-9]{2,4}\)?[ .-][0-9]{3,4}[ .-][0-9]{4}|[0-9]{10,11}', '[번호]', 'g'),
      '\s+', ' ', 'g')), 80), '') end)
$$;
revoke all on function public.telegram_business_inquiry_context(text, text, text, boolean) from public, anon, authenticated, service_role;

do $$
declare def text;
begin
  def := pg_catalog.pg_get_functiondef('public.capture_telegram_activity()'::regprocedure);
  if position($a$if tg_op='INSERT' then k:='business_received'; happened:=new.created_at;$a$ in def) = 0
    or position($a$else '메일 전송 거절' end;$a$ in def) = 0 then
    raise exception 'INQUIRY_TELEGRAM_PATCH_ANCHOR_MISSING';
  end if;
  def := replace(def, $a$if tg_op='INSERT' then k:='business_received'; happened:=new.created_at;$a$,
    $b$if tg_op='INSERT' then k:='business_received'; happened:=new.created_at;
        context:=public.telegram_business_inquiry_context(new.inquiry_type,new.company,new.message,true);$b$);
  def := replace(def, $a$else '메일 전송 거절' end;$a$,
    $b$else '메일 전송 거절' end||' · '||public.telegram_business_inquiry_context(new.inquiry_type,new.company,null,false);$b$);
  execute def;
end $$;

create function public.capture_business_inquiry_mail_alert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cfg public.telegram_alert_settings; inquiry record; reason text;
begin
  select * into cfg from public.telegram_alert_settings where singleton;
  if not coalesce(cfg.enabled, false) then return new; end if;
  select inquiry_type, created_at into inquiry from public.business_inquiries where provider_message_id = new.provider_message_id;
  if not found then return new; end if;
  reason := case new.event_type when 'bounce' then '메일 반송' when 'complaint' then '수신자 신고'
    when 'delivery_delay' then '메일 전달 지연 · 수신 서버 확인' else 'SES 발송 거부' end;
  insert into public.telegram_alert_outbox(kind, source_id, activation_id, chat_id, occurred_at, activity_context)
    values('business_failed', pg_catalog.md5('business_mail_event:' || new.provider_message_id || ':' || new.event_type)::uuid,
      cfg.activation_id, cfg.chat_id, pg_catalog.clock_timestamp(),
      pg_catalog.left(reason || ' · ' || public.telegram_business_inquiry_context(inquiry.inquiry_type, null, null, false)
        || ' · ' || pg_catalog.to_char(inquiry.created_at at time zone 'Asia/Seoul', 'MM/DD HH24:MI') || ' 접수', 160))
    on conflict (kind, source_id) do nothing;
  return new;
exception when others then
  raise log 'BUSINESS_INQUIRY_MAIL_ALERT_FAILED sqlstate=%', sqlstate;
  return new;
end $$;
revoke all on function public.capture_business_inquiry_mail_alert() from public, anon, authenticated, service_role;

create trigger email_delivery_events_business_inquiry_alert after insert on public.email_delivery_events
  for each row when (new.event_type in ('bounce', 'complaint', 'delivery_delay', 'reject') and new.provider_message_id is not null)
  execute function public.capture_business_inquiry_mail_alert();

commit;
