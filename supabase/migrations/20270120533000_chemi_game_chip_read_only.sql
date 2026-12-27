-- FIX-CHEMI-POSTSHIP-NIGHT-N-1228: 입구의 '무료 n판 남음' 칩은 숫자만 읽는다.
-- 로비 함수(chemi_match_lobby·chemi_run_lobby)는 부를 때마다 지난주 결과를 '봤음'(match_result_seen_at·run_result_seen_at)으로
-- 찍으므로, 월요일에 입구 칩이 먼저 부르면 게임 화면에서는 지난주 결과가 이미 사라져 있었다.
-- 이 함수는 같은 숫자(오늘 남은 무료 판·다음 추가 판 값)를 아무것도 쓰지 않고 돌려준다. 지난주 결과는 건드리지 않는다.
create function public.chemi_game_chip(p_user uuid, p_game text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare free_used integer; extra_used integer; today date := public.dukjil_kst_date();
begin
  if p_game not in ('match','run') then raise exception 'CHEMI_GAME_INVALID'; end if;
  select count(*) filter(where slot_kind='free'),count(*) filter(where slot_kind='extra')
  into free_used,extra_used from public.chemi_game_plays
  where user_id=p_user and game=p_game and kst_date=today and status<>'refunded';
  return jsonb_build_object('freeRemaining',greatest(public.chemi_free_plays(p_user)-free_used,0),
    'extraCost',coalesce(public.chemi_extra_play_price(extra_used,today),0));
end $$;

revoke all on function public.chemi_game_chip(uuid,text) from public,anon,authenticated;
grant execute on function public.chemi_game_chip(uuid,text) to service_role;

notify pgrst, 'reload schema';
