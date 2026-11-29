-- 가입 출처(회원마다 첫 접점 한 줄). 읽기 전용, 집계만.
-- psql -v starts_at='2026-11-28 13:00+09' -v ends_at='2026-11-28 21:00+09' -f signup-sources.sql
-- 이름: utm_source, 없으면 ch:<채널>. 태그·바깥 사이트가 없고 앱 안 브라우저면 ch:inapp-<앱>.
--       이벤트가 없으면 방문 쿠키 기록(2026-11-27 운영 적용분부터)을 '쿠키: …'로, 그것도 없으면 '모름(기록 없음)'.
-- 한 회원에 여러 이벤트가 있으면: 모르는 이유만 적힌 것은 뒤로, 서버 가입 기록 먼저, 그다음 방문 시각 순.
with signups as (
  select u.id from public.app_users u
  where u.created_at >= :'starts_at'::timestamptz and u.created_at < :'ends_at'::timestamptz
), touches as (
  select s.id, e.properties as p, t.first_touch as cookie
  from signups s
  left join lateral (
    select f.properties from public.fan_product_events f
    where f.app_user_id = s.id and f.source in ('acquisition.identified_handoff', 'acquisition.session_landing')
    order by (f.properties ? 'unknownReason'), (f.properties->>'attribution' is distinct from 'signup_server'), f.occurred_at, f.id
    limit 1
  ) e on true
  left join public.app_user_acquisition_touches t on t.app_user_id = s.id
), labelled as (
  select case
      when p is null and cookie is null then '모름(기록 없음)'
      when p is null then '쿠키: ' || coalesce(
        lower(cookie->>'src'),
        case when cookie ? 'clk' then 'ad click ' || (cookie->>'clk') when cookie ? 'ref' then 'invite'
          when cookie ? 'rh' then 'site ' || (cookie->>'rh') end,
        'ch:inapp-' || nullif(coalesce(cookie->>'via', cookie->>'app'), 'browser'),
        'ch:direct')
      when coalesce(p->>'utmSource', '') <> '' then lower(p->>'utmSource')
      when p ? 'unknownReason' then '모름(' || (p->>'unknownReason') || ')'
      when p->>'channel' = 'direct' and p ? 'inApp' then 'ch:inapp-' || (p->>'inApp')
      else 'ch:' || coalesce(p->>'channel', '?')
    end as source,
    coalesce(p->>'referrerHost', cookie->>'rh', '-') as referrer,
    coalesce(substring(coalesce(p->>'utmContent', cookie->>'cnt') from '^kol-.+'), '-') as kol,
    coalesce(p->>'attribution', '-') as recorded_by,
    id
  from touches
)
select source, referrer, kol, recorded_by, count(*) as signups,
  count(*) filter (where exists (select 1 from public.signup_raffle_entries r where r.app_user_id = labelled.id)) as raffle_entries
from labelled
group by source, referrer, kol, recorded_by
order by signups desc, source, referrer, kol;
