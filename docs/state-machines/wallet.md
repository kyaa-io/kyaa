# 지갑 상태 머신 — 포인트·스탬프·하트·응모권·래플·인증·게임 판

2026-12-13 감사(WALLET-STATE-MACHINE-AUDIT-1213)와 2차(…-R2-1213) 기준. 상태·불변량·전이는 `supabase/migrations`를 끝까지 적용한 뒤의 실제 함수 본문을 읽어 적었다. 화면·API가 어느 전이를 부르는지는 §10, 시나리오별 시험은 §11이다. 시험은 `supabase/tests/wallet_state_machine.sql`(순서대로), `wallet_state_machine_race.sh`(동시 요청), `wallet_state_machine_scenarios.sh`(두 탭 인증 승인·래플 추첨·중간 끊김·주/자정 경계), `chemi/finish_cancel_lock_order.sh`(잠금 순서), `signup_raffle_draw_evidence.sh`(가입 래플 저장된 추첨·사용자 결과)이고, 모두 `scripts/verify-clean-migration-chain.sh`가 만든 일회용 DB에서만 돈다.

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

### 2-1. 화면 → API → 함수 → 응답 (행동별)

서버는 모든 행동을 `awardDukjilActionDetailed`(`apps/web/server/dukjil/award.ts:58`) 하나로 `record_dukjil_action`에 보낸다. 요청 키는 회원·행동·출처로 정해 같은 행동은 다시 보내도 같은 키가 된다(`award.ts:25`). 지급이 실패해도 본 동작(글·댓글·좋아요)은 되돌리지 않는다: 이 호출은 예외를 던지지 않고 `null`을 돌려준다(`award.ts:34`). 조용히 넘기는 코드는 `award.ts:32`의 목록(정책 꺼짐·일일 한도·패스포트 없음·같은 출처·너무 짧은 글·같은 본문 등)이다. DB 답은 `{points, stampId, capped, reason, replayed}`(`features/passport/domain/dukjil-types.ts:44`)이고, 글·댓글·좋아요 응답은 이것을 `reward` 키로 줄여 싣는다(`dukjilWriteReward`, `award.ts:50`): 새로 지급했으면 `{reward:{points, stamps}}`, 한도·짧은 글·같은 본문·패스포트 없음이면 `{reward:{points:0, stamps:0, skippedReason}}`, 다시 보낸 요청이거나 알릴 것이 없으면 `reward` 키 자체가 없다.

| 행동(action) | 화면 | API | 서버가 지급을 부르는 곳 | 출처 키(D1) | 응답 |
|---|---|---|---|---|---|
| `post` 팬 게시판 글 | `features/fan-posts/ui/post-composer.tsx:167` | `POST /api/celebrities/[slug]/posts`(`app/api/celebrities/[slug]/posts/route.ts:17`, 프로그램 글은 `…/programs/[program]/posts`) | `server/fan-posts/routes.ts:246` — 새로 쓴 글만(`written.replayed`면 부르지 않음) | 글 id | 201, 글 + `reward`(`missionReward`, `routes.ts:89`) |
| `post` 그룹 글 | 화면 파일은 확인하지 않음 | `POST /api/groups/[id]/posts`(`app/api/groups/[id]/posts/route.ts:4`) | `server/groups/routes.ts:230` → `awardGroupPost`(`routes.ts:21`) | 글 id | 글 + `reward` |
| `comment` 댓글·답글 | `features/fan-posts/ui/fan-post-detail.tsx:121` | `POST /api/posts/[id]/comments`(`app/api/posts/[id]/comments/route.ts:17`) | `server/fan-posts/routes.ts:304`. 답글인데 이 지급이 0이면 같은 응답 안에서 `record_social_earn('comment_reply')`로 한 번 더(`routes.ts:305`~309) | 댓글 id | 201, 댓글 + `reward`. 화면은 토스트(`fan-post-detail.tsx:123`) |
| `reaction` 글 좋아요 | `features/fan-posts/ui/post-card.tsx:78` | `PUT /api/posts/[id]/like`(`app/api/posts/[id]/like/route.ts:15`) | `server/fan-posts/routes.ts:329`(`liked`)·`:335`(`reaction=like`) | `post-like:<글 id>`(취소 뒤 다시 눌러도 한 번) | 새 지급이면 `reward`, 아니면 키 없음. 화면은 `celebrateReward`(`post-card.tsx:81`) |
| `reaction` 크리에이터 반응 | `features/reaction/ui/reaction-action.tsx:108`·`:155`, `app/s/x/use-like-mission.ts:62` | `POST /api/celebrities/[slug]/reactions`(`app/api/celebrities/[slug]/reactions/route.ts:25`) | `server/reaction/reaction-route.ts:30` | `creator-reaction:<slug>:<KST 날짜>`(크리에이터·하루 한 번) | 반응 결과만. 지급 결과는 응답에 싣지 않는다(호출이 결과를 버림) |
| `comment`·`reaction` 아티스트 소식 | 화면 파일은 확인하지 않음 | `POST /api/celebrities/[slug]/notices/[noticeSlug]/comments`, `PUT …/reaction` | `server/fanpage/routes.ts:155`·`:181`(`noticeAward`, `routes.ts:25`) | 댓글 id / `notice-reaction:<소식 id>` | `reward` |
| `share` 공유 증빙 | 운영 심사 | `POST /api/admin/share-proofs/[id]/review` | `server/share-proof/admin.ts:61` → `payShareProof`(`server/share-proof/pay.ts:14`, 안에서 `pay_fan_share_proof`) | `share-proof:<증빙 id>` | 심사 응답의 지급 결과 |
| `cheer` 응원 | 화면에서 부르는 곳을 코드 검색으로 찾지 못함 | `POST /api/me/dukjil/cheer`(`app/api/me/dukjil/cheer/route.ts:4`) | `server/dukjil/routes.ts:122` → `cheer_dukjil_favorite` → `record_dukjil_action('cheer')`(`20261220032000_b3_cheer.sql:24`, 키는 회원·KST 날로 바뀜) | 회원·KST 날 | `{earned, stamped, replayed, celebrity:{slug}}`, 같은 날 두 번째는 `earned:0` |
| `proof` 인증 승인 | §10-1 | §10-1 | `review_certification_proof` 안 | 인증 id | §10-1 |

오늘 얼마나 받을 수 있는지 읽는 길: `GET /api/me/dukjil/today`(`server/dukjil/routes.ts:89`, `read_dukjil_today`), 화면 쪽 읽기는 `features/dukjil/ui/dukjil-provider.tsx:93`.

한계: 위 줄은 코드를 읽어 연결했다. 브라우저에서 눌러 보거나 API를 실제로 부른 기록은 없다(§7). `invite`·`quiz`·`subscription`·`live_*`·`survey`·`mission`·`event_*` 행동은 이 서버 코드의 호출처를 이번에 따라가지 않았다.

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

불변량: 회원당 참가 한 줄, 이벤트당 추첨 한 줄. 시험: `wallet_state_machine_race.sh` 8, 기존 `server/signup-event/*.test.ts`, 저장된 추첨과 사용자 결과 읽기는 `signup_raffle_draw_evidence.sh`(§11, 일회용 DB에서 성공 실행).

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

### 6-1. 변환은 누가 어떻게 부르나, 사용자는 어디서 보나

- **사용자 화면·API 진입점이 없다.** 변환(9스탬프 = 하트 1)은 운영자가 한 번 돌리는 DB 함수 `heart_conversion_apply(기준 시각)`다(`supabase/migrations/20261211040000_heart_conversion_skip_unowned.sql:23`). `anon`·`authenticated`·`service_role`의 실행 권한을 모두 회수했고(`20261210136000_heart_conversion.sql:29`), 권한이 새어 나가 있으면 마이그레이션이 `HEART_CONVERSION_GRANT_EXPOSED`로 멈춘다(`20261211040000_heart_conversion_skip_unowned.sql` 끝의 검사). 그래서 앱 서버(`service_role`)도 부를 수 없다. 저장소에서 이 함수를 부르는 앱 코드·워커·스크립트를 찾지 못했다(검색: `heart_conversion_apply`·`heart_conversion_dry_run`; 호출은 시험 `supabase/tests/passport/passport_p2.sql:466`의 미리보기뿐).
- 응답: 운영자에게 `{inserted, totalRows, totalHearts, skippedUnownedUsers, skippedUnownedStamps}`가 돌아온다. 크리에이터가 없는 스탬프(환영·초대)는 변환하지 않고 건너뛴 수만 센다. 같은 `(회원, 크리에이터)`를 다시 돌려도 `on conflict do nothing`이라 행이 늘지 않는다(H2).
- 변환 결과를 **읽는** 길(화면): `passport_hearts(회원, 크리에이터)` = 페이지 청구 원장 합 + 변환 하트(`20261210134000_heart_tier_v3.sql:80`) → `read_owned_passport_hearts` → `server/my/my-summary-repository.ts:58` → `GET /api/me/summary?hearts=1`(`app/api/me/summary/route.ts:25`, 화면 경로 `features/my/domain/my-summary.ts:85`) → 응답 `passport.hearts`(`my-summary.ts:36`) → 지갑 카드 `features/my/ui/my-wallet-card.tsx:25`.
- 찐팬 100 게이지는 `creator_heart_total`(청구 + 변환 하트의 합, 활성 회원만; `20261223120000_jjinfan_heart_total.sql:11`) → `GET /api/rankings/challenges`(`server/rankings/routes.ts:294`)의 `hearts`로 나간다. 찐팬 판정(`jjinfan_pairs`, `20270117930000_stamp_tier_calculation.sql:34`)은 "변환 하트가 0보다 큰 회원"을 옛 하트 보유자로 센다.
- 이 문서가 닫은 것은 "누가 부르나"이고, 변환 실행 자체를 새로 시험하지는 않았다(§11의 스탬프·하트 줄은 기존 시험).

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
| G7 | 끝내기·취소·환불은 모두 회원 잠금을 먼저 잡고 판 행을 잠근다 | `chemi/finish_cancel_lock_order.sh`(두 요청이 실제로 겹친 것을 서버 대기 상태로 확인한 뒤 순서를 단언) |
| G8 | 날은 판을 받은 시각(`kst_date`), 주는 점수를 낸 시각이 정한다. 일요일 23:59에 받아 월요일 00:00에 낸 판은 일요일 무료 칸을 쓰고 점수는 새 주로 간다 | `wallet_state_machine_scenarios.sh` C |
| G9 | `issued` 판에는 만료가 없다. 서버가 막는 것은 "판이 시작된 지 최소 시간이 지났는지"(재생 시간 하한)뿐이다. 나가면(`leave`) `void`, 30초 안의 취소만 `refunded` | §10-3, 가7 |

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
- 시험: `supabase/tests/chemi/finish_cancel_lock_order.sh`. 1차 판은 `sleep 0.5`·`pg_sleep(2)`로 순서를 "추정"했고 끝내기가 먼저 끝난 경우도 통과시켰다(2차 지적). 지금은 ① 먼저 잡는 쪽이 회원 잠금을 잡았다고 알린 뒤에만 다른 요청을 시작하고 ② `pg_stat_activity`가 그 요청이 advisory 잠금을 기다리는 것을 보일 때까지(최대 15초, 안 보이면 실패) 기다린 다음 ③ 잡은 쪽이 자기 호출을 하고 끝낸다. 방향은 둘(취소가 먼저 / 끝내기가 먼저) × 게임 둘(짝 맞추기·런) × 3번 = 12판이고, 방향마다 결과가 하나로 정해진다(취소가 먼저: 환불·끝내기 `CHEMI_INVALID`, 끝내기가 먼저: 점수·환불 없음). 옛 순서로 되돌린 함수에서 `deadlock detected`로 실패하고 수정본에서 통과한다(`board/tasks/CHEMI-WALLET-STATE-MACHINE-AUDIT-R2-1213/evidence/`).

## 9. 코드로는 확인했지만 재현하지 못한 것(가능성만)

| # | 내용 | 왜 확정하지 못했나 |
|---|---|---|
| 가1 | `chemi_cancel_play`가 30초 안에 `issued` 판을 무제한 취소할 수 있어, 판을 시작해 시드(짝 맞추기는 판마다 무작위)를 보고 마음에 들지 않으면 취소해 다시 뽑는 일이 가능하다. 런은 시드가 날짜별 고정이라 해당 없음 | 서버가 판 결과를 모르는 시점의 취소라 포인트·횟수는 안 틀어진다. 공정성 정책 결정이 필요 |
| 가2 | 충전(topup) 주문은 브라우저가 돌아와서 `refresh`를 불러야 정산된다. 주문 번호는 `sessionStorage`에만 있다. 결제사는 아직 없다(`pointPaymentProvider()`가 `undefined`)이고 개발 환경 전용이라, 결제사를 붙일 때 돌아오지 못한 결제의 회수 경로가 필요하다 | 지금은 결제사가 없어 재현 불가 |
| 가3 | `submit_fan_insta_repost`, `enter_owned_benefit_without_fulfillment_policy` 등은 행 잠금 뒤에 지갑 잠금을 잡는다(자동 점검 목록). 반대 순서로 도는 경로가 있는지 확인하지 못했다 | 반대 순서의 호출 경로를 찾지 못했고 기존 동시성 시험이 통과한다 |
| 가4 | 광고 교환 한 번에 최대 1000개(10만 포인트)까지 바꿀 수 있고 일일 한도는 "교환 횟수"다 | 설계 의도로 보여 결함으로 세지 않음. 제품 결정 확인 필요 |
| 가5 | `chemi_claim_pending_points`는 오늘 날짜 대기 보상만 받는다. 어제 읽고 오늘 여권을 만들면 그 3P는 못 받는다 | 결정 문서에 없는 동작이나, 의도인지 확인하지 못했다 |
| 가6 | 기존 시험 `chemi/point_ledger.sql`이 날짜 운세 값을 3으로 가정해 지금 값(10)에서 실패한다 | 코드 결함이 아니라 시험이 낡음. 이번 범위 밖이라 고치지 않음 |
| 가7 | `issued` 판은 만료되지 않는다. 일요일 23:59에 받은 판을 이틀 뒤에 내도 받아들이고(재생 시간 하한만 검사), 점수는 낸 시각의 주에 들어간다. 판을 미리 받아 두고 주를 골라 내는 일이 가능하다 | 점수는 입력 기록의 재생으로 검증되고 판 수·포인트는 틀어지지 않는다. 공정성 정책 결정이 필요 |
| 가8 | `chemi_match_finish_stages`의 "옛 점수 대체"는 주를 `now()`(트랜잭션 시작)로, 안쪽 `chemi_match_finish`는 `clock_timestamp()`로 읽는다. 회원 잠금을 몇 초 기다리다 월요일 00:00을 넘기면 두 쪽이 다른 주를 본다 | 옛 3판제 점수가 남은 주에서만 의미가 있어 재현 데이터가 없다(코드 읽기) |
| 가9 | 지난주 결과(`previous`)는 "지난주"를 `주−7`로만 읽는다. 월요일이 지나고 그 다음 주까지 한 번도 로비를 열지 않으면 그 주의 최종 순위가 확정되지 않는다 | 포인트·판 수와 무관한 표시 문제. 제품 확인 필요 |

## 10. 화면 → API → 함수 → 상태 (전이마다 누가 어디서 부르나)

표의 "화면"은 사용자가 누르는 곳, "API"는 Next.js 경로, "함수"는 DB 함수다. 한 줄이 한 전이이고, 오른쪽 끝 "다시 보내면"은 같은 요청이 한 번 더 도착했을 때(응답 유실·두 탭) 일어나는 일이다.

### 10-1. 인증: 제출 → 대기 → 심사 중 → 승인·반려(보상)

| # | 전이 | 화면 | API | 함수 | 조건 | 다시 보내면 |
|---|---|---|---|---|---|---|
| 1 | (없음) → 사진 준비 | 패스포트 미션북 `features/passport/ui/passport-mission-book.tsx` | `POST /api/certifications/[id]/uploads`(id = 미션) | `register_owned_certification_upload` | 로그인, 열린 미션 | 업로드마다 새 행(만료 있음) |
| 2 | (없음) → `pending` | 같은 화면의 보내기. 요청 키를 시도마다 하나 만들어 두고 네트워크 오류(5xx)면 같은 키로 다시 보낸다(`features/passport-proofs/ui/proof-api.ts`의 `ProofAttempt`) | `POST /api/me/proofs` (`server/dukjil/proofs.ts` `submit`) | `submit_certification_proof_multi`(사진 여럿) 또는 `submit_certification_proof` | 패스포트 발급됨, 미션 열림·종류 일치, 열린 인증 없음, 이번 달 2건 미만, 개인정보 의심이면 `PROOF_PII_DETECTED`로 저장 안 함 | 같은 키·같은 내용 → 첫 결과 `replayed:true`. 같은 키·다른 내용 → `IDEMPOTENCY_MISMATCH`. 다른 키로 같은 미션 → `PROOF_ALREADY_OPEN` |
| 3 | `pending` → `in_review` | 운영 심사창 `components/admin/proof-review-panel.tsx`(지금 단추는 승인·반려·수정 요청, `in_review`는 API만) | `POST /api/admin/proof-submissions/[id]/review` (`server/certification/proof-admin.ts`) | `review_certification_proof(decision='in_review')` | 운영자(`admin_allowlist`, viewer 제외), 화면에서 읽은 `revision`과 일치 | 같은 결정 → `replayed:true` |
| 4 | `pending`·`in_review` → `approved` | 같은 심사창 승인 단추 | 위와 같음 | `review_certification_proof(decision='approved')` → `record_dukjil_action('proof')` | 신청자가 `active`, 스탬프 칸이 있음. 스탬프·포인트(첫 500P·이후 100P·월 상한)·칭호·공개 글이 한 트랜잭션 | 같은 결정·같은 리비전 → 첫 결과, 보상 한 번(시험 A1). 다른 결정이 먼저 이겼으면 `REVISION_CONFLICT`(A2) |
| 5 | `pending`·`in_review` → `rejected` / `changes_requested` | 같은 심사창(사유 3자 이상) | 위와 같음 | 같은 함수 | 사유 필수(3~1000자). 보상 없음 | 같은 결정 → 첫 결과. 이미 끝난 인증에 다른 결정 → `INVALID_TRANSITION` |
| 6 | `changes_requested` → `pending` | 미션북의 다시 보내기 | `POST /api/me/proofs/[id]/resubmit` | `resubmit_certification_proof_keyed` → `resubmit_certification_proof_multi` | 상태가 `changes_requested`, 리비전 일치 | 같은 키 → 첫 결과(A4). 두 탭이 다른 키·다른 사진 → 하나만 성공, 다른 쪽 `REVISION_CONFLICT` |
| 7 | 결과 보기 | 같은 미션북이 다시 읽는다 | `GET /api/me/proofs?creator=` | `list_my_certification_proofs` | 본인 행만 | 읽기 전용 |

사용자가 결과를 아는 길은 7번의 다시 읽기다(상태·사유·보상은 목록에 담긴다). 승인 보상이 한 트랜잭션이라서 5번처럼 "반려인데 포인트가 나간" 중간 상태는 없다(시험 B1: 공개 글 단계를 일부러 실패시키면 상태·스탬프·포인트·칭호·글 모두 그대로).

### 10-2. 응모권 교환 → 래플 응모 → 추첨 → 결과

| # | 전이 | 화면 | API | 함수 | 조건 | 다시 보내면 |
|---|---|---|---|---|---|---|
| 1 | 광고 세션 발급·허용 | 지갑 교환 카드 `features/group-wallet/ui/stan-exchange.tsx` | `POST /api/me/wallet/ad-session`, `…/ad-session/report` | `issue_owned_group_wallet_ad_session`, `report_owned_group_wallet_ad_session` | 설정 열림, 발급 한도 | 회원당 열린 세션 하나 |
| 2 | 포인트 100×개수 → 응모권 | 같은 카드. 키·세션을 `sessionStorage`에 저장하고 응답을 잃으면 **같은 키·세션**으로 다시 보낸다 | `POST /api/me/wallet/exchange` (`server/group-wallet/routes.ts`) | `exchange_owned_group_wallet` | 잔액·일일 한도·세션 | 첫 결과 `replayed:true`, 포인트는 한 번만(B2). 확인용 읽기 `GET /api/me/wallet/requests/[key]` |
| 3 | 응모권 → 응모 | 그룹 래플 `features/fanpage/ui/wave-raffles.tsx` | `POST /api/groups/[id]/raffles/[raffleId]/entries` (`server/group-raffle/routes.ts`) | `group_raffle_dispatch('enter')` | 멤버, 조건 충족, 1인 한도, 기간 안 | 같은 `requestId` → 첫 결과. 한도 초과 → `GROUP_RAFFLE_LIMIT`. 마감 뒤 → `GROUP_RAFFLE_CLOSED`(D4) |
| 4 | 응모 → 취소(관리자) | 래플 관리 | `POST /api/groups/[id]/raffles/[raffleId]/cancel` | `group_raffle_dispatch('cancel')` | 추첨 전 | 환불은 응모 행당 한 번(D1·D2) |
| 5 | 마감 → 추첨 | (사람이 누르지 않음) 워커 `apps/worker/src/group-raffles-due.ts`가 주기적으로 부른다 | — | `process_due_group_raffles` → `group_raffle_advance` | 승인됨, 취소 안 됨, 마감 지남 | 추첨은 한 번만(후보 스냅샷 + `drawn_at`), 워커·직접 호출 8개가 동시에 와도 당첨자 수는 상품 수(D3) |
| 6 | 당첨 → 알림 | 회원 알림 | — | 트리거 `group_raffle_notify_winner`/`group_raffle_notify_result` | 당첨자에게만 | 당첨자당 한 건(D3) |
| 7 | 사용자가 결과 확인 | 래플 상세 | `GET /api/groups/[id]/raffles/[raffleId]` | `group_raffle_dispatch('detail')` | 응답의 `winner`는 **본인 행만**(`id`·`status`·`submitBy`), 당첨이 아니면 비어 있음. 결과 공개가 켜지면 `winnersMasked`(가린 이름)가 같이 옴 | D3: 당첨 둘은 `information_required`, 나머지 둘은 빈 값 |
| 7b | 당첨자 정보 제출 | 같은 화면 | `POST …/recipient` | `group_raffle_dispatch('recipient')` | 본인이 당첨자이고 기한 안 | 기한이 지나면 `expired`, 다음 순번이 채움(D5: 동시 워커 4개가 와도 자리 수만큼만, 만료된 사람은 `expired`·새 당첨자는 `information_required`로 보임) |
| 8 | 처리 완료 | 관리자 | `PATCH /api/admin/groups/[id]/raffles/[raffleId]/recipients` | `group_raffle_dispatch('fulfill')` | 제출됨 | — |

가입 이벤트(`signup_raffle_*`): 화면 `app/s/raffle/participation.tsx` → `POST /api/signup-event/entry` → `server/signup-event/refresh.ts` → `enter_signup_raffle`(참가 한 줄, 기간 밖 거절). 추첨은 사람이 한다: 운영 화면 `app/admin/signup-event/exports.tsx` → `POST /api/admin/signup-event` → `record_signup_raffle_draw`(한 번만 저장, 마감 전 `SIGNUP_RAFFLE_NOT_CLOSED`, 두 번째는 첫 결과). 내 결과는 `GET /api/signup-event/result`가 저장된 추첨이 있을 때만 `won`/`lost`, 없으면 `pending`, 응모하지 않았으면 `not-entered`로 돌려준다(`server/signup-event/result.ts`).

### 10-3. 게임: 시작 · 끝내기 · 나가기 · 취소 · 만료

모든 호출은 `POST /api/chemi/games?game=match|run` 하나이고 `action`으로 나뉜다(`app/api/chemi/games/route.ts`). 화면은 짝 맞추기 `app/chemi/games/match/screen.tsx`, 런 `app/chemi/games/run/screen.tsx`·`track.tsx`다.

| 판 상태 | action(화면에서 누르는 것) | 함수 | 조건 | 결과 / 다시 보내면 |
|---|---|---|---|---|
| (없음) | `start`(시작·추가 판) — 시작 키를 판마다 하나 만들고 재시도 때 같은 키를 쓴다 | `chemi_issue_play` 뒤 `chemi_*_info` | 무료 칸 남음, 또는 추가 판이면 무료 소진·값 일치·잔액 | `issued`. 같은 키 → `replayed:true`, 한 번만 차감(B2). 런에서 시작 정보를 못 읽으면 503 `CHEMI_RUN_START_RETRY`(같은 키로 다시) |
| (없음) | `cancel` — 짝 맞추기에서 시작 응답을 받기 전에 페이지를 닫을 때(`pagehide`) | `chemi_cancel_play` | 판이 아직 없으면 그 키를 `refunded`로 닫음 | 뒤늦게 온 시작은 `CHEMI_REQUEST_KEY_REUSED` → 화면에는 409 `CHEMI_INVALID` |
| `issued` | `cancel` — 짝 맞추기에서 사진을 받는 동안 떠남·다음 접속 때 남은 키 정리 | `chemi_cancel_play` | 발급 30초 안 | `refunded`(추가 판이면 환불 한 번). 30초가 지났으면 변화 없음 |
| `issued` | `leave` — 짝 맞추기의 나가기 단추, 다음 접속 때 남은 판 정리(런 화면은 `leave`·`cancel`을 보내지 않는다) | `chemi_match_leave` / `chemi_run_leave` | `issued`일 때만 | `void`(이어 하기 없음, 환불 없음). 이미 끝난 판은 `left:false` |
| `issued` | `finish` — 점수를 내는 때. 런은 탭이 숨겨지거나 앱을 나가면 그 자리에서 끝내고 점수를 낸다(`track.tsx`의 `leave`) | `chemi_match_finish_stages` / `chemi_run_finish` (먼저 API가 `*_info`로 시드를 읽어 입력 기록을 다시 재생) | 재생 시간이 실제 경과 시간을 넘지 않음, 재생 점수 일치 | `verified`, 점수는 낸 시각의 주에 들어감. 같은 점수·기록 → 첫 결과. `void`·`refunded` 판 → 409 `CHEMI_INVALID` |
| `issued` | (아무것도 안 함) | — | — | **만료 없음**(G9): 계속 `issued`로 남고 무료 칸 하나를 차지한 채 나중에 낼 수 있다(가7) |

`ranking`은 읽기만 한다(`chemi_*_ranking`). **`lobby`는 읽기만 하지 않는다.** 로비를 열면 두 가지를 쓴다. ① 소리 설정을 보낸 경우 `chemi_user_state.sound_on`을 저장한다. ② 지난주(이번 주 월요일 −7일, 최고 점수가 0보다 큰 줄)의 `chemi_game_weeks` 행에 아직 결과 확인 시각이 없으면, 그 행을 `status='final'`·`final_rank`(그 주 등수)로 확정하고 결과 확인 시각(`run_result_seen_at`/`match_result_seen_at`)을 찍은 뒤 응답 `previous`에 `{place, score}`를 한 번 싣는다(런 `20270115020400_chemi_extra_play_price.sql:89`의 로비, 짝 맞추기는 같은 파일 `:62`의 로비). 같은 회원이 이어서 로비를 다시 열면 확인 시각이 이미 있어 `previous`는 `null`이다 — 화면에서 지난주 결과는 첫 로비에서 한 번만 보인다. 그 주에 점수가 없던 회원은 확정할 줄이 없어 `null`이다. 회원 잠금을 먼저 잡으므로(`chemi_lock_user`) 두 탭이 동시에 열어도 한 쪽만 `previous`를 받는다고 코드에서 읽을 수 있으나, 이 동시 열기는 시험하지 않았다. 시험 C: 월요일 00:00:01 첫 로비 → `{"place": 1, "score": 100}`, 00:00:02 두 번째 → `null`(`wallet_state_machine_scenarios.sh:262`~263). 화면 호출은 런 `app/chemi/games/run/screen.tsx:112`, 짝 맞추기 `match/screen.tsx:486`·`:587`·`:635`이고 API는 `app/api/chemi/games/route.ts:57`(`chemi_${mode}_lobby`)이다. 한 번도 열지 않고 다음 주를 넘긴 지난주는 확정되지 않는다(§9 가9).

## 11. 시나리오 시험표

`wallet_state_machine_scenarios.sh`(일회용 DB, 모든 경쟁은 같은 순간에 시작하는 장벽 사용). 기존 시험을 근거로 쓴 줄은 이름을 적었고 실행 결과는 보고서의 "기존 시험 실행"에 있다.

| 시나리오 | 시험 | 단언 |
|---|---|---|
| 두 탭 같은 승인 ×6 | scenarios A1 | 첫 처리 1, 재생 5, 포인트 500·스탬프 1·칭호 1·글 1·감사 로그 1 |
| 승인 ↔ 반려(운영자 둘) ×12판 | A2 | 이기는 쪽 하나, 지는 쪽 `REVISION_CONFLICT`, 끝 상태가 "승인(500P·스탬프)" 또는 "반려(0)"뿐 |
| 심사 중 ↔ 승인 | A3 | 하나만 이김, 심사 중은 보상 0 |
| 수정 요청 후 두 탭 재제출 | A4 | 하나만 성공·사진 하나만 사용, 같은 키 4번 → 1 + 재생 3 |
| 같은 제출 키 ×6 / 다른 키 ×6 | A5 | 한 행 / 열린 인증 1 + `PROOF_ALREADY_OPEN` 5 |
| 승인 중간 단계 실패 | B1 | 상태·포인트·스탬프·슬롯·칭호·글·감사 로그 전부 그대로, 원인을 없앤 뒤 같은 요청이 한 번 지급 |
| 연결이 커밋 전에 끊김(승인·교환·추가 판 시작) | B2 | `pg_terminate_backend` 뒤 아무것도 남지 않음, 같은 키로 다시 보내면 한 번 반영, 응답 유실 뒤 재전송은 `replayed:true` |
| 그룹 래플 응모 ↔ 취소, 취소 ×6, 추첨 ×8, 마감 뒤 응모, 당첨 기한 만료 | D1~D5 | 응모권 정확히 복원·한 번 환불, 후보·당첨자 한 번, 마감 뒤 응모 무료, 자리 수만큼만 교체 |
| 일요일 23:59:59 ↔ 월요일 00:00:00, 무료 3판, 지난주 결과 | C | 점수 주·랭킹 주·무료 칸 날·`previous` 한 번 |
| 자정 요금표(2026-12-31→2027-01-01) | 기존 `chemi/extra_play_price.sql` | 20P·하루 3판 → 10→30→50→100·상한 없음 |
| 가입 래플 저장된 추첨 + 사용자 결과 | `signup_raffle_draw.sql`(그대로) + `apps/web/server/signup-event/result.live-db.test.ts`, 둘을 `signup_raffle_draw_evidence.sh`가 일회용 DB에서 실행 | 첫 추첨 저장·마감 전 거절·두 번째 호출은 첫 당첨자·직접 읽기/쓰기 거부(SQL). 앱 코드 `recordSignupRaffleDraw`·`readSignupRaffleDraw`·`signupRaffleResultFor`가 진짜 SQL 응답으로 추첨 전 `pending` → 저장 → 당첨 1등 `won` US$100·2·3등 US$50·낙첨 `lost`·미응모 `not-entered`, 응답에 다른 회원 id·씨앗 없음. 이 시험은 일회용 DB에서 `service_role`에 `extensions` 스키마 사용 권한을 줘야 돈다(아래 "로컬 설정") |
| 스탬프·하트 | 기존 `community_stamps_behavior.sql`, `group_people_hearts.sql`, `passport/passport_stacking_concurrency.sh` | 스탬프 출처 한 장, 하트는 변환 1회 |

C 시험의 "바뀐 시계" 방식: 서버 시계는 시험이 움직일 수 없고 게임 함수가 `now()`·`clock_timestamp()`를 직접 읽는다. 그래서 실제 함수 정의를 카탈로그에서 읽어 두 호출만 설정값 `wk.now`로 바꾼 사본을 `wk` 스키마에 만들고(`wallet_state_machine_scenarios_clock.sql`, 형제 함수 호출도 사본으로 연결), 그 사본을 시각을 바꿔 가며 부른다. 본문은 다른 곳을 건드리지 않으므로 날짜·주 계산과 전이는 실제와 같다.

### 로컬 설정: `permission denied for schema extensions`

`scripts/verify-clean-migration-chain.sh`가 만드는 일회용 DB는 `extensions` 스키마와 `pgcrypto`만 만들고 `service_role`에 그 스키마의 사용 권한을 주지 않는다(Supabase 플랫폼은 준다). 그래서 `signup_raffle_draw.sql`이 `service_role`로 바꾼 뒤 시험 파일 44줄에서 `extensions.digest(...)`를 직접 부를 때만 막힌다. 마이그레이션의 `record_signup_raffle_draw`는 보안 정의자 함수라 소유자 권한으로 같은 함수를 불러 정상이다(`signup_raffle_draw_evidence.sh` 3단계가 보임). 일회용 DB에서만 `grant usage on schema extensions to service_role`을 주고 시험 파일을 고치지 않은 채 다시 돌리면 통과한다. 실행: `BYUS_CLEAN_DB_SHELL_ASSERTION_FILE=supabase/tests/signup_raffle_draw_evidence.sh scripts/verify-clean-migration-chain.sh`. 마이그레이션·앱 코드·DEV·운영 DB는 바뀌지 않는다.
