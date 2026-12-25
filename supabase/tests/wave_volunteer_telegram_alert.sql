select current_database()='byus_clean' as is_disposable_clean_db \gset
\if :is_disposable_clean_db
begin;

-- Sample values only. Three new applications, oldest first. They go straight into the table: the submit function
-- stops taking applications at 2026-12-26 00:00 KST, and this test is about the alert state, not about submitting.
insert into public.wave_volunteer_applications(id,locale,name,phone_e164,email_normalized,affiliation,sponsor_intent,sponsor_amount,ip_hash,payload_hash,created_at) values
  ('a1000000-0000-4000-8000-000000000001','ko','첫째 시험','+821000000001','alert1@example.com','시험 소속 1',true,30000,repeat('1',64),repeat('a',64),now()-interval '3 minutes'),
  ('a1000000-0000-4000-8000-000000000002','ko','둘째 시험','+821000000002','alert2@example.com','시험 소속 2',false,null,repeat('2',64),repeat('b',64),now()-interval '2 minutes'),
  ('a1000000-0000-4000-8000-000000000003','en','Third Test','+821000000003','alert3@example.com','Test Org 3',true,50000,repeat('3',64),repeat('c',64),now()-interval '1 minute');

do $$
declare claimed jsonb; again jsonb; ok boolean;
begin
  -- New rows start unsent.
  if (select count(*) from public.wave_volunteer_applications where telegram_notified_at is null)<>3 then raise exception 'new applications must start unsent'; end if;

  -- The claim takes the oldest rows first and honours the limit.
  claimed:=public.claim_wave_volunteer_telegram_alerts(2);
  if jsonb_array_length(claimed)<>2 or claimed->0->>'id'<>'a1000000-0000-4000-8000-000000000001' or claimed->1->>'id'<>'a1000000-0000-4000-8000-000000000002' then
    raise exception 'claim must return the two oldest rows, got %',claimed; end if;

  -- Only the fields the alert shows. No phone, email, hashes.
  if (select array_agg(k order by k collate "C") from jsonb_object_keys(claimed->0) k)<>array['affiliation','createdAt','id','name','round','sponsorIntent']::text[] then
    raise exception 'claim exposes unexpected fields: %',claimed->0; end if;
  if claimed::text ~* 'alert1@example|\+8210|ip_hash|payload_hash' then raise exception 'claim leaked contact data'; end if;
  if (claimed->0->>'sponsorIntent')<>'true' or (claimed->1->>'sponsorIntent')<>'false' then raise exception 'sponsor answer must follow the row'; end if;

  -- Rows under claim are not handed out twice; the next call gets the rest.
  again:=public.claim_wave_volunteer_telegram_alerts(5);
  if jsonb_array_length(again)<>1 or again->0->>'id'<>'a1000000-0000-4000-8000-000000000003' then raise exception 'claimed rows were handed out again: %',again; end if;
  if jsonb_array_length(public.claim_wave_volunteer_telegram_alerts(5))<>0 then raise exception 'nothing should be left to claim'; end if;

  -- Finish marks once.
  if not public.finish_wave_volunteer_telegram_alert('a1000000-0000-4000-8000-000000000001') then raise exception 'first finish must succeed'; end if;
  if public.finish_wave_volunteer_telegram_alert('a1000000-0000-4000-8000-000000000001') then raise exception 'second finish must report already sent'; end if;
  if public.finish_wave_volunteer_telegram_alert('a1000000-0000-4000-8000-0000000000ff') then raise exception 'unknown id must report false'; end if;

  -- A claim that never finished is taken again after the 2 minute hold, and counts as another try.
  update public.wave_volunteer_applications set telegram_claimed_at=clock_timestamp()-interval '3 minutes' where id='a1000000-0000-4000-8000-000000000002';
  again:=public.claim_wave_volunteer_telegram_alerts(5);
  if jsonb_array_length(again)<>1 or again->0->>'id'<>'a1000000-0000-4000-8000-000000000002' then raise exception 'expired claim must be retried: %',again; end if;
  if (select telegram_attempts from public.wave_volunteer_applications where id='a1000000-0000-4000-8000-000000000002')<>2 then raise exception 'retry must count attempts'; end if;

  -- After 5 tries the row is left alone.
  update public.wave_volunteer_applications set telegram_claimed_at=clock_timestamp()-interval '3 minutes',telegram_attempts=5 where id='a1000000-0000-4000-8000-000000000002';
  if jsonb_array_length(public.claim_wave_volunteer_telegram_alerts(5))<>0 then raise exception 'rows at 5 tries must not be claimed'; end if;

  -- Limit range.
  begin perform public.claim_wave_volunteer_telegram_alerts(0); raise exception 'limit 0 must fail';
  exception when others then if sqlerrm<>'VOLUNTEER_ALERT_INVALID' then raise; end if; end;
  begin perform public.claim_wave_volunteer_telegram_alerts(11); raise exception 'limit 11 must fail';
  exception when others then if sqlerrm<>'VOLUNTEER_ALERT_INVALID' then raise; end if; end;
end$$;

-- Only the app server role can run the alert functions.
do $$
begin
  if has_function_privilege('anon','public.claim_wave_volunteer_telegram_alerts(integer)','execute')
    or has_function_privilege('authenticated','public.claim_wave_volunteer_telegram_alerts(integer)','execute')
    or has_function_privilege('public','public.claim_wave_volunteer_telegram_alerts(integer)','execute')
    or has_function_privilege('anon','public.finish_wave_volunteer_telegram_alert(uuid)','execute')
    or has_function_privilege('authenticated','public.finish_wave_volunteer_telegram_alert(uuid)','execute')
    or has_function_privilege('public','public.finish_wave_volunteer_telegram_alert(uuid)','execute')
  then raise exception 'alert functions are open to a public role'; end if;
  if not has_function_privilege('service_role','public.claim_wave_volunteer_telegram_alerts(integer)','execute')
    or not has_function_privilege('service_role','public.finish_wave_volunteer_telegram_alert(uuid)','execute')
  then raise exception 'service_role must run the alert functions'; end if;
end$$;

-- The submit function follows the window: a new application starts unsent while it is open, and is refused with
-- VOLUNTEER_CLOSED once it has closed. Either way this test reads the same clock as the function, so it never goes stale.
do $$
declare opened boolean:=public.wave_volunteer_applications_open();
begin
  if opened then
    perform public.submit_wave_volunteer_application('a1000000-0000-4000-8000-0000000000a1','ko','열린 시험','+821000000004','alert4@example.com','시험 소속 4',false,true,repeat('4',64),repeat('d',64));
    if not exists(select 1 from public.wave_volunteer_applications where id='a1000000-0000-4000-8000-0000000000a1')
      or (select telegram_notified_at from public.wave_volunteer_applications where id='a1000000-0000-4000-8000-0000000000a1') is not null
    then raise exception 'an application taken while open must start unsent'; end if;
  else
    begin
      perform public.submit_wave_volunteer_application('a1000000-0000-4000-8000-0000000000a1','ko','닫힌 시험','+821000000004','alert4@example.com','시험 소속 4',false,true,repeat('4',64),repeat('d',64));
      raise exception 'submit must be closed after the window';
    exception when others then if sqlerrm<>'VOLUNTEER_CLOSED' then raise; end if; end;
    if exists(select 1 from public.wave_volunteer_applications where id='a1000000-0000-4000-8000-0000000000a1')
    then raise exception 'a refused application must not be stored'; end if;
  end if;
end$$;

rollback;
\endif
