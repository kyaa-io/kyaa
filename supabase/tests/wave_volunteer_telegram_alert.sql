select current_database()='byus_clean' as is_disposable_clean_db \gset
\if :is_disposable_clean_db
begin;

-- Sample values only. Three new applications, oldest first.
select public.submit_wave_volunteer_application('a1000000-0000-4000-8000-000000000001','ko','첫째 시험','+821000000001','alert1@example.com','시험 소속 1',true,true,repeat('1',64),repeat('a',64),30000);
select public.submit_wave_volunteer_application('a1000000-0000-4000-8000-000000000002','ko','둘째 시험','+821000000002','alert2@example.com','시험 소속 2',false,true,repeat('2',64),repeat('b',64));
select public.submit_wave_volunteer_application('a1000000-0000-4000-8000-000000000003','en','Third Test','+821000000003','alert3@example.com','Test Org 3',true,true,repeat('3',64),repeat('c',64),50000);
update public.wave_volunteer_applications set created_at=now()-interval '3 minutes' where id='a1000000-0000-4000-8000-000000000001';
update public.wave_volunteer_applications set created_at=now()-interval '2 minutes' where id='a1000000-0000-4000-8000-000000000002';
update public.wave_volunteer_applications set created_at=now()-interval '1 minute' where id='a1000000-0000-4000-8000-000000000003';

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

rollback;
\endif
