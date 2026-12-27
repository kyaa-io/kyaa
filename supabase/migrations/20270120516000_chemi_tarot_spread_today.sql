-- 타로 세 장(DOGFOOD-CHEMI-DEV-1227PM #5): 다시 온 장면이 계정의 맨 처음 세 장(몇 주 전)을 '아까 본 그대로'로 돌려주던 것을
-- 한국 날짜 오늘의 세 장만 돌려주게 바꾼다. 오늘 뽑은 세 장이 없으면 새로 뽑는다(결제 전 유료 표시 콘텐츠는 결제 없이 연다, K-21f55d).
-- 하루 한 번은 chemi_readings 의 unique(user_id, content, kind, target_key, kst_date) 가 지킨다(target_key 'first' 그대로).
-- 오늘 것이 없을 때는 firstFree(계정이 세 장을 한 번도 안 뽑았는지)를 함께 돌려준다 — '첫 1번 무료' 표시는 그때만(K-dbe1f1 5).
create or replace function public.chemi_tarot_spread(p_user uuid, p_character text, p_result jsonb, p_version text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  saved public.chemi_readings;
  today date := public.dukjil_kst_date();
begin
  perform public.chemi_lock_user(p_user);
  select * into saved from public.chemi_readings
    where user_id = p_user and content = 'tarot' and kind = 'tarot3' and kst_date = today
    order by created_at, id limit 1;
  if found then
    return jsonb_build_object('readingId', saved.id, 'result', saved.result, 'character', saved.character,
      'kstDate', saved.kst_date, 'replayed', true);
  end if;
  if p_result is null then
    return jsonb_build_object('readingId', null, 'firstFree', not exists (
      select 1 from public.chemi_readings where user_id = p_user and content = 'tarot' and kind = 'tarot3'));
  end if;
  if p_character not in ('changha', 'elina', 'yuna', 'dosa') or p_version is null
    or jsonb_typeof(p_result -> 'cards') is distinct from 'array' or jsonb_array_length(p_result -> 'cards') <> 3 then
    raise exception 'CHEMI_INVALID';
  end if;
  insert into public.chemi_readings(user_id, content, kind, character, kst_date, target_key, result, engine_version, table_version)
    values (p_user, 'tarot', 'tarot3', p_character, today, 'first', p_result, p_version, p_version)
    returning * into saved;
  return jsonb_build_object('readingId', saved.id, 'result', saved.result, 'character', saved.character,
    'kstDate', saved.kst_date, 'replayed', false);
end $$;
revoke all on function public.chemi_tarot_spread(uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.chemi_tarot_spread(uuid, text, jsonb, text) to service_role;
