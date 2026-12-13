# 지갑 상태 머신 — 포인트·스탬프·하트·응모권·래플·인증·게임 판

2026-12-13 감사(WALLET-STATE-MACHINE-AUDIT-1213) 기준. 상태·불변량·전이는 `supabase/migrations`를 끝까지 적용한 뒤의 실제 함수 본문을 읽어 적었다. 시험은 `supabase/tests/wallet_state_machine.sql`(순서대로), `supabase/tests/wallet_state_machine_race.sh`(동시 요청), `supabase/tests/chemi/finish_cancel_lock_order.sh`(잠금 순서)이고, 모두 `scripts/verify-clean-migration-chain.sh`가 만든 일회용 DB에서만 돈다.

고치면 이 문서도 같이 고친다. 표의 "시험" 칸이 비어 있으면 그 줄은 코드를 읽어 확인했지만 이 감사에서 만든 시험이 없다는 뜻이다(기존 시험이 있으면 이름을 적었다).

## 0. 공통 규칙

| 규칙 | 내용 | 근거 |
|---|---|---|
| 하루 | 한국 날짜. 모든 일일 한도는 `dukjil_kst_date()`로 센다. 자정(00:00 KST)에 새 날 | `dukjil_kst_date`, `group_wallet_ad_day_start` |
| 주 | 월요일 00:00(KST)에 시작. 게임 주간 랭킹·주 5일 상자 | `date_trunc('week', …)` |
| 요청 키 | 같은 요청을 다시 보내면 첫 결과를 그대로 돌려준다. 같은 키에 다른 내용이면 거절한다 | `GROUP_WALLET_REQUEST_CONFLICT`, `CHEMI_REQUEST_KEY_REUSED` |
| 잠금 순서 | 지갑 쓰기는 회원별 잠금을 먼저, 그다음 행 잠금. 이 순서를 어기면 교착이 난다(§8 결함 1) | `group_wallet_lock`, `chemi_lock_user` |
| 원장 | 지갑 원장 행은 고치거나 지우지 않는다(트리거로 막힘) | `mobile_fan_economy_ledger_immutable`, `fan_ticket_ledger_append_only`, `chemi_paid_points_immutable` |

## 1. 포인트(fan_point)

저장: `mobile_fan_economy_ledger`(asset `fan_point`, 크리에이터 없는 회원 지갑 행). 쓰기는 `group_wallet_post(owner, asset, amount, source_type, source_id)` 하나로만 한다.

상태: 잔액 = 원장 합. 행마다 `resulting_balance`와 `owner_sequence`가 있다.

| 불변량 | 내용 | 막는 곳 | 시험 |
|---|---|---|---|
| P1 | 잔액 ≥ 0 | `GROUP_WALLET_INSUFFICIENT_BALANCE`, `resulting_balance >= 0` 검사 | `wallet_state_machine.sql` §1, `…_race.sh` 1 |
| P2 | `(회원, 자산, source_type, source_id)`는 한 번만 쓴다. 같은 출처를 다시 쓰면 첫 행을 돌려주고, 금액이 다르면 거절 | 회원 잠금 + `group_wallet_economy_source` 부분 유일 인덱스 | `wallet_state_machine.sql` §1 |
| P3 | 잔액 = 원장 합 | 같은 트랜잭션에서 한 함수가 행과 잔액을 같이 만든다 | 위 시험 마지막 단언 |
| P4 | source_type은 허용 목록 안에서만(예: `chemi_reward`, `chemi_game_extra`, `chemi_game_refund`, `chemi_date`, `chemi_ask_extra`, `chemi_newyear_month`, `group_exchange`, `dukjil_action`, `dukjil_proof`, `group_raffle_entry`) | `group_wallet_post` 안의 목록 | |

전이: 적립(+) 또는 차감(−) 한 번. 차감은 잔액이 모자라면 아무것도 쓰지 않고 거절. 환불은 원래 차감 행의 금액을 반대로 한 번(출처 `chemi_game_refund`, 출처 id = 판 id).

### 1-1. 유료 마일리지(chemi_paid_point_ledger)

활동 포인트와 따로 센다. 날짜 운세 열기에서만 쓰고(활동 포인트를 먼저, 부족분만 유료), 티켓 교환에는 쓸 수 없다.

| 주문 상태 | 알림 | 결과 |
|---|---|---|
| 열림(`chemi_point_orders` 행만) | DONE | +100 한 번(주문당) |
| 열림 | DONE 다시 | 변화 없음 |
| 충전됨 | CANCELED | 유료 잔액 ≥ 100이면 −100, 모자라면 `POINT_REFUND_REVIEW`로 거절하고 아무것도 쓰지 않음 |
| 열림 | CANCELED(승인 알림보다 먼저) | +100과 −100을 같이 써서 0 |
| 취소됨 | DONE이 늦게 옴 | 변화 없음(취소 유지) |

불변량: 유료 잔액 ≥ 0, 주문당 `topup` 한 행·`cancel` 한 행(유일 인덱스 `(order_id, reason)`). 시험: `wallet_state_machine.sql` §4, `…_race.sh` 7, 기존 `chemi/point_ledger.sql`.

## 2. 일일 포인트 적립(덕질 → 포인트+스탬프)

`record_dukjil_action(회원, 크리에이터, 행동, 출처, 요청 키, 값)`이 포인트·스탬프·로그를 한 트랜잭션에서 쓴다.

| 불변량 | 내용 |
|---|---|
| D1 | `(회원, 행동, 출처)` 한 번. 같은 출처가 다른 요청 키로 오면 `SOURCE_REUSED`, 같은 요청이면 첫 결과 |
| D2 | 한도(사용자·일, 사용자·월, 크리에이터·월)를 넘으면 포인트 0. 포인트도 스탬프도 못 받으면 `DUKJIL_DAILY_LIMIT`으로 거절(로그 없음) |
| D3 | 첫 증빙은 높은 포인트(`firstPoints`), 이후는 기본값 |
| D4 | 포인트·스탬프·로그는 모두 쓰이거나 모두 안 쓰인다 |

시험: 기존 `dukjil/dukjil_p1.sql`, `dukjil_concurrency.sh`, `dukjil_b3_concurrency.sh`.

## 3. 응모권(티켓)

저장: `fan_ticket_ledger`(회원 지갑은 `celebrity_id is null`). 100P → 응모권은 `exchange_owned_group_wallet`.

| 불변량 | 내용 | 시험 |
|---|---|---|
| T1 | 응모권 잔액 ≥ 0, 원장은 고치지 않는다 | 기존 `fan_ticket_ledger_append_only` |
| T2 | 교환 1회 = 포인트 −(100×개수), 응모권 +개수, 영수증 1건 | `wallet_state_machine.sql` §2, `…_race.sh` 2 |
| T3 | 같은 요청 키는 한 번만. 키는 같고 개수가 다르면 `GROUP_WALLET_REQUEST_CONFLICT` | 위와 같음 |
| T4 | 광고 세션 1개 = 교환 1번. 회원당 열린 세션은 하나(`group_wallet_ad_sessions_open`) | `…_race.sh` 3 |
| T5 | 하루 교환 수 = 그날 쓰인 세션 수 ≤ 한도. 세션은 교환이 성공할 때만 쓰인다 | `wallet_state_machine.sql` §2 |

광고 세션: 발급 → 노출 → 보상 허용 → 사용 | 무효(만료·교체·너무 빠름).

전이표(교환):

| 현재 | 요청 | 조건 | 결과 |
|---|---|---|---|
| 세션 허용됨 | 교환(새 키) | 잔액 충분, 일일 한도 미만 | 세션 사용, −포인트, +응모권, 영수증 |
| 세션 허용됨 | 교환(새 키) | 잔액 부족 | 거절, 세션·잔액 그대로 |
| 세션 사용됨 | 교환(같은 키·같은 내용) | | 첫 결과(`replayed`) |
| 세션 사용됨 | 교환(다른 키) | | `GROUP_WALLET_AD_SESSION_INVALID` |

## 4. 래플

### 4-1. 가입 이벤트(signup_raffle_*)

| 상태 | 전이 |
|---|---|
| 참가 안 함 | 응모(기간 안) → 참가. 기간 밖이면 거절. 같은 회원이 다시 응모해도 한 줄(`existing`) |
| 참가 | 새로고침마다 활동 줄(출석·댓글·여권·커뮤니티·친구)을 다시 계산한다. 기간 밖에서 일어난 활동은 세지 않는다 |
| 마감 후 | 추첨은 한 번만 저장한다. 두 번째 호출은 첫 당첨자를 돌려준다. 마감 전 첫 추첨은 DB 시계로 거절 |

불변량: 회원당 참가 한 줄, 이벤트당 추첨 한 줄. 시험: `wallet_state_machine_race.sh` 8, 기존 `server/signup-event/*.test.ts`.

### 4-2. 그룹 래플(group_raffles)

| 상태 | 조건 | 전이 |
|---|---|---|
| 승인 대기 → 승인 | | 응모 가능(기간 안) |
| 응모 중 | 멤버, 조건 충족, 1인 한도 이하 | 응모권 −개수(`group_raffle_entry`), 응모 행 |
| 응모 중 | 관리자 취소(추첨 전) | 응모 행마다 응모권 환불, `cancelled_at` |
| 마감 후 | 크론이 `group_raffle_advance` | 추첨 한 번(`drawn_at`), 당첨자 `information_required`(디지털은 바로 `submitted`) |
| `information_required` | 제출 기한 지남 | `expired`, 다음 순번이 채움 |
| `submitted` | 관리자 | `fulfilled` |

불변량: 응모 합 ≤ 1인 한도, 취소된 래플은 추첨되지 않고 응모권은 한 번만 돌아온다. 행 잠금(`for update`)으로 직렬화. 시험: 기존 group raffle 시험.

## 5. 인증(certification_submissions)

```
pending ──▶ in_review ──▶ approved            (끝)
   │            ├────────▶ rejected            (끝)
   │            └────────▶ changes_requested ──(다시 제출)──▶ pending
   ├────────────────────▶ approved / rejected / changes_requested
```

| 불변량 | 내용 | 막는 곳 |
|---|---|---|
| C1 | 상태는 `review_certification_proof`로만 바뀐다 | `proof_block_legacy_review` 트리거 |
| C2 | 반려·수정 요청은 포인트·스탬프를 만들지 않는다 | 보상은 승인 분기에만 있다 |
| C3 | 승인 = 스탬프 + 포인트 + 칭호 + 게시글이 한 트랜잭션. 하나라도 못 쓰면 승인 전체가 되돌아간다 | `PROOF_STAMP_UNAVAILABLE` |
| C4 | 같은 결정·같은 리비전을 다시 보내면 첫 결과(`replayed`), 보상 두 번 없음 | 리비전 검사 |
| C5 | 다른 리비전이면 `REVISION_CONFLICT`, 허용되지 않은 전이면 `INVALID_TRANSITION` | |
| C6 | 멤버십·SNS 증빙은 플랫폼당 한 번 승인 | `PROOF_ALREADY_APPROVED` |

시험: 기존 `passport/passport_p3.sql`, `proof_membership_once.sql`, `proof_resubmit_request_key.sql`, `passport_proof_after_claim.sql`.

## 6. 스탬프와 하트

- 스탬프는 `community_stamps`. 같은 `(회원, 종류, 출처 키)`는 한 장이다(`dukjil_issue_stamp_base`).
- 하트: 페이지 청구로 받는 길은 닫혔다(`claim_passport_page` → `PASSPORT_HEART_CLAIM_RETIRED`). 하트 = 한 번 변환한 값(`fan_heart_conversions`, 스탬프 9장 = 하트 1, 나머지는 `remainder`)과 기존 청구 원장 합이다.
- 변환은 `(회원, 크리에이터)`마다 한 번(`on conflict do nothing`), 기준 시각 이전에 발급되고 취소되지 않은 스탬프만 센다.

| 불변량 | 내용 |
|---|---|
| H1 | 하트 ≥ 0, 변환 하트 = ⌊세어진 스탬프 ÷ 9⌋ |
| H2 | 변환을 다시 돌려도 이미 변환된 쌍은 바뀌지 않는다 |

## 7. 게임 판(chemi_game_plays)

판 상태: `issued`(발급) → `verified`(끝) | `void`(나감) | `refunded`(취소). (`submitted`·`review`는 제약에는 있으나 지금 함수가 쓰지 않는다.)

| 불변량 | 내용 | 시험 |
|---|---|---|
| G1 | 게임·날마다 무료 판 ≤ `chemi_free_plays`(등급별, 기본 3). 환불된 판은 세지 않는다 | `wallet_state_machine.sql` §3, `…_race.sh` 4 |
| G2 | 추가 판은 무료 판을 다 쓴 뒤에만. 값은 서버가 부른 값(`chemi_extra_play_price`)과 같아야 한다. 2027-01-01부터 10→30→50→100·상한 없음, 그 전은 20·하루 3판 | 기존 `chemi/extra_play_price.sql` + §3 |
| G3 | 추가 판 차감 = 판당 원장 한 행(출처 = 판 id). 시작을 다시 보내면(같은 키) 또 차감하지 않는다 | §3 |
| G4 | 환불은 발급 30초 안·`issued`일 때만, 원래 차감액 그대로 한 번. 두 번째 취소·직접 환불은 변화 없음 | §3, `…_race.sh` 5 |
| G5 | 나간 판(`void`)·끝난 판은 환불하지 않는다. 나간 판은 이어 하지 않는다(결정 11/17) | §3 |
| G6 | 시작보다 취소가 먼저 오면 그 키는 영구히 닫힌다(`CHEMI_REQUEST_KEY_REUSED`) | §3 |
| G7 | 끝내기·취소·환불은 모두 회원 잠금을 먼저 잡고 판 행을 잠근다 | `chemi/finish_cancel_lock_order.sh` |

전이표:

| 현재 | 요청 | 조건 | 결과 |
|---|---|---|---|
| (없음) | 시작(무료) | 무료 판 남음 | `issued`, 가장 작은 빈 칸 |
| (없음) | 시작(추가) | 무료 소진, 값 일치, 잔액 충분 | `issued`, 포인트 차감 |
| `issued` | 끝내기(같은 점수·기록) | | `verified`, 이후 같은 호출은 첫 결과 |
| `issued` | 나가기 | | `void` |
| `issued` | 취소 | 30초 안 | `refunded`(추가 판이면 환불) |
| `verified`·`void` | 취소 | | 변화 없음(`refunded:false`) |
| `refunded` | 끝내기 | | `CHEMI_INVALID` |

## 8. 이번 감사에서 확정한 결함과 고친 것

### 결함 1 — 짝 맞추기 끝내기와 취소가 서로 기다리다 교착(고침)

- 원인: `chemi_match_finish_stages`가 판 행을 `for update`로 먼저 잠그고, 그 안에서 `chemi_match_finish`가 회원 잠금을 잡았다. 취소·환불·런 끝내기·코스 끝내기는 회원 잠금을 먼저, 판 행을 나중에 잡는다. 같은 판에 둘이 겹치면 서로를 기다린다.
- 재현: 일회용 DB에서 취소 쪽이 회원 잠금을 잡고 있는 동안 실제 `chemi_match_finish_stages`를 부르면 `deadlock detected`(PostgreSQL이 한쪽을 종료). API는 이 오류를 `CHEMI_UNAVAILABLE` 503으로 돌려준다. 끝내기가 희생되면 점수 제출이 한 번 실패하고, 그 사이 취소가 판을 환불해 점수가 사라질 수 있다.
- 영향: 같은 판에 대한 끝내기와 취소가 동시에 도착할 때만(시작 응답이 늦어 취소가 나간 뒤 응답이 도착해 끝내기까지 한 경우, 두 탭). 포인트 합계는 틀어지지 않는다. 낮음.
- 고침: `supabase/migrations/20270120126000_chemi_match_finish_lock_order.sql` — 함수 첫 줄에 회원 잠금을 추가. 본문은 그대로.
- 시험: `supabase/tests/chemi/finish_cancel_lock_order.sh`(수정 전 실패 확인, 수정 후 통과).

## 9. 코드로는 확인했지만 재현하지 못한 것(가능성만)

| # | 내용 | 왜 확정하지 못했나 |
|---|---|---|
| 가1 | `chemi_cancel_play`가 30초 안에 `issued` 판을 무제한 취소할 수 있어, 판을 시작해 시드(짝 맞추기는 판마다 무작위)를 보고 마음에 들지 않으면 취소해 다시 뽑는 일이 가능하다. 런은 시드가 날짜별 고정이라 해당 없음 | 서버가 판 결과를 모르는 시점의 취소라 포인트·횟수는 안 틀어진다. 공정성 정책 결정이 필요 |
| 가2 | 충전(topup) 주문은 브라우저가 돌아와서 `refresh`를 불러야 정산된다. 주문 번호는 `sessionStorage`에만 있다. 결제사는 아직 없다(`pointPaymentProvider()`가 `undefined`)이고 개발 환경 전용이라, 결제사를 붙일 때 돌아오지 못한 결제의 회수 경로가 필요하다 | 지금은 결제사가 없어 재현 불가 |
| 가3 | `submit_fan_insta_repost`, `enter_owned_benefit_without_fulfillment_policy` 등은 행 잠금 뒤에 지갑 잠금을 잡는다(자동 점검 목록). 반대 순서로 도는 경로가 있는지 확인하지 못했다 | 반대 순서의 호출 경로를 찾지 못했고 기존 동시성 시험이 통과한다 |
| 가4 | 광고 교환 한 번에 최대 1000개(10만 포인트)까지 바꿀 수 있고 일일 한도는 "교환 횟수"다 | 설계 의도로 보여 결함으로 세지 않음. 제품 결정 확인 필요 |
| 가5 | `chemi_claim_pending_points`는 오늘 날짜 대기 보상만 받는다. 어제 읽고 오늘 여권을 만들면 그 3P는 못 받는다 | 결정 문서에 없는 동작이나, 의도인지 확인하지 못했다 |
| 가6 | 기존 시험 `chemi/point_ledger.sql`이 날짜 운세 값을 3으로 가정해 지금 값(10)에서 실패한다 | 코드 결함이 아니라 시험이 낡음. 이번 범위 밖이라 고치지 않음 |
