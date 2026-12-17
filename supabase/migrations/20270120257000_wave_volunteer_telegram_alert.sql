-- kyaa wave round 2 volunteer applications: Telegram alert state.
-- The app server claims unsent rows after a submit, sends one message per row and marks it sent.
-- Claim returns name, affiliation, sponsor answer and time only; phone and email never leave this table.

alter table public.wave_volunteer_applications
  add column telegram_claimed_at timestamptz,
  add column telegram_notified_at timestamptz,
  add column telegram_attempts smallint not null default 0 check(telegram_attempts between 0 and 5);

-- Applications that exist before this alert is switched on are not sent after the fact.
update public.wave_volunteer_applications set telegram_notified_at=created_at where telegram_notified_at is null;

create index wave_volunteer_applications_telegram_pending_idx
  on public.wave_volunteer_applications(created_at,id) where telegram_notified_at is null;

-- Takes up to p_limit unsent applications, oldest first. A claim holds for 2 minutes; if the send never
-- finishes, the next call takes the row again, at most 5 times in total.
create function public.claim_wave_volunteer_telegram_alerts(p_limit integer default 5) returns jsonb
language plpgsql security definer set search_path='' as $$
declare t timestamptz:=clock_timestamp(); result jsonb;
begin
  if p_limit is null or p_limit not between 1 and 10 then raise exception 'VOLUNTEER_ALERT_INVALID'; end if;
  with candidates as (
    select id from public.wave_volunteer_applications
    where telegram_notified_at is null and telegram_attempts<5
      and (telegram_claimed_at is null or telegram_claimed_at<=t-interval '2 minutes')
    order by created_at,id limit p_limit for update skip locked
  ), claimed as (
    update public.wave_volunteer_applications a
    set telegram_claimed_at=t,telegram_attempts=a.telegram_attempts+1
    from candidates c where a.id=c.id
    returning a.id,a.round,a.name,a.affiliation,a.sponsor_intent,a.created_at
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',id,'round',round,'name',name,'affiliation',affiliation,'sponsorIntent',sponsor_intent,'createdAt',created_at
  ) order by created_at,id),'[]'::jsonb) into result from claimed;
  return result;
end $$;

-- Marks one application as sent. False when it was already marked or does not exist.
create function public.finish_wave_volunteer_telegram_alert(p_id uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare done integer;
begin
  update public.wave_volunteer_applications set telegram_notified_at=clock_timestamp()
  where id=p_id and telegram_notified_at is null;
  get diagnostics done=row_count;
  return done=1;
end $$;

revoke all on function public.claim_wave_volunteer_telegram_alerts(integer) from public,anon,authenticated,service_role;
revoke all on function public.finish_wave_volunteer_telegram_alert(uuid) from public,anon,authenticated,service_role;
grant execute on function public.claim_wave_volunteer_telegram_alerts(integer) to service_role;
grant execute on function public.finish_wave_volunteer_telegram_alert(uuid) to service_role;
