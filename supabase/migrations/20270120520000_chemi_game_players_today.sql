-- 케미 게임 참여자 수 기준 통일(FIX-CHEMI-CONFORM-ENTRY-GAME-1227, 결정 K-7ddb53): 풀이의 chemi_participation 처럼
-- 오늘 7명 이상이면 오늘, 아니면 이번 주 7명 이상, 아니면 지금까지, 0명이면 숨긴다. 그 고르기는 앱이 한다.
-- 이 함수는 세 기간의 사람 수를 한 번에 준다. 세는 사람은 20270120517000 과 같다: 랭킹에 오를 수 있는 점수(1점 이상)로 끝낸 사람.
-- today = 오늘(한국 날짜, 풀이와 같은 dukjil_kst_date), week = 이번 주(월요일 0시 한국 기준), total = 지금까지.
create or replace function public.chemi_game_players(p_game text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'today', count(distinct p.user_id) filter (where p.kst_date = public.dukjil_kst_date()),
    'week', count(distinct p.user_id) filter (where p.kst_date >= date_trunc('week', now() at time zone 'Asia/Seoul')::date),
    'total', count(distinct p.user_id)
  )
  from public.chemi_game_plays p
  where p.game = p_game and p.status in ('submitted', 'verified') and p.score > 0
$$;

revoke all on function public.chemi_game_players(text) from public, anon, authenticated;
grant execute on function public.chemi_game_players(text) to service_role;
