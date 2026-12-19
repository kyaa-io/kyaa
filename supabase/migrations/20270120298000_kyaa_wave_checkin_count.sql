-- kyaa wave round 1 meeting home: the 함께하는 사람 table shows how many people checked in (Figma 58:665 '참가자 · 체크인 N명').
-- Only the number leaves the database; names stay encrypted and unread. The page reads it with the service role on the server.
create function public.read_kyaa_wave_checkin_count() returns integer
language sql stable security definer set search_path='' as $$
  select count(*)::integer from public.kyaa_wave_participants where event_key='kyaa-wave-2026'
$$;

revoke all on function public.read_kyaa_wave_checkin_count() from public,anon,authenticated,service_role;
grant execute on function public.read_kyaa_wave_checkin_count() to service_role;
