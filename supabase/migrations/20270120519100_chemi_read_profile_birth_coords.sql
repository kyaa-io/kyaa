-- 케미 별자리 태어난 곳 반영(K-991aa3): chemi_read_profile 의 birth 에 저장된 위도·경도·시간대를 더한다.
-- 표·열 변경 0. 같은 서명으로 바꿔 써서 권한(service_role 만 실행)은 그대로다. 좌표는 chemi_save_birth_v2 가 이미 저장한다.
-- 좌표가 없는 행(태어난 곳 모름·목록 밖 이름)은 null 이고, 별자리 계산은 상승궁·하우스를 비운다.

begin;

create or replace function public.chemi_read_profile(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'birth', (select jsonb_build_object('birthDate', p.birth_date, 'calendar', p.calendar, 'birthTime', to_char(p.birth_time, 'HH24:MI'),
        'timePrecision', p.time_precision, 'gender', p.gender, 'birthPlace', p.birth_place,
        'birthLat', p.birth_lat, 'birthLon', p.birth_lon, 'birthTz', p.birth_tz,
        'ageBand', public.chemi_age_band(p.birth_date, public.dukjil_kst_date()),
        'editableFrom', case when p.edited_at is not null and p.edited_at + interval '30 days' > pg_catalog.clock_timestamp() then p.edited_at + interval '30 days' end)
      from public.chemi_profiles p where p.user_id = p_user),
    'consent', (select jsonb_build_object('version', p.consent_version, 'at', p.consent_at) from public.chemi_profiles p where p.user_id = p_user),
    'partners', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'nickname', x.nickname, 'birthDate', x.birth_date, 'calendar', x.calendar,
        'birthTime', to_char(x.birth_time, 'HH24:MI'), 'timePrecision', x.time_precision, 'gender', x.gender, 'source', x.source,
        'lastUsedAt', x.last_used_at) order by x.created_at, x.id)
      from public.chemi_partners x where x.user_id = p_user), '[]'::jsonb),
    'partnerLimit', 10)
$$;

commit;
