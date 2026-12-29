-- Rollback of 20270120553000_kpex_fanpage.sql. Removes the KPEX creator row, its notices and schedule, and the ticket-alert tables (the saved emails are lost).
begin;
drop function if exists public.submit_kpex_ticket_alert(text,text,boolean,text,text);
drop function if exists public.set_kpex_fanpage_public(boolean);
drop table if exists public.kpex_ticket_alerts;
drop table if exists public.kpex_ticket_alert_rate_limits;
do $undo$
declare v_creator uuid;
begin
  select id into v_creator from public.celebrities where slug='kpex';
  if v_creator is null then return; end if;
  delete from public.group_pages where celebrity_id=v_creator;
  delete from public.celebrity_notice_localizations where notice_id in (select id from public.celebrity_notices where celebrity_id=v_creator);
  delete from public.celebrity_notices where celebrity_id=v_creator;
  delete from public.celebrity_schedules where celebrity_id=v_creator;
  delete from public.celebrity_localizations where celebrity_id=v_creator;
  delete from public.celebrities where id=v_creator;
end
$undo$;
commit;
