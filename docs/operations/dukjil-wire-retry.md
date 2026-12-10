# 덕질 보상 재시도 대기열 점검

운영 조회는 board/tasks/PROD-READ/prod-read.sh에 SELECT 파일을 전달한다. 대기 건수와 가장 오래된 실패는 다음 쿼리로 확인한다.

```sql
SELECT count(*) AS pending, min(created_at) AS oldest,
       count(DISTINCT app_user_id) AS members
FROM public.dukjil_wire_failures
WHERE resolved_at IS NULL AND gave_up_at IS NULL;
```

실패 행의 error_state, error_message, attempts를 함께 본다. 댓글은 source_key와 fan_post_comments.id를 대조하고, 같은 회원·행동·출처의 dukjil_action_log를 확인한다. 삭제된 댓글은 재시도 함수가 지급 없이 닫을 수 있다.

5분 주기 작업 이름은 dukjil-wire-retry다. 운영 DB에서 pg_cron과 cron.job 존재를 먼저 확인한다. CloudWatch RDS 로그에 함수명이 없으면 마지막 실행 시각은 미확인으로 기록한다. 실제 재처리나 일정 변경에는 별도 운영 승인이 필요하다.

2026년 12월 10일 조사 결과와 대상 한정 SQL 초안은 board/tasks/OPS-DUKJIL-WIRE-QUEUE-1210/report.md에 있다.
