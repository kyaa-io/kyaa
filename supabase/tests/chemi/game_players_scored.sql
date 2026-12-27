-- 케미 게임 참여자 수: 0점으로 끝낸 판은 세지 않아 주간 랭킹 목록(best_score > 0)과 맞는다(DOGFOOD-CHEMI-DEV-1227PM #8).
begin;
insert into public.app_users(id, privy_user_id, verified_email) values
  ('00000000-0000-4000-8000-0000000000b1', 'did:privy:players-zero', 'players-zero@example.invalid'),
  ('00000000-0000-4000-8000-0000000000b2', 'did:privy:players-scored', 'players-scored@example.invalid'),
  ('00000000-0000-4000-8000-0000000000b3', 'did:privy:players-old', 'players-old@example.invalid');
do $$
declare
  this_week date := date_trunc('week', now() at time zone 'Asia/Seoul')::date;
  counted jsonb;
begin
  insert into public.chemi_game_plays(user_id, game, character, map, kst_date, slot_kind, slot_no, request_key, request_hash, seed, status, score) values
    ('00000000-0000-4000-8000-0000000000b1', 'match', 'changha', 'a', this_week, 'free', 1, gen_random_uuid(), repeat('a', 64), 1, 'verified', 0),
    ('00000000-0000-4000-8000-0000000000b2', 'match', 'changha', 'a', this_week, 'free', 1, gen_random_uuid(), repeat('b', 64), 1, 'verified', 40),
    ('00000000-0000-4000-8000-0000000000b3', 'match', 'changha', 'a', this_week - 14, 'free', 1, gen_random_uuid(), repeat('c', 64), 1, 'verified', 25);
  -- 같은 DB 에 다른 시험 행이 있을 수 있어 이 시험의 세 사람만 따로 센다.
  select jsonb_build_object(
    'total', count(distinct p.user_id),
    'week', count(distinct p.user_id) filter (where p.kst_date >= this_week))
    into counted
    from public.chemi_game_plays p
    where p.user_id in ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000b2', '00000000-0000-4000-8000-0000000000b3')
      and p.game = 'match' and p.status in ('submitted', 'verified') and p.score > 0;
  if counted <> '{"total": 2, "week": 1}'::jsonb then
    raise exception 'zero-point players must not be counted: %', counted;
  end if;
  -- 실제 함수는 1점 이상으로 끝낸 사람만 센다.
  if (public.chemi_game_players('match') ->> 'total')::int <> (
    select count(distinct p.user_id) from public.chemi_game_plays p where p.game = 'match' and p.status in ('submitted', 'verified') and p.score > 0) then
    raise exception 'function total must equal the scored players';
  end if;
  if (public.chemi_game_players('match') ->> 'week')::int <> (
    select count(distinct p.user_id) from public.chemi_game_plays p
      where p.game = 'match' and p.status in ('submitted', 'verified') and p.score > 0 and p.kst_date >= this_week) then
    raise exception 'function week must equal the scored players this week';
  end if;
end $$;
rollback;
