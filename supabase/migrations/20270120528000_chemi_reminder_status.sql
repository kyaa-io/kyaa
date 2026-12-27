-- '내일 알려 줘' 신청 상태 읽기. 화면이 다시 열릴 때 이미 신청했으면 그 상태로 보이게 한다.
-- 신청·취소는 chemi_reminder_set 이 하고, 이 함수는 내일 발송분이 켜져 있는지만 돌려준다.
create function public.chemi_reminder_status(p_user uuid, p_kind text, p_content text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.chemi_remind_requests
    where user_id = p_user and kind = p_kind and content = p_content
      and send_date = (now() at time zone 'Asia/Seoul')::date + 1 and status = 'queued')
$$;

revoke all on function public.chemi_reminder_status(uuid,text,text) from public, anon, authenticated, service_role;
grant execute on function public.chemi_reminder_status(uuid,text,text) to service_role;
