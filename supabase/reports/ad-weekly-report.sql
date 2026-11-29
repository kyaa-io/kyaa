-- 광고주 주간 보고(읽기 전용). 한국 시간 월요일 0시부터 7일. 기존 관리자 DB 접근 권한으로 실행한다.
--   psql -X -v advertiser=localvibe -v week_start=2026-11-30 -f supabase/reports/ad-weekly-report.sql
-- 방문 = 익명 브라우저 탭 세션(사람 수 아님). 노출 = 광고 면적의 절반 이상이 1초 넘게 보인 방문(탭 세션마다 광고별 1번).
\set ON_ERROR_STOP on
\pset footer off
begin transaction read only;
with events as (
  select (occurred_at at time zone 'Asia/Seoul')::date as day, properties->>'adId' as ad_id,
    coalesce(properties->>'adSlot', '-') as slot, anonymous_session_hash as session, event_name
  from public.fan_product_events
  where event_name in ('ad_impression', 'outbound_link_click') and properties->>'advertiser' = :'advertiser'
    and occurred_at >= (:'week_start'::date::timestamp at time zone 'Asia/Seoul')
    and occurred_at < ((:'week_start'::date + 7)::timestamp at time zone 'Asia/Seoul')
),
per_session as (
  select day, ad_id, session,
    bool_or(event_name = 'ad_impression') as exposed,
    count(*) filter (where event_name = 'outbound_link_click') as clicks,
    grouping(day) as whole_week
  from events group by grouping sets ((day, ad_id, session), (ad_id, session))
)
select coalesce(day::text, '주간 합계') as "날짜", ad_id as "광고 ID",
  count(*) filter (where exposed) as "광고를 본 방문",
  sum(clicks) as "클릭",
  count(*) filter (where clicks > 0) as "클릭한 방문",
  round(100.0 * count(*) filter (where exposed and clicks > 0) / nullif(count(*) filter (where exposed), 0), 2) as "클릭률(%)"
from per_session group by whole_week, day, ad_id order by whole_week, day, ad_id;

-- 노출 위치별(주간). 한 방문에서 같은 광고의 노출은 처음 본 위치에만 남는다.
select coalesce(properties->>'adSlot', '-') as "위치",
  count(*) filter (where event_name = 'ad_impression') as "노출",
  count(*) filter (where event_name = 'outbound_link_click') as "클릭"
from public.fan_product_events
where event_name in ('ad_impression', 'outbound_link_click') and properties->>'advertiser' = :'advertiser'
  and occurred_at >= (:'week_start'::date::timestamp at time zone 'Asia/Seoul')
  and occurred_at < ((:'week_start'::date + 7)::timestamp at time zone 'Asia/Seoul')
group by 1 order by 2 desc, 1;
rollback;
