# 덕질 보상 재시도 대기열 점검

## 누가 재시도를 돌리나

AWS 데이터베이스(RDS)에는 pg_cron이 없다. 마이그레이션의 `cron.schedule`은 운영과 DEV에서 아무 일정도 만들지 않는다. 재시도는 AWS 예약 작업이 `byus-maintenance-<환경>` Lambda를 부르고, Lambda가 service_role로 DB 함수를 호출해서 돈다. 목록은 `infrastructure/aws/platform/cron-ownership.json`의 `maintenanceTasks`다.

| 예약 작업 | DB 함수 | 주기(UTC) |
|---|---|---|
| dukjil-wire-retry | retry_dukjil_wire_failures | 5분(1, 6, 11…분) |
| dukjil-content-corrections | retry_dukjil_content_corrections | 5분(2, 7, 12…분) |
| fan-tier-bonus-retry | retry_fan_tier_bonus_grants | 5분(3, 8, 13…분) |
| home-rankings | ensure_home_rankings | 10분(4, 14, 24…분) |
| share-proof-capture-cleanup | request_share_proof_capture_cleanup | 매일 04:19 |
| ad-click-id-retention | purge_expired_ad_click_ids | 매시 39분 |

예약 작업은 `EnableSchedules=true`인 환경에서만 켜진다. 현재 운영만 켜져 있고 DEV는 꺼져 있어, DEV의 재시도 대기열은 자동으로 줄지 않는다.

## 새 주기 작업을 추가할 때

마이그레이션에 `cron.schedule`만 넣으면 운영에서 돌지 않는다. 다음 네 곳을 함께 바꾼다. 빠지면 `node --test scripts/aws-release-cron-migrations.test.mjs`가 `PG_CRON_JOB_WITHOUT_AWS_SCHEDULE`로 실패한다.

1. `cron-ownership.json`의 `legacyPgJobs`(pg_cron 작업 이름 → 예약 작업 이름)와 `maintenanceTasks`
2. `scheduled-workers.json`의 `AWS::Scheduler::Schedule`
3. `apps/web/server/mobile-media/aws-entry.ts`의 `maintenanceRpcs`
4. 함수의 service_role 실행 권한(인자는 모두 기본값이 있어야 한다)

maintenance Lambda는 동시에 3개까지만 돌고 재시도가 없다. 같은 분에 여러 작업이 몰리지 않게 분을 어긋나게 잡는다.

## 대기열 확인

대기 건수와 가장 오래된 실패는 읽기 전용 조회로 확인한다.

```sql
SELECT count(*) AS pending, min(created_at) AS oldest,
       count(DISTINCT app_user_id) AS members, max(attempts) AS max_attempts
FROM public.dukjil_wire_failures
WHERE resolved_at IS NULL AND gave_up_at IS NULL;
```

- `attempts`가 0인 채 30분이 지났으면 재시도가 돌지 않는 것이다. Lambda `byus-maintenance-prod`의 CloudWatch 로그에서 `dukjil-wire-retry` 호출과 오류를 본다.
- `attempts`가 늘고 `error_message`가 같으면 그 행 자체의 문제다. 5회 실패하면 `gave_up_at`이 채워지고 더 시도하지 않는다.
- 댓글은 `source_key`와 `fan_post_comments.id`를 대조한다. 삭제·숨김된 글과 댓글은 재시도 함수가 지급 없이 닫는다.

실제 재처리나 일정 변경에는 별도 운영 승인이 필요하다.
