-- 케미 게임 참여자 수에 '오늘'을 더했다(FIX-CHEMI-CONFORM-ENTRY-GAME-1227): 오늘 · 이번 주 · 지금까지가 풀이의 참여자 수와 같은 날짜 기준이고,
-- 0점으로 끝낸 사람과 다른 날 끝낸 사람은 오늘에 세지 않는다. 같은 DB 의 다른 행은 전후 차이로 걸러낸다.
begin;
insert into public.app_users(id, privy_user_id, verified_email) values
  ('00000000-0000-4000-8000-0000000000c1', 'did:privy:today-scored', 'today-scored@example.invalid'),
  ('00000000-0000-4000-8000-0000000000c2', 'did:privy:today-zero', 'today-zero@example.invalid'),
  ('00000000-0000-4000-8000-0000000000c3', 'did:privy:today-old', 'today-old@example.invalid');
do $$
declare
  today date := public.dukjil_kst_date();
  before_count jsonb := public.chemi_game_players('run');
  after_count jsonb;
begin
  insert into public.chemi_game_plays(user_id, game, character, map, kst_date, slot_kind, slot_no, request_key, request_hash, seed, status, score) values
    ('00000000-0000-4000-8000-0000000000c1', 'run', 'changha', 'a', today, 'free', 1, gen_random_uuid(), repeat('a', 64), 1, 'verified', 40),
    ('00000000-0000-4000-8000-0000000000c2', 'run', 'changha', 'a', today, 'free', 1, gen_random_uuid(), repeat('b', 64), 1, 'verified', 0),
    ('00000000-0000-4000-8000-0000000000c3', 'run', 'changha', 'a', today - 30, 'free', 1, gen_random_uuid(), repeat('c', 64), 1, 'verified', 25);
  after_count := public.chemi_game_players('run');
  if (after_count ->> 'today')::int - (before_count ->> 'today')::int <> 1 then raise exception 'today must count only the scored player of today: % -> %', before_count, after_count; end if;
  if (after_count ->> 'total')::int - (before_count ->> 'total')::int <> 2 then raise exception 'total must count both scored players: % -> %', before_count, after_count; end if;
  if (after_count ->> 'week')::int - (before_count ->> 'week')::int <> (case when today >= date_trunc('week', now() at time zone 'Asia/Seoul')::date then 1 else 0 end) then
    raise exception 'week must count only this week: % -> %', before_count, after_count;
  end if;
  if (after_count ->> 'today')::int > (after_count ->> 'week')::int or (after_count ->> 'week')::int > (after_count ->> 'total')::int then
    raise exception 'today <= week <= total must hold: %', after_count;
  end if;
end $$;
rollback;
