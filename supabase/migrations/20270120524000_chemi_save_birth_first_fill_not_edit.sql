-- 케미 프로필 저장: 비어 있던 시간·태어난 곳을 '처음 채우는' 저장은 30일 창 안팎 어디서든 고치기가 아니다.
-- 이전(20270112030000)에는 30일 안에서만 처음 채우기가 고치기 횟수에 안 들어갔고, 30일 밖(또는 한 번도 안 고친 프로필)에서는
-- 태어난 곳을 처음 채우기만 해도 edit_count 가 1 오르고 edited_at 이 찍혀 30일 동안 잠겼다.
-- 이제 '채우기'(생년월일·달력·성별과 이미 있던 값은 그대로이고 비어 있던 시간·태어난 곳만 채움)는 창과 상관없이
-- edit_count·edited_at 을 건드리지 않고 잠그지도 않는다. 값 → 다른 값(또는 값 → 빈 값)은 예전처럼 고치기로 센다.
-- 더하기만 한다: 표·열 변경 0. 같은 서명으로 바꿔 써서 권한(service_role 만 실행)은 그대로다.

begin;

create or replace function public.chemi_save_birth_v2(p_user uuid, p_birth_date date, p_calendar text, p_birth_time time, p_precision text,
  p_gender text, p_birth_place text, p_place_code text, p_lat numeric, p_lon numeric, p_tz text, p_term_side text, p_consent_version text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cur public.chemi_profiles%rowtype; band text; at_time timestamptz := pg_catalog.clock_timestamp(); editable timestamptz;
  place text := nullif(pg_catalog.btrim(p_birth_place), ''); rev bigint; next_consent timestamptz;
begin
  perform public.chemi_lock_user(p_user);
  perform public.chemi_assert_unrestricted(p_user);
  if p_birth_date is null or p_consent_version is null or p_birth_date > public.dukjil_kst_date(at_time) then
    raise exception 'CHEMI_INVALID' using errcode = '22023';
  end if;
  band := public.chemi_age_band(p_birth_date, public.dukjil_kst_date(at_time));
  if band = 'under14' then raise exception 'CHEMI_UNDER_14' using errcode = '42501'; end if;
  select * into cur from public.chemi_profiles where user_id = p_user for update;
  if not found then
    insert into public.chemi_profiles (user_id, birth_date, calendar, birth_time, time_precision, gender, birth_place,
      birth_place_code, birth_lat, birth_lon, birth_tz, term_side, consent_version, consent_at, created_at)
    values (p_user, p_birth_date, p_calendar, p_birth_time, p_precision, p_gender, place,
      p_place_code, p_lat, p_lon, p_tz, p_term_side, p_consent_version, at_time, at_time)
    returning birth_rev into rev;
    return jsonb_build_object('ageBand', band, 'saved', true, 'edited', false, 'editableFrom', null, 'birthRev', rev);
  end if;
  -- 동의 문구의 판이 바뀌었을 때만 동의 시각을 새로 찍는다(어느 경로로 저장해도 같다). 고치기 횟수·시각은 건드리지 않는다.
  next_consent := case when cur.consent_version is distinct from p_consent_version then at_time else cur.consent_at end;
  editable := cur.edited_at + interval '30 days';
  if (cur.birth_date, cur.calendar, cur.birth_time, cur.time_precision, cur.gender, cur.birth_place, cur.birth_place_code,
      cur.birth_lat, cur.birth_lon, cur.birth_tz, cur.term_side)
    is not distinct from (p_birth_date, p_calendar, p_birth_time, p_precision, p_gender, place, p_place_code, p_lat, p_lon, p_tz, p_term_side) then
    if cur.consent_version is distinct from p_consent_version then
      update public.chemi_profiles set consent_version = p_consent_version, consent_at = next_consent where user_id = p_user;
    end if;
    return jsonb_build_object('ageBand', band, 'saved', cur.consent_version is distinct from p_consent_version, 'edited', false,
      'editableFrom', case when editable > at_time then editable end, 'birthRev', cur.birth_rev);
  end if;
  -- 처음 채우기: 생년월일·달력·성별과 이미 있던 값은 그대로이고, 비어 있던 시간·태어난 곳만 채운다. 30일 창 안팎 모두 고치기가 아니다.
  if cur.birth_date = p_birth_date and cur.calendar = p_calendar and cur.gender is not distinct from p_gender
    and (cur.time_precision = 'unknown' or (cur.birth_time, cur.time_precision) is not distinct from (p_birth_time, p_precision))
    and (cur.birth_place is null or cur.birth_place = place)
    and (cur.birth_place_code is null or cur.birth_place_code is not distinct from p_place_code)
    and (cur.birth_lat is null or cur.birth_lat is not distinct from p_lat) and (cur.birth_lon is null or cur.birth_lon is not distinct from p_lon)
    and (cur.birth_tz is null or cur.birth_tz is not distinct from p_tz) and cur.term_side is not distinct from p_term_side then
    update public.chemi_profiles set birth_time = p_birth_time, time_precision = p_precision, birth_place = place,
      birth_place_code = p_place_code, birth_lat = p_lat, birth_lon = p_lon, birth_tz = p_tz,
      consent_version = p_consent_version, consent_at = next_consent where user_id = p_user
    returning birth_rev into rev;
    delete from public.chemi_charts where user_id = p_user;
    return jsonb_build_object('ageBand', band, 'saved', true, 'edited', false,
      'editableFrom', case when editable > at_time then editable end, 'birthRev', rev);
  end if;
  if editable > at_time then
    raise exception 'CHEMI_EDIT_LIMIT' using errcode = '42501', detail = editable::text;
  end if;
  update public.chemi_profiles set birth_date = p_birth_date, calendar = p_calendar, birth_time = p_birth_time, time_precision = p_precision,
    gender = p_gender, birth_place = place, birth_place_code = p_place_code, birth_lat = p_lat, birth_lon = p_lon, birth_tz = p_tz,
    term_side = p_term_side, consent_version = p_consent_version, consent_at = next_consent, edited_at = at_time, edit_count = edit_count + 1
  where user_id = p_user
  returning birth_rev into rev;
  delete from public.chemi_charts where user_id = p_user;
  return jsonb_build_object('ageBand', band, 'saved', true, 'edited', true, 'editableFrom', at_time + interval '30 days', 'birthRev', rev);
end $$;

commit;
