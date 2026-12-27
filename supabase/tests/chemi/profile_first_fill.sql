-- chemi_save_birth_v2: 비어 있던 시간·태어난 곳을 '처음 채우는' 저장은 고치기가 아니다(30일 창 안팎 모두). 값 → 다른 값만 고치기로 센다.
-- 세 경우: 처음 채움 · 수정 · 같은 값 다시 저장. 일회용·로컬 DB 에서 돌리고 마지막에 ROLLBACK. 모든 마이그레이션이 적용된 DB 가 필요하다.
begin;
create function pg_temp.expect_error(statement text, expected text) returns void language plpgsql as $$
begin
  execute statement;
  raise exception 'expected % but statement succeeded: %', expected, statement;
exception when others then
  if sqlerrm <> expected then raise exception 'expected % but got %: %', expected, sqlerrm, statement; end if;
end $$;
do $$
declare
  u uuid := gen_random_uuid(); res jsonb; p public.chemi_profiles%rowtype;
  reset_sql text := 'update public.chemi_profiles set birth_date = ''1995-05-05'', calendar = ''solar'', consent_version = ''v1'', edited_at = null, edit_count = 0, birth_time = null, time_precision = ''unknown'', birth_place = null, birth_place_code = null, birth_lat = null, birth_lon = null, birth_tz = null where user_id = ''%s''';
begin
  insert into public.app_users(id, privy_user_id, verified_email) values (u, 'did:privy:' || u, u || '@example.invalid');
  perform public.chemi_save_birth_v2(u, '1995-05-05', 'solar', null, 'unknown', 'female', null, null, null, null, null, null, 'v1');

  -- 1) 처음 채움, 한 번도 안 고친 프로필: 태어난 곳만 채워도 횟수·고친 시각 그대로, 잠기지 않는다.
  res := public.chemi_save_birth_v2(u, '1995-05-05', 'solar', null, 'unknown', 'female', '서울특별시', 'kr:11', 37.5665, 126.9780, 'Asia/Seoul', null, 'v1');
  select * into p from public.chemi_profiles where user_id = u;
  if not (res->>'saved')::boolean or (res->>'edited')::boolean or res->'editableFrom' <> 'null'::jsonb
     or p.edit_count <> 0 or p.edited_at is not null or p.birth_place <> '서울특별시' then raise exception '1a first fill never edited: % %', res, p; end if;
  -- 채운 바로 뒤에도 생일을 고칠 수 있다(잠기지 않았다). 이 저장은 진짜 고치기라 횟수가 1 오른다.
  res := public.chemi_save_birth_v2(u, '1995-05-06', 'solar', null, 'unknown', 'female', '서울특별시', 'kr:11', 37.5665, 126.9780, 'Asia/Seoul', null, 'v1');
  select * into p from public.chemi_profiles where user_id = u;
  if not (res->>'edited')::boolean or p.edit_count <> 1 or p.edited_at is null then raise exception '1b edit right after first fill: % %', res, p; end if;

  -- 2) 처음 채움, 30일이 지난 프로필: 시간과 태어난 곳을 한꺼번에 채워도 횟수·고친 시각 그대로.
  execute format(reset_sql, u);
  update public.chemi_profiles set edited_at = clock_timestamp() - interval '90 days', edit_count = 2 where user_id = u;
  res := public.chemi_save_birth_v2(u, '1995-05-05', 'solar', '14:30', 'exact', 'female', '부산광역시', 'kr:26', 35.1796, 129.0756, 'Asia/Seoul', null, 'v1');
  select * into p from public.chemi_profiles where user_id = u;
  if not (res->>'saved')::boolean or (res->>'edited')::boolean or res->'editableFrom' <> 'null'::jsonb
     or p.edit_count <> 2 or p.edited_at > clock_timestamp() - interval '89 days' or p.birth_place <> '부산광역시' or p.birth_time <> '14:30' then
    raise exception '2 first fill after 30 days: % %', res, p; end if;

  -- 3) 처음 채움, 30일 안: 예전처럼 횟수·고친 시각 그대로, 응답의 editableFrom 은 남은 잠금 시각.
  execute format(reset_sql, u);
  update public.chemi_profiles set edited_at = clock_timestamp() - interval '12 days', edit_count = 1 where user_id = u;
  res := public.chemi_save_birth_v2(u, '1995-05-05', 'solar', null, 'unknown', 'female', '서울특별시', 'kr:11', 37.5665, 126.9780, 'Asia/Seoul', null, 'v1');
  select * into p from public.chemi_profiles where user_id = u;
  if not (res->>'saved')::boolean or (res->>'edited')::boolean or res->>'editableFrom' is null or p.edit_count <> 1 then raise exception '3 first fill inside 30 days: % %', res, p; end if;

  -- 4) 수정: 이미 있던 태어난 곳을 다른 값으로 바꾸면 30일 밖에서 고치기로 센다. 바로 또 고치면 잠겨 있다.
  res := public.chemi_save_birth_v2(u, '1995-05-05', 'solar', null, 'unknown', 'female', '서울특별시', 'kr:11', 37.5665, 126.9780, 'Asia/Seoul', null, 'v1');
  execute format(reset_sql, u);
  update public.chemi_profiles set birth_place = '서울특별시', birth_place_code = 'kr:11', birth_lat = 37.5665, birth_lon = 126.9780, birth_tz = 'Asia/Seoul',
    edited_at = clock_timestamp() - interval '90 days', edit_count = 2 where user_id = u;
  res := public.chemi_save_birth_v2(u, '1995-05-05', 'solar', null, 'unknown', 'female', '부산광역시', 'kr:26', 35.1796, 129.0756, 'Asia/Seoul', null, 'v1');
  select * into p from public.chemi_profiles where user_id = u;
  if not (res->>'edited')::boolean or p.edit_count <> 3 or p.edited_at < clock_timestamp() - interval '1 minute' or p.birth_place <> '부산광역시' then
    raise exception '4a value to other value counts: % %', res, p; end if;
  perform pg_temp.expect_error(format('select public.chemi_save_birth_v2(%L, %L, %L, null, %L, %L, %L, %L, 37.5665, 126.9780, %L, null, %L)',
    u, '1995-05-05', 'solar', 'unknown', 'female', '서울특별시', 'kr:11', 'Asia/Seoul', 'v1'), 'CHEMI_EDIT_LIMIT');

  -- 5) 같은 값 다시 저장: 아무것도 바뀌지 않는다(횟수·고친 시각·saved false), 잠금 중이면 editableFrom 만 알려 준다.
  select * into p from public.chemi_profiles where user_id = u;
  res := public.chemi_save_birth_v2(u, '1995-05-05', 'solar', null, 'unknown', 'female', '부산광역시', 'kr:26', 35.1796, 129.0756, 'Asia/Seoul', null, 'v1');
  if (res->>'saved')::boolean or (res->>'edited')::boolean or res->>'editableFrom' is null
     or (select edit_count from public.chemi_profiles where user_id = u) <> p.edit_count
     or (select edited_at from public.chemi_profiles where user_id = u) <> p.edited_at then raise exception '5a same values, locked: %', res; end if;
  execute format(reset_sql, u);
  res := public.chemi_save_birth_v2(u, '1995-05-05', 'solar', null, 'unknown', 'female', null, null, null, null, null, null, 'v1');
  select * into p from public.chemi_profiles where user_id = u;
  if (res->>'saved')::boolean or (res->>'edited')::boolean or res->'editableFrom' <> 'null'::jsonb or p.edit_count <> 0 or p.edited_at is not null then
    raise exception '5b same values, never edited: % %', res, p; end if;

  -- 6) 채우기에 다른 칸 수정이 섞이면 고치기다(생일을 바꾸면서 태어난 곳도 채움).
  res := public.chemi_save_birth_v2(u, '1995-05-07', 'solar', null, 'unknown', 'female', '서울특별시', 'kr:11', 37.5665, 126.9780, 'Asia/Seoul', null, 'v1');
  select * into p from public.chemi_profiles where user_id = u;
  if not (res->>'edited')::boolean or p.edit_count <> 1 then raise exception '6 fill mixed with edit: % %', res, p; end if;
  raise notice 'PASS chemi_save_birth_v2 first fill is not an edit; value-to-other-value is; same value changes nothing';
end $$;
rollback;
