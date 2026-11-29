-- 광고 깔때기(읽기 전용, 집계만): 광고(utm_source·campaign·content)와 날짜(KST)별 도착 → 가입 → 다음 날 재방문.
-- 지출·클릭은 플랫폼 내보내기(CSV)에서 오므로 이 SQL 에는 없다. 합치는 쪽은 ads-funnel.mjs.
--
--   psql -X -v starts_at='2026-11-25 00:00+09' -v ends_at='2026-11-30 00:00+09' -f ads-funnel.sql
--   (값을 안 주면 아래 \set 기본값. 운영에서는 `ads-funnel.mjs sql <시작일> <끝일>` 이 날짜를 박아 출력한다.)
--
-- 출력은 한 줄 한 행, 첫 칸이 AD 인 줄만 ads-funnel.mjs 가 읽는다. 열(구분자 |):
--   AD|일(KST)|utm_source|utm_campaign|utm_content|도착 세션|가입|가입(48시간 지난 사람)|그중 다시 온 사람|응모|클릭 번호 값이 저장된 가입
-- 도착: acquisition.session_landing 중 channel=paid, 로그인 회원이면 회원, 아니면 익명 세션을 한 사람으로 센다.
-- 가입: 첫 접점 이벤트(서버 가입 기록 먼저, 모르는 이유만 적힌 것은 뒤, 그다음 시각 순 — signup-sources.sql 과 같은 순서)가 paid 인 회원.
-- 다시 온 사람: 가입 20시간 뒤부터 48시간 안에 이벤트가 하나라도 있는 회원. 분모는 가입한 지 48시간이 지난 회원만(as_of 기준).
-- 클릭 번호 값은 이 SQL 이 읽지만 출력하지 않는다(있는 사람 수만).
\set ON_ERROR_STOP on
\if :{?starts_at}
\else
  \set starts_at '2026-11-25 00:00+09'
\endif
\if :{?ends_at}
\else
  \set ends_at '2026-11-30 00:00+09'
\endif
\if :{?as_of}
\else
  \set as_of now
\endif
\pset format unaligned
\pset fieldsep '|'
\pset tuples_only on
\pset footer off
begin read only;
with bounds as (
  select :'starts_at'::timestamptz as starts_at, :'ends_at'::timestamptz as ends_at,
         case when :'as_of' = 'now' then now() else :'as_of'::timestamptz end as as_of
), tag as (
  -- 이름 규칙(domain/utm-tag.ts)을 통과한 값만 이벤트에 있다. 없으면 '-'.
  select e.id, e.app_user_id, e.occurred_at, e.properties as p, e.source, e.anonymous_session_hash
  from public.fan_product_events e, bounds b
  where e.source in ('acquisition.session_landing', 'acquisition.identified_handoff')
    and e.occurred_at >= b.starts_at - interval '1 day' and e.occurred_at < b.ends_at
), arrivals as (
  select to_char(t.occurred_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') as day,
         coalesce(t.p->>'utmSource', '-') as src, coalesce(t.p->>'utmCampaign', '-') as cmp, coalesce(t.p->>'utmContent', '-') as cnt,
         count(distinct coalesce(t.app_user_id::text, t.anonymous_session_hash, t.id::text)) as n
  from tag t, bounds b
  where t.source = 'acquisition.session_landing' and t.p->>'channel' = 'paid'
    and t.occurred_at >= b.starts_at and t.occurred_at < b.ends_at
  group by 1, 2, 3, 4
), first_touch as (
  select distinct on (e.app_user_id) e.app_user_id, e.p
  from tag e
  where e.app_user_id is not null
  order by e.app_user_id, (e.p ? 'unknownReason'), (e.p->>'attribution' is distinct from 'signup_server'), e.occurred_at, e.id
), signups as (
  select u.id, u.created_at,
         to_char(u.created_at at time zone 'Asia/Seoul', 'YYYY-MM-DD') as day,
         coalesce(f.p->>'utmSource', '-') as src, coalesce(f.p->>'utmCampaign', '-') as cmp, coalesce(f.p->>'utmContent', '-') as cnt,
         (t.first_touch ? 'clkv' or t.last_touch ? 'clkv') as has_click_id
  from public.app_users u
  join first_touch f on f.app_user_id = u.id
  left join public.app_user_acquisition_touches t on t.app_user_id = u.id
  cross join bounds b
  where u.created_at >= b.starts_at and u.created_at < b.ends_at and f.p->>'channel' = 'paid'
), cohort as (
  select s.*,
         (s.created_at + interval '48 hours' <= b.as_of) as eligible,
         exists (select 1 from public.fan_product_events r
                  where r.app_user_id = s.id
                    and r.occurred_at >= s.created_at + interval '20 hours' and r.occurred_at < s.created_at + interval '48 hours') as returned,
         exists (select 1 from public.signup_raffle_entries r where r.app_user_id = s.id) as entered
  from signups s cross join bounds b
), signup_rows as (
  select day, src, cmp, cnt, count(*) as signups, count(*) filter (where eligible) as eligible,
         count(*) filter (where eligible and returned) as returned, count(*) filter (where entered) as entered,
         count(*) filter (where has_click_id) as with_click_id
  from cohort group by 1, 2, 3, 4
)
select 'AD', coalesce(a.day, s.day), coalesce(a.src, s.src), coalesce(a.cmp, s.cmp), coalesce(a.cnt, s.cnt),
       coalesce(a.n, 0), coalesce(s.signups, 0), coalesce(s.eligible, 0), coalesce(s.returned, 0), coalesce(s.entered, 0), coalesce(s.with_click_id, 0)
from arrivals a
full join signup_rows s on (a.day, a.src, a.cmp, a.cnt) = (s.day, s.src, s.cmp, s.cnt)
order by 2, 3, 4, 5;
rollback;
