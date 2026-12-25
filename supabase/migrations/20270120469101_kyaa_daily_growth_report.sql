-- MIGRATION-PROD-FN-CHAIN-ALIGN-1226: the daily growth report that the growth report Lambda reads as kyaa_growth_reporter.
-- It was created by hand in production and was missing from migrations, so DEV and a database built from migrations did
-- not have it. The definition below is production's pg_get_functiondef output on 2026-12-26, byte for byte (sha256 of the
-- definition 0ec0c03beb00e2bd73b6ad7e7662da7bf96f19bcc28a66d2182257a53c01f5e1).
-- Every statement runs only when it would change something: the function is created only when it is missing or differs
-- from that hash, execute is revoked only from roles that still hold it, and kyaa_growth_reporter is granted execute only
-- when the role exists and lacks it. Production already matches on all three, so applying this file there issues no DDL
-- and does not need to own the function. A database that gets kyaa_growth_reporter later needs that grant given with it.
-- Order: either way. Rollback: none in production, where the function predates this file and the growth report Lambda
-- calls it; elsewhere drop function public.kyaa_daily_growth_report(timestamp with time zone).
begin;
set local lock_timeout = '5s';

do $migration$
declare
  signature constant text := 'public.kyaa_daily_growth_report(timestamp with time zone)';
  production_sha256 constant text := '0ec0c03beb00e2bd73b6ad7e7662da7bf96f19bcc28a66d2182257a53c01f5e1';
  existing regprocedure := to_regprocedure(signature);
begin
  if existing is null
     or encode(sha256(convert_to(pg_get_functiondef(existing), 'UTF8')), 'hex') <> production_sha256 then
    execute $definition$CREATE OR REPLACE FUNCTION public.kyaa_daily_growth_report(p_end_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
 SET statement_timeout TO '30s'
AS $function$
DECLARE result jsonb;
BEGIN
  IF p_end_at IS NULL OR p_end_at <> date_trunc('day', p_end_at AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul'
     OR p_end_at > date_trunc('day', now() AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul'
     OR p_end_at < now() - interval '90 days' THEN RAISE EXCEPTION 'INVALID_REPORT_WINDOW'; END IF;
  SELECT q.* INTO result FROM (-- pg8000.native: connection.run(sql, end_at='2026-11-03T00:00:00+09:00').
-- Caller MUST use a READ ONLY transaction and SET LOCAL statement_timeout='25s'
-- before executing this single SELECT; a timeout is failure, never zero metrics.
-- end_at must be a finite, non-future KST midnight with an explicit UTC offset.
-- Sources: admin_overview_metrics plus each canonical table's creation migration.
-- All intervals are half-open. No IDs, properties, or user attributes leave SQL.
-- shortcut: historical rows reflect today's surviving facts, not a temporal snapshot;
-- add audited history if deleted/backfilled facts must be reconstructed exactly.
-- Business facts cover 14 days, activity 60 days (two rolling months).
-- Cumulative accounts, chain evidence and tracking endpoints require history.
-- Timestamp-leading indexes are not present on every canonical table in migrations;
-- production EXPLAIN/performance remains a deployment gate (not verified offline).
WITH input AS (
  SELECT CAST(p_end_at AS timestamptz) AS end_at
), bounds AS MATERIALIZED (
  SELECT CASE WHEN isfinite(end_at) AND end_at <= statement_timestamp()
      AND end_at = (date_trunc('day', end_at AT TIME ZONE 'Asia/Seoul') AT TIME ZONE 'Asia/Seoul')
    THEN end_at
    ELSE CAST('invalid growth end_at: ' || coalesce(end_at::text, 'NULL') AS timestamptz)
    END AS end_at
  FROM input
), report_window AS MATERIALIZED (
  SELECT end_at, statement_timestamp() AS snapshot_at,
    end_at - interval '1440 hours' AS activity_from_at,
    end_at - interval '720 hours' AS month_at,
    end_at - interval '336 hours' AS from_at,
    end_at - interval '168 hours' AS week_at,
    (end_at AT TIME ZONE 'Asia/Seoul')::date AS end_date
  FROM bounds
), definitions AS (
  SELECT ARRAY[
    'creator_page_view','live_page_view','live_cta_click','benefit_page_view',
    'reaction_completed','passport_issued','reservation_completed','attendance_completed',
    'mission_completed','journey_completed','collectible_claimed','benefit_entered'
  ]::text[] AS admin_events,
  ARRAY[
    'live_cta_click','reaction_completed','passport_issued','reservation_completed',
    'attendance_completed','mission_completed','journey_completed','collectible_claimed','benefit_entered'
  ]::text[] AS meaningful_events
), days AS (
  SELECT end_date - i AS day FROM report_window CROSS JOIN generate_series(1,14) AS i
), new_users AS MATERIALIZED (
  SELECT u.id, u.created_at, (u.created_at AT TIME ZONE 'Asia/Seoul')::date AS cohort_date
  FROM public.app_users u CROSS JOIN report_window w
  WHERE u.created_at >= w.from_at AND u.created_at < w.end_at
), member_events AS MATERIALIZED (
  SELECT e.app_user_id, e.occurred_at,
    (e.occurred_at AT TIME ZONE 'Asia/Seoul')::date AS day,
    e.event_name = ANY(d.meaningful_events) AS meaningful
  FROM public.fan_product_events e
  JOIN public.app_users u ON u.id = e.app_user_id AND u.created_at <= e.occurred_at
  CROSS JOIN report_window w CROSS JOIN definitions d
  WHERE e.app_user_id IS NOT NULL
    AND e.occurred_at >= w.activity_from_at AND e.occurred_at < w.end_at
    AND e.created_at < w.end_at AND e.event_name = ANY(d.admin_events)
), active_days AS MATERIALIZED (
  SELECT DISTINCT app_user_id, day FROM member_events WHERE meaningful
), canonical_actions AS MATERIALIZED (
  SELECT app_user_id, issued_at AS occurred_at FROM public.fan_passports CROSS JOIN report_window w
  WHERE issued_at >= w.from_at AND issued_at < w.end_at
  UNION ALL
  SELECT app_user_id, completed_at FROM public.fan_reactions CROSS JOIN report_window w
  WHERE completed_at >= w.from_at AND completed_at < w.end_at
  UNION ALL
  SELECT app_user_id, reserved_at FROM public.live_reservations CROSS JOIN report_window w
  WHERE reserved_at >= w.from_at AND reserved_at < w.end_at AND created_at < w.end_at
  UNION ALL
  SELECT app_user_id, attended_at FROM public.live_attendances CROSS JOIN report_window w
  WHERE attended_at >= w.from_at AND attended_at < w.end_at AND created_at < w.end_at
  UNION ALL
  SELECT app_user_id, submitted_at FROM public.live_survey_responses CROSS JOIN report_window w
  WHERE submitted_at >= w.from_at AND submitted_at < w.end_at
    AND created_at < w.end_at AND status = 'submitted'
  UNION ALL
  SELECT app_user_id, completed_at FROM public.live_journey_completions CROSS JOIN report_window w
  WHERE completed_at >= w.from_at AND completed_at < w.end_at
  UNION ALL
  SELECT app_user_id, claimed_at FROM public.live_collectible_claims CROSS JOIN report_window w
  WHERE claimed_at >= w.from_at AND claimed_at < w.end_at
  UNION ALL
  SELECT app_user_id, entered_at FROM public.benefit_ticket_entries CROSS JOIN report_window w
  WHERE entered_at >= w.from_at AND entered_at < w.end_at
), participation AS MATERIALIZED (
  SELECT a.app_user_id, a.occurred_at, (a.occurred_at AT TIME ZONE 'Asia/Seoul')::date AS day
  FROM canonical_actions a JOIN public.app_users u
    ON u.id = a.app_user_id AND u.created_at <= a.occurred_at
), first_new_participation AS (
  SELECT n.id, n.cohort_date, min(p.occurred_at) AS first_at
  FROM new_users n JOIN participation p ON p.app_user_id = n.id AND p.occurred_at >= n.created_at
  GROUP BY n.id, n.cohort_date
), signup_daily AS (
  SELECT cohort_date AS day, count(*) AS n FROM new_users GROUP BY 1
), activation_daily AS (
  SELECT cohort_date AS day, count(*) AS n FROM first_new_participation
  WHERE (first_at AT TIME ZONE 'Asia/Seoul')::date = cohort_date GROUP BY 1
), event_daily AS (
  SELECT day, count(DISTINCT app_user_id) AS admin_active,
    count(DISTINCT app_user_id) FILTER (WHERE meaningful) AS meaningful_active
  FROM member_events GROUP BY 1
), participation_daily AS (
  SELECT day, count(DISTINCT app_user_id) AS users, count(*) AS actions FROM participation GROUP BY 1
), retention AS MATERIALIZED (
  -- Exact calendar-day return among signup cohorts, not rolling/ever-after retention.
  SELECT d.day AS cohort_date, lag.days AS lag_days,
    d.day + lag.days < w.end_date AS complete,
    CASE WHEN d.day + lag.days < w.end_date THEN count(a.app_user_id) END AS numerator,
    CASE WHEN d.day + lag.days < w.end_date THEN count(n.id) END AS denominator
  FROM days d CROSS JOIN report_window w CROSS JOIN (VALUES (1),(7)) AS lag(days)
  LEFT JOIN new_users n ON n.cohort_date = d.day
  LEFT JOIN active_days a ON a.app_user_id = n.id AND a.day = d.day + lag.days
  GROUP BY d.day, lag.days, w.end_date
), daily AS (
  SELECT d.day AS date, coalesce(s.n,0) AS new_accounts,
    coalesce(e.meaningful_active,0) AS meaningful_active_users,
    coalesce(e.admin_active,0) AS admin_active_users,
    coalesce(p.users,0) AS participating_users, coalesce(p.actions,0) AS participation_actions,
    jsonb_build_object('numerator',coalesce(v.n,0),'denominator',coalesce(s.n,0)) AS new_user_same_day_participation,
    jsonb_build_object('complete',r1.complete,'numerator',r1.numerator,'denominator',r1.denominator) AS d1,
    jsonb_build_object('complete',r7.complete,'numerator',r7.numerator,'denominator',r7.denominator) AS d7
  FROM days d LEFT JOIN signup_daily s USING(day) LEFT JOIN event_daily e USING(day)
  LEFT JOIN participation_daily p USING(day) LEFT JOIN activation_daily v USING(day)
  JOIN retention r1 ON r1.cohort_date = d.day AND r1.lag_days = 1
  JOIN retention r7 ON r7.cohort_date = d.day AND r7.lag_days = 7
), retention_totals AS (
  SELECT lag_days, jsonb_build_object(
    'cohort_from',min(cohort_date) FILTER (WHERE complete),
    'cohort_to_inclusive',max(cohort_date) FILTER (WHERE complete),
    'numerator',coalesce(sum(numerator),0),'denominator',coalesce(sum(denominator),0)
  ) AS value FROM retention GROUP BY lag_days
), verified_chain AS MATERIALIZED (
  -- Reuse the service's finalized-chain projection: excludes QA and deduplicates
  -- revisions/migration via sourceOccurrence. Never add replacement mints twice.
  SELECT s.verified_at, s.public_payload->'snapshot' AS snapshot
  FROM public.onchain_verified_snapshot s CROSS JOIN report_window w
  WHERE s.verified_at <= w.snapshot_at AND s.verified_at >= w.snapshot_at - interval '2 hours'
    AND s.public_payload->'snapshot'->>'chainId' = '91342'
    AND jsonb_typeof(s.public_payload->'snapshot'->'business') = 'object'
  ORDER BY s.verified_at DESC LIMIT 1
)
SELECT jsonb_build_object(
  'schema_version',2,
  'snapshot_at',w.snapshot_at,
  'total_users_now',(SELECT count(*) FROM public.app_users WHERE created_at < w.snapshot_at),
  'onchain',jsonb_build_object(
    'chain_id',91342,'network','GIWA Sepolia',
    'source','service finalized-chain snapshot business metrics; not chain-wide totals',
    'label','GIWA Sepolia · 서비스 검증 집계',
    'verified_at',(SELECT verified_at FROM verified_chain),
    'assets',(SELECT (snapshot->'business'->>'mintedCredentials')::bigint FROM verified_chain),
    'transactions',(SELECT (snapshot->'business'->>'currentActionTransactions')::bigint FROM verified_chain),
    'wallets',(SELECT (snapshot->'business'->>'uniqueActiveWallets')::bigint FROM verified_chain),
    'scope','current trusted native service actions excluding QA and migration double counting',
    'asset_definition','business mintedCredentials from canonical finalized-chain projection',
    'transaction_definition','business currentActionTransactions; unique transactions of trusted current service actions',
    'status',CASE WHEN EXISTS(SELECT 1 FROM verified_chain) THEN 'verified' ELSE 'unavailable_or_stale' END
  ),
  'window',jsonb_build_object('from_at',w.from_at,'end_at',w.end_at,'time_zone','Asia/Seoul','days',14),
  'definitions',jsonb_build_object(
    'active_users','추적된 로그인 회원: 관리자 개요와 동일한 이벤트(페이지 조회 포함); 전체 로그인 수 아님',
    'dau','직전 완료 KST 하루의 고유 활동 회원; previous는 그 전 하루',
    'wau','직전 완료 7일의 고유 활동 회원; previous는 겹치지 않는 이전 7일',
    'mau','직전 완료 30일의 고유 활동 회원; previous는 겹치지 않는 이전 30일',
    'total_users_now','수집 시각 snapshot_at 이전에 생성된 현재 DB 회원; cumulative_users는 완료일 경계 기준',
    'admin_active_event_names',d.admin_events,'meaningful_active_event_names',d.meaningful_events,
    'participation_sources',ARRAY['fan_passports','fan_reactions','live_reservations','live_attendances',
      'live_survey_responses','live_journey_completions','live_collectible_claims','benefit_ticket_entries'],
    'retention','signup cohort returning via meaningful tracked event on exact KST D1/D7',
    'participation_actions','canonical business rows, not telemetry; journey/claim/issuance are separate actions',
    'first_participation','first canonical action at or after account creation; same KST signup date',
    'freshness','latest authenticated event occurred_at and earliest any-event created_at, both clipped before end_at'
  ),
  'cumulative_users',(SELECT count(*) FROM public.app_users WHERE created_at < w.end_at),
  'daily',(SELECT jsonb_agg(to_jsonb(daily) ORDER BY date) FROM daily),
  'dau',jsonb_build_object(
    'current',(SELECT count(DISTINCT app_user_id) FROM member_events WHERE occurred_at >= w.end_at - interval '24 hours'),
    'previous',(SELECT count(DISTINCT app_user_id) FROM member_events
      WHERE occurred_at >= w.end_at - interval '48 hours' AND occurred_at < w.end_at - interval '24 hours'),
    'current_from',w.end_at - interval '24 hours','previous_from',w.end_at - interval '48 hours','end_at',w.end_at
  ),
  'wau',jsonb_build_object(
    'current',(SELECT count(DISTINCT app_user_id) FROM member_events WHERE occurred_at >= w.week_at),
    'previous',(SELECT count(DISTINCT app_user_id) FROM member_events WHERE occurred_at >= w.from_at AND occurred_at < w.week_at),
    'current_from',w.week_at,'previous_from',w.from_at,'end_at',w.end_at
  ),
  'mau',jsonb_build_object(
    'current',(SELECT count(DISTINCT app_user_id) FROM member_events WHERE occurred_at >= w.month_at),
    'previous',(SELECT count(DISTINCT app_user_id) FROM member_events WHERE occurred_at < w.month_at),
    'current_from',w.month_at,'previous_from',w.activity_from_at,'end_at',w.end_at
  ),
  'retention',jsonb_build_object('d1',(SELECT value FROM retention_totals WHERE lag_days=1),
    'd7',(SELECT value FROM retention_totals WHERE lag_days=7)),
  'latest_event_at',(SELECT max(occurred_at) FROM public.fan_product_events
    WHERE app_user_id IS NOT NULL AND occurred_at < w.end_at AND created_at < w.end_at),
  'earliest_tracked_at',(SELECT min(created_at) FROM public.fan_product_events
    WHERE occurred_at < w.end_at AND created_at < w.end_at)
) AS report
FROM report_window w CROSS JOIN definitions d) q;
  RETURN result;
END $function$
$definition$;
  end if;

  if exists (
    select 1
    from pg_proc p
    cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) grant_row
    where p.oid = to_regprocedure(signature)
      and grant_row.privilege_type = 'EXECUTE'
      and (grant_row.grantee = 0 or pg_get_userbyid(grant_row.grantee) in ('anon', 'authenticated', 'service_role'))
  ) then
    revoke all on function public.kyaa_daily_growth_report(timestamp with time zone)
      from public, anon, authenticated, service_role;
  end if;

  if exists (select 1 from pg_roles where rolname = 'kyaa_growth_reporter')
     and not has_function_privilege('kyaa_growth_reporter', signature, 'EXECUTE') then
    grant execute on function public.kyaa_daily_growth_report(timestamp with time zone) to kyaa_growth_reporter;
  end if;
end
$migration$;

commit;
