# 광고 깔때기 표와 규칙 제안 (ADS-AUTO-R1-1129)

광고(또는 채널·국가)별로 **지출 → 클릭 → 도착 → 가입 → 다시 온 사람 → 다시 온 사람 1명당 비용**을 한 표로 만들고, 규칙에 걸리는 광고·국가·경보를 **제안**으로 낸다. 광고 계정·운영 DB·예산은 건드리지 않는다.

## 쓰는 법 (감독)

```bash
# 1. 플랫폼 내보내기 CSV: X Ads Manager·Google Ads 에서 '일별 × 광고' 보고서(열: 날짜, 캠페인, 광고 이름, 지출, 클릭)를 CSV 로 받는다.
# 2. 운영 읽기 SQL (날짜는 KST, 끝날은 포함 안 함). prod-read.sh 에 이 출력을 넣어 결과를 파일로 저장한다.
node scripts/ads-funnel/ads-funnel.mjs sql 2026-11-30 2026-12-03 > /tmp/ads-funnel.sql
#    → 운영 읽기 도구로 실행한 결과를 out.txt 로 저장 (psql 출력 그대로, 첫 칸이 AD 인 줄만 읽는다)
# 3. 광고 도착 주소가 살아 있는지 (선택)
node scripts/ads-funnel/check-links.mjs urls.txt > links.json
# 4. 표와 제안
node scripts/ads-funnel/ads-funnel.mjs report --sql-output out.txt --spend x=x.csv --spend google=google.csv --links links.json --out ./ads-out
```

종료 코드: 0 제안 없음 · 10 제안 있음 · 12 경보 있음 · 2 입력 오류. 결과: `funnel.md`(표), `proposals.md`(사람이 읽는 제안), `proposals.json`(부감독 광고 보고가 읽는 형식).

## 정의

- **도착**: `acquisition.session_landing` 중 `channel=paid`. 로그인 회원이면 회원, 아니면 익명 세션을 한 사람으로 센다.
- **가입**: 첫 접점 이벤트(서버 가입 기록 먼저, '모르는 이유'만 적힌 것은 뒤, 그다음 시각 순 — `supabase/reports/signup-sources.sql`과 같은 순서)가 `paid`인 회원.
- **다시 온 사람**: 가입 20시간 뒤부터 48시간 안에 이벤트가 하나라도 있는 회원. 분모(`다시 온 사람/48시간 지난 가입`)는 가입한 지 48시간이 지난 회원만이라 아직 기다리는 가입은 빠진다.
- 광고는 `utm_source`·`utm_campaign`·`utm_content`로 가른다. 주소 규칙은 `apps/web/features/analytics/README.md`의 '광고 링크 규칙과 클릭 번호'. CSV의 캠페인·광고 이름은 그 값과 같아야 합쳐진다(`x-` 같은 플랫폼 접두는 맞춰 준다). 이름을 못 맞춘 지출은 도착·가입 0으로 따로 보인다.
- 클릭 번호 값은 SQL 이 읽지만 출력하지 않는다(값이 저장된 가입 수만).

## 규칙 (`rules.config.json`, 제안만)

| 규칙 | 조건 | 제안 | 실행 |
|---|---|---|---|
| (a) 광고 끄기 | 표본 가입 ≥ 5 그리고 다시 온 사람 1명당 > ₩20,000 (다시 온 사람 0명이면 지출 ≥ ₩20,000). 마지막 날 지출이 0인 광고는 이미 멈춘 것으로 본다 | `off_ad` | 부감독(자율) |
| (b) 국가 빼기 | 캠페인 이름 끝 `_xx` 국가의 클릭 ≥ 200 이고 도착/클릭 < 15% | `drop_country` | 부감독(자율) |
| (c) 경보 | 하루 지출 > 승인 상한(구글 ₩44,000·X ₩15,000) · 도착률이 전날 대비 50% 이상 하락(양일 클릭 ≥ 100) · 광고 링크가 4xx·5xx·열리지 않음 | `alert_*` | 즉시 알림 |

예산 올리기·새 채널은 엔진이 만들 수 없다(`ALLOWED_KINDS` 시험으로 고정). 임계값은 광고 결과를 보고 그 자리에서 고치지 않고 `rules.config.json`을 따로 바꾼다.

## 시험

```bash
node --test scripts/ads-funnel/*.test.mjs
```

`ads-funnel.test.mjs`는 가짜 CSV·가짜 SQL 출력·로컬 HTTP 서버로, `ads-funnel-sql.test.mjs`는 일회용 PostgreSQL(임시 폴더, 소켓만 열림, 없으면 건너뜀)에 가짜 가입·도착 행을 넣고 SQL 을 실제로 돌린다. 운영 DB 는 읽지 않는다.
