-- 오늘(KST) 이 회원이 궁합을 본 저장 상대 번호들. 상대 고르기 화면이 '오늘 봤어요 · 다시 보기 무료'를 붙이는 데 쓴다.
-- 궁합 풀이 줄(chemi_readings kind='compat')의 target_key 는 상대 번호 문자열이다. 사주·별자리 어느 쪽에서 봤든 같은 상대는 한 번만 나온다.
-- 읽기만 한다. 지문·소금은 건드리지 않고, 지운 상대의 줄은 상대 표와 맞출 때 빠진다.
create function public.chemi_compat_seen_today(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(p.id order by p.created_at, p.id), '[]'::jsonb)
  from public.chemi_partners p
  where p.user_id = p_user
    and exists (
      select from public.chemi_readings r
      where r.user_id = p_user and r.kind = 'compat' and r.kst_date = public.dukjil_kst_date()
        and r.target_key = p.id::text)
$$;

revoke all on function public.chemi_compat_seen_today(uuid) from public, anon, authenticated, service_role;
grant execute on function public.chemi_compat_seen_today(uuid) to service_role;
