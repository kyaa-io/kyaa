# kyaa 외부 링크 측정

일반 외부 링크의 UTM과 클릭 집계를 공통 기능으로 사용한다. 특정 브랜드만을 위한 기능이 아니다.

## 링크 작성

`app/layout.tsx`의 `OutboundLinkTracker`가 HTTP(S) 외부 앵커를 초기 렌더와 동적 삽입 때 처리한다. 정상적인 `<a href>` 또는 `FanAction external`을 사용하면 기본 적용된다. 새 창, 링크 복사에도 장식된 주소가 남는다. 서버 리다이렉트에는 `decorateOutboundUrl`을 사용한다. 기존 Banksy 리다이렉트와 LIVE 시청 이동도 이 함수를 사용하며 기존 전용 클릭 집계는 유지한다.

- 누락된 값만 추가: `utm_source=kyaa`, `utm_medium=referral`, `utm_campaign=<공개 맥락 또는 kyaa>`, `utm_content=<위치>.<종류>`.
- 기존 UTM과 쿼리·해시의 원문 바이트는 보존한다.
- 게시된 프로필의 DTO에서만 `data-outbound-campaign={slug}`를 표시한다. 현재 주소와 일치하는 marker를 사용하고, 그 외에는 고정 공개 목록 또는 `kyaa`로 제한한다.
- `data-outbound-placement`: `fanpage_hero`, `header`, `footer`, `content`.
- `data-outbound-kind`: `ticket`, `website`, `social`, `external`. 앵커 또는 부모 요소에 지정한다. 자유 입력 문구로 종류를 추정하지 않는다.

인증·결제 단계·서명·다운로드 URL은 변경하지 않는다. `download`, 알려진 민감 호스트·경로·쿼리 키는 자동 제외한다. 임의의 서명 URL을 모두 판별할 수는 없으므로 개인별 수령 주소나 새로운 인증/결제 링크에는 `data-outbound-tracking="off"`를 명시한다. 이 속성은 UTM과 클릭 수집 모두 끈다. 관리자·로그인·계정 연결 등 민감 화면도 제외한다. OAuth SDK·iframe·`window.location`을 전역으로 가로채지 않는다.

## 수집과 조회

일반 click(키보드 Enter 포함)과 가운데 버튼 auxclick을 `outbound_link_click`으로 전송한다. 익명 탭 세션을 기존 `/api/events` 경로로 보내고, 서버에서 해시한 뒤 이벤트 원장에 저장한다. source는 `web.outbound`, 모든 회원·콘텐츠 UUID 필드는 비운다. 일반 링크의 속성은 `destinationHost`, `campaign`, `placement`, `linkKind` 네 개만 허용한다. 원본 URL·query·hash·링크 문구는 저장하지 않는다.

`/admin/traffic`의 외부 링크 집계에서 UTC 오늘을 포함한 최근 7·30·90일의 클릭 수와 세션 수를 확인한다. `GET /api/admin/analytics/outbound`는 기존 관리자 인증과 DB 관리자 검증 후 집계만 반환한다. 목적지·맥락·위치·종류별 상위 100개 조합을 표시하며, 전체 합계는 100개 제한과 무관하다. 브라우저 세션은 사람 수가 아니며 행별 세션 수를 더하면 중복될 수 있다. Banksy/LIVE의 기존 내부 리다이렉트 클릭은 각각 기존 전용 집계에 남는다.

전송은 keepalive를 사용하지만 네트워크·차단 확장·저장소 제한에 따라 누락될 수 있다. 전송 실패가 이동을 막지 않는다. 컨텍스트 메뉴 새 탭과 복사는 UTM만 보장하며 클릭으로 집계하지 않는다. 외부 구매 완료나 외부 사이트 내부의 UTM 보존은 제휴 측 연동 없이는 확인하지 못한다.

## 운영 순서와 검증

`20261011102000_profile_ticket_links.sql`, `20261011103000_outbound_link_analytics.sql`을 앱보다 먼저 적용한다. 앞선 브랜드 마이그레이션 두 개가 선행되어야 한다. 예매 URL은 CMS의 `ticketUrl`로 등록한다. 비어 있으면 버튼을 표시하지 않는다. 런앤뮤직 공식 개인참가 버튼의 목적지는 `https://wgrw.raceplan.co.kr/entryperson`이며 2026-10-11 실제 브라우저에서 UTM 포함 로드를 확인했다.

검증 대상은 원문 주소 보존, 민감 링크·개인 데이터 제외, 동적/SPA 링크 갱신, 키보드·가운데 클릭 중복 방지, 익명 이벤트 스키마·권한·재시도, 집계·관리자 권한과 실제 화면이다. 변경 시 관련 웹 테스트와 `supabase/tests/outbound_link_analytics.sql`을 사용한다.

## 유입 후 회원 전환

`/admin/traffic`의 유입 후 회원 전환은 같은 7·30·90일 선택을 사용한다. UTC 오늘을 포함한 선택 기간 안에서 회원별 첫 식별 유입을 채널과 첫 화면 유형으로 묶고, 그 시점 이후부터 조회 시점까지 기록된 `account_created`, `profile_completed`, `reservation_completed`, `benefit_entered`의 `server.commit_projection`만 각각 집계한다. 이전 기간에 방문한 회원도 포함하므로 신규 회원 수가 아니며, Passport·출석·예약을 순서대로 거쳐야 하는 퍼널도 아니다. 동일 회원의 중복 이벤트·재전송은 각 지표에서 한 번만 센다. 공개 선물 목록·상세 화면은 기존 `benefit` 유형으로 수집한다.

`GET /api/admin/analytics/acquisition`은 기존 관리자 인증 후 두 관리자 식별자를 DB에서 다시 확인한다. `read_admin_acquisition_analytics`는 service_role만 실행할 수 있으며 원장 직접 읽기 권한을 추가하지 않는다. 응답은 `private, no-store`이며 허용된 채널·화면 유형과 집계값만 반환한다. 1~4명인 값은 기존 `SMALL_COHORT_LT_5` 규칙으로 숨기고, 숨긴 행을 역산할 수 있는 해당 전체 합계도 숨긴다. 0명은 실제 0으로 표시한다.

익명 세션을 회원과 연결하거나 검색어를 회원 전환에 귀속하지 않는다. 페이지·유입 사이트별 방문은 기존 방문 통계를, 검색어별 노출·클릭은 Search Console을 사용한다. 수집 차단·누락이나 서버 측 측정 실패가 있을 수 있어 이 집계는 업무 원장을 대체하지 않는다. `20261018082738_acquisition_conversion_analytics.sql`을 앱보다 먼저 적용하며, 관련 웹 테스트와 `supabase/tests/acquisition_conversion_analytics.sql`로 권한·기간·중복·완료 조건·비공개 규칙을 검증한다.

## AI 답변 유입 (채널 `ai`)

ChatGPT·Perplexity·Claude·Gemini·Copilot 등의 답변에서 온 방문은 `referral`이 아니라 채널 `ai`로 센다(`acquisition-attribution.ts`의 `AI_ANSWER_HOSTS`, 정확히 일치하는 호스트만). 판정 순서: 명시한 `utm_medium` → 광고 클릭 ID → 어시스턴트가 스스로 붙이는 `utm_source`(ChatGPT는 `chatgpt.com`) → 이전 주소 호스트. 참조 주소가 사라진 방문도 `utm_source`로 잡힌다. 새 열·호스트 저장은 없고 `20270117700000_ai_referral_channel.sql`이 이벤트 입력과 유입 보고의 채널 허용 목록에 `ai`를 더할 뿐이다(`20270116030001`과 같은 방식). `/admin/traffic`의 방문 통계 "유입"과 유입 후 전환 표에 "AI 답변" 행으로 나온다. 1~4명 숨김 규칙은 그대로다. 이 변경 이전의 방문은 `referral`로 남아 있고 다시 나누지 않는다. 가입 때 쿠키의 첫 접점(`signupHandoff`)도 같은 판정을 쓴다. AI 서비스가 리퍼러 없이 열거나 앱 안 브라우저를 쓰면 `direct`로 보일 수 있어 실제보다 적게 잡힌다.

## 광고 도착의 캠페인·소재 값

`acquisition.session_landing`·`acquisition.identified_handoff`와 가입 첫 접점 쿠키(`kyaa_ft`·`kyaa_lt`)는 `utm_campaign`·`utm_content`를 **이름 규칙**(`domain/utm-tag.ts`: 소문자로 바꾼 뒤 `^[a-z0-9][a-z0-9._-]{0,63}$`, 숫자 9자리 이상 연속·UUID 모양 제외)으로 받는다. 새 광고 이름(`raffle-x-ads`, `v2-soldout`)을 목록에 추가하지 않아도 남는다. URL·이메일·공백·한글·회원 식별자처럼 보이는 값은 버린다. `utm_source`·`utm_medium`은 채널 분류용이라 기존 고정 목록을 유지한다. 익명 도착 기록도 같은 값(`utmSource`·`utmMedium`·`utmCampaign`·`utmContent`·`referrerHost`·`landingPath`)을 속성에 평평하게 싣는다. 회원과 연결하는 값은 아니다. 이 변경 전에 이미 빈 값으로 저장된 기록은 복원하지 못한다.

## 화면 조회·퍼널 이벤트 (20261219010000)

`/admin/traffic`의 방문 통계는 Vercel Web Analytics 대신 원장의 `page_view`를 읽는다(운영이 AWS라 Vercel 분석은 렌더되지 않았다). Vercel 분석 패키지와 `VERCEL_ANALYTICS_*` 조회 경로는 제거했다.

- `page_view`(브라우저, `PageViewTracker`): 경로가 바뀔 때 1건. 로그인 상태면 회원 소유, 아니면 익명 탭 세션 소유로 기록한다(내부 집계용, 외부 전송 없음, 관리자 화면은 집계만). 속성은 `pageKind`(열거형 화면 종류), `entry`(탭 세션 첫 화면), `channel`(첫 화면만, 이후 `internal`), `device`, `browser`, `os` 여섯 개뿐이다. 경로·슬러그·쿼리·해시·참조 주소는 보내지 않는다. 관리자·운영자·크리에이터 도구·인증 경로는 세지 않는다. **방문(세션)은 `entry=true` 1건**이고, 첫 화면 표시는 sessionStorage에 남아 로그인 뒤에도 유지되므로 보던 탭에서 로그인해도 방문은 1번이다. 익명 세션과 회원은 연결하지 않는다.
- `share_completed`(브라우저, `recordShareCompleted`): 공유 시트 완료나 링크 복사 성공 뒤 1건. `method`(native/copy)와 `contentType`(post/notice/passport/jjinfan/share_proof)만. 로그인 상태면 회원 소유로 기록해 첫 활동에 들어간다.
- 서버 기록(`server.commit_projection`, 업무 행의 id로 멱등): `fan_verification_started`(퀴즈 시작), `fan_verification_submitted`(`outcome`·`reason`=none/score_below_pass·`score`), `daily_checkin_completed`(`streak`), `post_created`(`category`, `board`=fan/group: 팬게시판과 모임 글), `comment_created`(`reply`), `cheer_completed`(응원 글, 답글 제외, 회원·크리에이터·KST 일 단위 1건). DB가 업무 행의 존재·소유자·값을 다시 확인하므로 위조 기록은 거부된다. 기록 실패나 1초 넘는 잠금 대기는 이벤트만 건너뛰고 업무 쓰기를 막지 않는다.
- 상한: `/api/events`는 분당 두 묶음을 차례로 센다. 먼저 엣지가 넣은 클라이언트 IP(`x-byus-client-ip`) 단독 3,000건(세션 값을 요청마다 바꾸는 경우도 여기서 막히고, 그때는 다음 묶음의 행을 만들지 않는다), 이어서 IP + 익명 세션(로그인이면 IP + 회원) 300건. DB에는 묶음의 HMAC만 간다(키는 서버 전용 `requestHashSecret`에서 `product-event-ip-v1`로 파생, IP 원문은 저장하지 않음). `page_view`는 소유자(탭 세션 또는 회원)당 KST 하루 500건이며 하루는 서버 시각(`created_at`)으로 판정한다. 넘으면 204로 조용히 버린다.
- 시각: `page_view`·`share_completed`의 집계·상한·첫 활동 판정은 서버 시각 `created_at`을 쓴다. 클라이언트의 `occurred_at`은 저장만 한다(±24시간 범위 검사는 유지).
- GA4 이름 대응은 `domain/funnel-event.ts`의 `GA4_EVENT_NAME`(funnel-audit `ga4-plan.md` 6절)을 따른다.

`read_admin_web_traffic`·`read_admin_funnel_analytics`는 service_role만 실행하며 관리자를 DB에서 다시 확인한다. 퍼널 4단계는 같은 UTC 기간의 단계별 수이고 한 코호트를 따라간 전환이 아니다: 방문 세션(`page_view` 세션), 가입(`app_users` 생성), 첫 팬 인증(회원의 첫 패스포트 발급), 첫 활동(출석·팬게시판 글·모임 글·댓글·응원·로그인 공유 중 회원의 첫 기록). 보조 지표 `visitedMembers`는 기간 안에 로그인 상태로 방문한 회원 중 같은 기간에 가입·첫 인증·첫 활동한 수다. 방문 세션 수집이 기간 중간에 시작됐으면 가입/방문 비율은 표시하지 않는다. 검증: `supabase/tests/funnel_events.sql`, 비슈퍼 적용 `supabase/tests/funnel_nonsuper_apply.sh`(dev의 byus_admin 형태, 소유 함수의 FORCE RLS 읽기), `features/analytics/domain/funnel-*.test.ts`, `server/admin/web-analytics-route.test.ts`.

## GA4 (동의 뒤에만)

- 측정 ID: 실행 시 환경값 `GA4_MEASUREMENT_ID`(AWS 공개 허용 목록, `runtimeEnvironment`가 `NEXT_PUBLIC_GA4_MEASUREMENT_ID`로 매핑). 형식이 `G-…`가 아니면 없는 것으로 본다. 없으면 동의 바·gtag·CSP 허용 모두 0. 배포 스크립트는 dev에 운영 스트림(G-HPXFR0PQP0), 운영에 dev 스트림(G-WKSF9KP5QW)을 넣으면 거부한다.
- 동의: 공통 머리줄 아래(머리줄이 없으면 맨 위) 동의 바(`GoogleAnalytics`, 390px·1440px 한 줄)에서 `허용`·`거부`. 바는 서버 HTML에 들어 있고 CSS가 첫 화면부터 자리를 잡는다. 이미 고른 방문자는 루트 레이아웃의 `ANALYTICS_CONSENT_PREPAINT_SCRIPT`가 그리기 전에 숨긴다(판정은 `readAnalyticsConsent`와 같게 유지). 선택은 이 브라우저에 1년(`kyaa.analytics-consent.v1`), 로컬 저장소 쓰기가 실패하면 동일 출처 쿠키에 1년 동안 저장하며, 계정과 묶지 않는다. 두 저장 키의 버전은 분석 처리의 목적·범위가 달라져 재동의가 필요한 경우에만 함께 올린다. 거부·미선택이면 Google로 가는 요청 0. 푸터 "방문 통계 설정"으로 다시 열어 바꾼다. 관리자·운영자 화면에는 바를 띄우지 않는다.
- gtag: 허용한 뒤에만 `gtag.js`를 넣는다. consent 기본 denied → analytics_storage만 granted. 광고 저장·신호·개인화는 끈다. page_view는 화면마다 1번이다. Google 태그는 시작할 때 첫 page_view를 스스로 보내고 config의 `send_page_view: false`를 무시한다(꾸밈 없는 gtag 코드로 두 스트림에서 확인). 이 첫 건은 전역 `set` 값(주소·제목·참조)을 읽으므로 `js` 전에 정규화한 값을 `set`하고 앱은 첫 화면을 따로 보내지 않는다. 이후 화면 이동만 앱이 보낸다. 측정하지 않는 화면(관리자 등)에서는 gtag를 시작하지 않는다. 거부하면 동의 모드만으로는 페이지를 떠날 때 쿠키 없는 ping(user_engagement·scroll)이 나갈 수 있어 `window['ga-disable-<측정 ID>']`도 켜 두고, 다시 허용하면 끈다. 허용 상태에서 태그가 보내는 요청은 `www.google-analytics.com/g/collect`이며(측정 시 `www.google.com/g/collect`는 나가지 않았다), user_engagement·scroll 같은 향상된 측정 건은 이 태그 설정에서 끌 수 없고 GA 스트림의 향상된 측정 설정으로만 조정한다. 루프백 실측은 `e2e/ga4-local/run.mjs`(실제 앱·실제 gtag.js, Google로 가는 요청은 가로채 204로 답해 GA에 아무것도 보내지 않음). 로그인 이벤트는 방금 고른 로그인 수단이 있을 때만 보내며, 저장된 세션을 다시 잇는 경우(수단 `unknown`)는 보내지 않는다. 주소는 origin + 정규화 경로(UUID·숫자·긴 토큰·짧은 링크 토큰 → `:id`/`:token`, 쿼리·해시 없음), 제목은 화면 종류, 참조는 외부 사이트 origin만(로그인 제공자는 비움), 첫 page_view에만.
- 이벤트와 파라미터는 `domain/ga4.ts`의 `GA4_EVENT_PARAMETERS` 허용 목록만 보낸다(회원·크리에이터·글 식별자, 자유 문구 없음). 자체 원장 이름과의 대응은 `GA4_EVENT_NAME`.
- CSP: `awsStorageContentSecurityPolicy({ ga4 })`가 ID가 있는 환경에서만 `script-src https://www.googletagmanager.com`, `connect-src https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com`을 연다(이미지는 기존 `img-src https:`). 이 CSP는 `AWS_STORAGE_ENABLED=true`인 AWS 응답에 적용된다.
- GA 관리 화면에서 향상된 측정의 "브라우저 기록 이벤트 기반 페이지 변경·아웃바운드 클릭·사이트 검색·양식 상호작용"을 꺼야 중복·수집 과다가 없다(코드로 끌 수 없음).

## X KoL 미션 (`/s/x`, 2026-11-13)

게시 링크는 `https://kyaa.io/s/x?utm_source=x&utm_medium=kol&utm_campaign=kol-1113&utm_content=kol01` 형식이며 `kol00`~`kol99`의 공개 코드만 허용한다. 명시 언어를 원하면 `locale=en` 또는 `locale=ko`를 추가한다. 언어 전환·Google returnTo·외부 브라우저 이동에 UTM을 보존한다. URL을 가진 인증 회원의 방문을 기존 `/api/events`에 `creator_page_view`, `source=x_mission.identified`로 기록한다. 속성은 고정 source/medium/campaign, KoL 코드, nullable Google 시작 시각뿐이며 원본 URL·회원 ID·링크 문구는 속성에 넣지 않는다. 익명 방문을 회원과 연결하지 않는다.

회원별 이 캠페인의 **첫 인증 접점**을 해당 KoL에 귀속한다. 이후 다른 KoL 링크로 돌아와도 최초 귀속이 유지되며 조회 SQL이 회원을 distinct로 센다. 조회는 `supabase/reports/x-mission-kol-report.sql`을 기존 관리자 DB 접근 권한으로 실행한다. 신규 가입은 Google 시작 시각부터 인증 귀환 기록까지의 같은 회원 `account_created` 서버 원장(`server.commit_projection`)이 있을 때만 센다. 시작 시각은 브라우저에서 전달한 보조 신호이며 변경 가능하다. 단순 당일 가입이나 같은 날짜만으로 신규 유입으로 세지 않는다. 시작 신호가 없거나 가입 원장이 누락되면 신규 가입 귀속은 미확정이며 0 집계에 포함되지 않는다. 실제 가입·좋아요 완료 사실은 서버 원장을 사용하고, 회원소유 유입 이벤트를 그 사실의 인과관계 증명으로 취급하지 않는다. 첫 인증 유입보다 앞선 과거 좋아요는 캠페인 좋아요 전환 수에 포함하지 않는다.

기존 `/admin/traffic`의 채널 집계는 그대로다. 이 KoL 상세 보고는 SQL로 제공한다. 측정은 기존 내부 원장·인증·권한·append-only 보존 정책을 그대로 사용하며 새 외부 전송·익명 연결·동의 우회를 추가하지 않는다. 브라우저 저장소 제한, 차단 도구, 네트워크 실패와 기존 이벤트 API의 rate/오류 시 204 drop 정책 때문에 누락될 수 있다. 좋아요 성공을 측정 실패로 되돌리거나 차단하지 않으며 보고 수는 측정된 회원 수다. 별도 삭제·보존기간 작업은 추가하지 않는다.

첫 인증 유입 전송이 실패하고 좋아요 완료 뒤 재전송만 남으면 좋아요가 첫 인증 시각보다 앞서 집계에서 빠질 수 있다. 과거 좋아요를 이번 전환으로 포함시키지 않도록 이 시간 조건은 유지한다.

## 팬 페이지 이벤트 유입 태그 (2026-11-17)

텔레그램·X·KoL 등으로 퍼뜨린 팬 페이지 링크의 참여를 이벤트 집계에서 출처별로 나눠 보기 위한 태그다. 링크 형식은 다음과 같다.

`https://kyaa.io/elina?locale=en&utm_source=telegram&utm_medium=community&utm_campaign=elina-onboarding-1117&utm_content=cgaa`

- `utm_source`는 `telegram`·`x`·`kol`만, `utm_campaign`은 `eventParticipantPresets`의 key 중 **그 팬 페이지의 이벤트 key**만(예: `/elina`는 `elina-onboarding-1117`·`elina-passport-1120`), `utm_content`는 `[a-z0-9-]{1,24}` 공개 코드만 받는다. 하나라도 어긋나면 태그 전체를 버린다. `utm_medium`은 기록하지 않고 로그인 뒤 돌아올 주소에만 그대로 이어 붙인다.
- 로그인한 회원이 이 링크로 팬 페이지를 열면 기존 `/api/events`에 `creator_page_view`, `source=fan_event_source.identified`로 남긴다. 속성은 `source`·`campaign`·`content` 세 개뿐이며 원본 URL·회원 ID·자유 문구는 넣지 않는다. 익명 방문은 회원과 연결하지 않고 새 외부 전송·동의 우회도 없다.
- 로그인 전에 들어온 경우: 헤더 로그인 링크의 returnTo에 검증된 UTM을 이어 붙이고, 같은 탭의 첫 태그를 세션 저장소에도 둔다. 다른 로그인 진입점(좋아요·인증 버튼)으로 돌아와 주소의 UTM이 사라져도 같은 탭에서는 로그인 직후 한 번 기록한다. 다른 기기·다른 브라우저로 이어진 로그인은 귀속하지 못한다.
- 관리자 `이벤트 참여자` 화면(`list_admin_event_participants`의 `p_campaign`)은 참여자별 **첫 유입 출처**(source·code)와 출처별 합계, 태그 없는 참여자 수를 보여 주고 CSV에도 `유입` 열을 넣는다. 캠페인별로 회원의 첫 인증 접점만 인정하며 나중에 다른 링크로 들어와도 바뀌지 않는다. 참여 시각보다 5분 넘게 늦게 기록된 첫 접점은 그 참여에 귀속하지 않는다(서버가 받는 시계 오차 한도와 같다).
- 측정된 회원만 센다. 브라우저 저장소 제한, 차단 도구, 이벤트 API의 rate/오류 시 204 drop 때문에 누락될 수 있으며, 태그 없음은 유입이 없다는 뜻이 아니라 측정되지 않았다는 뜻이다. 좋아요 성공은 측정 실패와 무관하게 진행된다.

## 앱 안 광고의 노출·클릭 (2026-11-29, AD-INAPP-TRACKING-1129)

- **무엇을 세나**: `data-ad-banner={광고 ID}`가 붙은 칸은 모두 센다. 허용 ID 목록은 없다. 관리자 배너는 분류가 `광고`면 모든 자리(홈 맨 위 캐러셀 `home_hero`, 홈 랭킹 아래 `home_below_board`, 홈 중간, 이벤트 사이, 팬페이지, 덕질 탭 `dukjil_*`, 게시판 PC 오른쪽 `board_side`, 모임 옆 칸 `groups_sidebar`, 모임 띠 `groups_banner`)에서 자동으로 붙는다. 코드에 고정한 광고 카드(`PAST_EVENT_AD_IDS`)를 새로 넣으면 `read_admin_ad_report`의 목록에도 넣는다(`domain/banner-ad.test.ts`가 대조).
- **광고 속성**: `adId`, `advertiser`, `adSlot`(광고가 보인 자리). 광고주 이름은 보고 이력이 있는 배너는 `domain/banner-ad.ts`의 고정 이름, 그 밖에는 `data-ad-advertiser`, 우리 화면으로 가면 `kyaa`, 그 밖에는 이동 주소의 도메인 이름(`www.localvibehub.com` → `localvibehub`)이다. UTM에는 넣지 않고 광고주 링크 원문은 바꾸지 않는다.
- **노출**(`ad_impression`): 보이는 탭에서 면적의 절반 이상이 연속 1초 보였을 때 탭 세션·광고마다 1번(DB 고유 인덱스). 숨은 캐러셀 장(`aria-hidden`·`inert`)은 세지 않는다.
- **클릭**(`outbound_link_click`): 바깥 광고는 외부 링크 공통 규칙 그대로(민감·다운로드·`data-outbound-tracking="off"` 제외). 우리 화면으로 가는 광고는 `destinationHost=kyaa.io`, `linkKind=website`로 센다(라우터가 브라우저 이동을 취소하기 전 capture 단계).
- **고유 방문**: 두 이벤트 모두 `anonymous_session_hash`(탭 세션 해시) 열을 가진다. 속성에 세션 값은 없다. `count(distinct anonymous_session_hash)`가 방문 수이며 사람 수가 아니다.
- **DB 규칙**: `fan_ad_properties`는 값의 모양만 검사한다. 어떤 ID가 실제 광고인지는 보고 함수가 정한다(관리자 배너 + 고정 카드). 저장 규칙이 행을 거부하면 서버 로그에 `product_event_refused_by_ledger_rule`과 제약 이름이 남는다.
- **보기**: `/admin/traffic`의 광고별 성과(월 합계·일별, CSV, 한국 시간), 광고주 주간 보고는 `supabase/reports/ad-weekly-report.sql`. 게시 중인 광고 배너는 기록이 0이어도 월 표에 남으므로 0이 이어지면 수집부터 확인한다.
- **적용 순서**: `20270117910000_ad_measurement_all_slots.sql`을 웹보다 먼저 적용한다. 되돌릴 때는 웹 먼저.
- **지난 기록**: 2026-11-27 저녁부터 이 변경이 배포되기 전까지 로컬바이브 노출과 광고 클릭은 DB가 거부해 남아 있지 않으며 복원할 수 없다.

## 첫 접점: 회원마다 한 줄 (2026-11-29, ATTRIBUTION-GAP-1128)

원칙: 가입한 사람은 예외 없이 첫 접점 한 줄을 갖는다. 태그·참조 주소가 없어도 버리지 않고 앱 안 브라우저 종류, 첫 화면, 초대 코드로 채우며, 단서가 없으면 이유를 남긴다. 원본 URL·쿼리 전체·IP·UA 원문은 저장하지 않는다. 광고 클릭 id 값은 아래 '광고 링크 규칙과 클릭 번호'의 gclid·twclid·fbclid 세 가지만 서버에 90일 둔다.

- **입구**: `/api` `/go` `/i` `/t` `/o` `/admin` `/operator` `/creator` `/connect` `/open-app` `/callback`(`NOT_AN_ENTRY`)을 뺀 모든 화면이 입구다. 서버 쿠키(`proxy.ts`)와 브라우저 유입 추적(`entryLanding`)이 같은 목록을 쓴다. 이름 없는 화면의 `landing`은 `other`다. 방문 통계용 `acquisitionLanding`·`pageKindForPath`는 바뀌지 않았다(가입 퍼널 이벤트의 `other`는 `unknown`으로 보낸다).
- **쿠키**: `kyaa_ft`(첫 방문, 한 번만 씀) · `kyaa_lt`(마지막 바깥 방문), 90일, HttpOnly. 로그인 제공자에서 돌아온 요청(`privy_oauth_*`·`code`+`state`, 참조 주소 Google·Apple·Kakao·Privy·Cognito)은 바깥 방문이 아니다.
- **앱 안 브라우저 → 바깥 브라우저**: 앱 안 브라우저에만 읽을 수 있는 쿠키 `kyaa_carry`(첫 접점과 같은 필드 + 만든 시각, 1시간)를 둔다. 화면은 그 값을 주소 `?kyaa_t=`에 실어 둔다(앱의 '브라우저에서 열기' 메뉴·주소 복사용). '브라우저에서 열기'·로그인 링크·래플 링크 복사·`/s/x` 이동도 같은 값을 싣는다. 받은 브라우저의 프록시는 1시간 안의 값만 읽어 첫 방문이 없으면 `kyaa_ft`로, 있으면 `kyaa_lt`로 둔다. 원래 앱은 `via`다. 도착한 화면은 주소에서 값을 지우고, 공유 링크(`shareTagged`)에도 싣지 않는다. 서명하지 않는다(utm 태그처럼 누구나 쓸 수 있는 값이다). 새 '밖으로 넘기는 주소'를 만들면 `withCarriedTouch`를 거친다.
- **가입 때(서버)**: `/api/auth/session`의 `signupTouches`가 쿠키를 읽고, 없으면 로그인 요청의 우리 화면 주소와 UA의 앱 종류로 만들어 `why`(`no_cookie`·`cookie_unreadable`)를 붙인다. `record_app_user_acquisition_touch`가 가입 1시간 안 계정에 한 번 표를 채우고, `acquisition.identified_handoff` 이벤트 1건(`attribution=signup_server`, 키 `acquisition:signup:<회원>`)을 남긴다. 속성: `channel` `landing` `utmSource` `utmMedium` `utmCampaign` `utmContent` `referrerHost` `landingPath` `kol` `inApp` `unknownReason`. 태그·초대·바깥 사이트가 있는 첫 방문을 먼저 쓰고, 첫 방문이 직접 방문이면 마지막 바깥 방문, 그것도 없으면 앱 종류를 쓴다. 따라서 **가입 귀속은 '가입한 탭의 첫 화면'이 아니라 90일 안의 첫 접점**이다. 기록 실패는 로그인을 막지 않는다.
- **DB 보장**: 어떤 가입 방법이든 `app_users`에 행이 생기면 `app_user_acquisition_touches` 행이 함께 생긴다(`app_users_acquisition_touch`). 채워진 값은 바꿀 수 없다(`ACQUISITION_TOUCH_IMMUTABLE`). 이후 접점은 `fan_product_events`에 따로 쌓인다.
- **읽는 이름**(일일 유입 보고와 같다): `utmSource`, 없으면 `ch:<channel>`. 태그·바깥 사이트가 없는 앱 안 브라우저는 `ch:inapp-<앱>`, 단서가 없으면 `모름(<이유>)`, 기록 자체가 없으면 `모름(기록 없음)`. 보고 SQL은 `supabase/reports/signup-sources.sql`이다. 한 회원에 이벤트가 여럿이면 이유만 적힌 것은 뒤로, 서버 가입 기록 먼저, 그다음 방문 시각 순이다. 가입 알림(`signup_source_snapshot`)도 같은 우선순위를 쓰되 동률은 기록 시각 순이다.
- **고정 시험**: `domain/signup-first-touch.coverage.test.ts`는 새 화면이 입구에서 빠지거나, 회원을 만드는 새 SQL 함수·서버 파일이 생기거나, 세션 라우트가 첫 접점을 넘기지 않으면 실패한다. 경우별 시험은 `domain/signup-first-touch.test.ts`, SQL은 `supabase/tests/signup_first_touch_always.sql`.
- **봇 판정**: 방문 기록은 `isCrawlerUserAgent`를 쓴다. 메타데이터용 `htmlLimitedBots`는 `kakao`를 포함해 카카오톡 앱 안 브라우저까지 맞으므로 측정에 직접 쓰지 않는다.
- **적용 순서**: `20270116160000_signup_first_touch_always.sql`을 웹보다 먼저 적용한다(3인자 호출도 받는다). 되돌릴 때는 웹 먼저.

### 보존: 지우거나 덮어쓰는 곳

| 기록 | 지우기·덮어쓰기 | 상태 |
|---|---|---|
| `app_user_acquisition_touches`(회원 첫 접점) | 회원 행이 완전히 삭제될 때만 따라 삭제(`on delete cascade`). 탈퇴 처리는 계정을 지우지 않고 비활성화하므로 남는다. 서비스 역할은 읽기만 | 덮어쓰기는 트리거가 거절 |
| `fan_product_events`(방문·가입 접점) | 수정·삭제·전체 비우기를 트리거가 거절. 예외는 DEV·격리 DB 검증 스크립트의 시험 행 정리(`scripts/verify-*`, `scripts/group-event-source-*-race.test.mjs`) | 보존 |
| `kyaa_ft` 쿠키 | 한 번만 씀. 90일 뒤 브라우저가 만료 | 덮지 않음 |
| 회원 첫 접점의 광고 클릭 id 값(`clkv`) | 클릭 90일 뒤 이 값만 지움(`purge_expired_ad_click_ids`). 나머지 값은 위 행과 같다 | TTL 있음 |
| `kyaa_lt` 쿠키 | 새 바깥 방문마다 바뀜(마지막 접점이라는 뜻). 첫 접점은 `kyaa_ft`, 중간 방문은 이벤트 원장 | 의도 |
| `kyaa_carry` 쿠키 | 앱 안 브라우저 화면마다 새로 씀, 1시간 | 전달용(기록 아님) |
| 브라우저 `byus.acquisition.session.v1` | 탭을 닫으면 사라짐. 서버 기록이 별도로 있음 | 전달용 |
| `campaign_visits`(캠페인 추적 링크 방문) | `maintain_banksy_campaign()`이 90일 지난 행 전부를 매시 삭제(`20260920173432`) | **TTL 있음. 브라우저 식별 기록의 보존 기간이라 이번에 바꾸지 않음** |
| `outbound_link_visits` | 위 작업이 `campaign='banksy'`의 90일 지난 행만 삭제. `/go` 짧은 주소 방문은 남음 | 뱅크시만 TTL |
| `product_event_rate_budgets` | 10분 지난 속도 제한 칸 삭제 | 접점 기록 아님 |

## 광고 링크 규칙과 클릭 번호 (2026-11-29, ADS-AUTO-R1-1129)

광고를 광고별로 가르고, 가입한 사람이 어느 광고 클릭에서 왔는지 플랫폼에 나중에 알려 줄 수 있게 하는 규칙이다. 깔때기 표와 규칙 제안은 `scripts/ads-funnel/`이 만든다.

**광고 주소 이름 규칙** (모두 소문자, `[a-z0-9._-]`, 64자 이내. 국가·광고 이름을 목록에 미리 등록할 필요는 없다):

| 항목 | 값 | 비고 |
|---|---|---|
| `utm_source` | `x` · `google` · `meta` 같은 플랫폼 이름 | 채널 분류용 고정 목록(`signup-source.ts`의 `sourceSchema`; 목록 밖은 이벤트에서 버려진다). 깔때기 표의 `--spend <채널>=` 이름과 같아야 한다 |
| `utm_medium` | `paid` | `cpc`·`ppc`도 광고로 분류되지만 이벤트 속성에는 `paid`만 남는다 |
| `utm_campaign` | `<캠페인>_<국가 두 글자>` 예: `raffle-1125_ph` | 국가는 끝의 `_xx`만 읽는다. 국가별로 광고 그룹(주소)을 나눈다 |
| `utm_content` | 광고 id 하나. 예: `v2-soldout`, 구글은 `{creative}` | 플랫폼 내보내기의 광고 이름과 같아야 표가 지출과 합쳐진다(앞에 `x-`가 붙은 이름은 맞춰 준다) |
| `utm_term` | 구글만 `{loc_physical_ms}`(클릭한 사람의 위치 번호) | 가입 첫 접점 행(`first_touch.trm`)에만 남는다. 도착 이벤트에는 실리지 않는다 |

- 구글 최종 URL 접미사 예: `utm_source=google&utm_medium=paid&utm_campaign=raffle-1125_ph&utm_content={creative}&utm_term={loc_physical_ms}`. 구글은 자동 태깅이 켜져 있어야 `gclid`가 붙는다. X는 광고마다 주소의 `utm_content`를 따로 둔다(소재를 고쳐 다시 만들면 이름도 새로 짓는다).
- 이름 규칙에서 떨어지는 값(공백·한글·이메일·숫자 9자리 이상)은 조용히 버려진다. 광고를 올린 직후 `ads-funnel`의 '광고 이름이 없는 도착·가입'이 0인지 본다.

**클릭 번호 값(gclid·twclid·fbclid)**: 첫 도착 요청에서 서버가 값을 읽어 방문 쿠키 `kyaa_ft`·`kyaa_lt`(HttpOnly, 90일)의 `clkv`에 둔다. 가입하면 기존 첫 접점 행(`app_user_acquisition_touches.first_touch`·`last_touch`)에 그대로 따라간다. 값은 영문·숫자·`_`·`.`·`~`·`-` 8~200자일 때만 남기고 대소문자는 바꾸지 않는다. 틀리면 종류(`clk`)만 남는다. ttclid·msclkid는 종류만 남는다.

- **어디에도 보이거나 나가지 않는다**: 화면·관리자 API·`fan_product_events` 속성·가입 알림·GA4·외부 링크에는 값이 없다(가입 이벤트 `handoff`에는 종류도 싣지 않는다). 앱 안 브라우저 이동용 `?kyaa_t=`와 `kyaa_carry` 쿠키는 `clkv`를 빼고 만들며, 받는 쪽도 주소에 실린 `clkv`는 버린다. 공유 링크에도 싣지 않는다. 읽는 쪽은 서비스 역할(감독의 읽기 SQL, 2단계 전환 돌려주기)뿐이다.
- **90일**: 클릭(`at`)으로부터 90일이 지나면 `clkv`만 지운다. 나머지 첫 접점 값은 기존대로 바꿀 수 없다(`ACQUISITION_TOUCH_IMMUTABLE`은 `clkv` 삭제만 허용). 새 계정이 생길 때마다 만료된 값 200건 이하를 지우고, pg_cron이 있는 환경에서는 매시 17분에 1000건 이하를 지운다(`purge_expired_ad_click_ids`). 적용 순서: `20270116160400_ad_click_id_retention.sql`은 웹보다 먼저. 되돌릴 때는 웹 먼저(`supabase/rollback/`).
- **한계**: 앱 안 브라우저(X 앱)에서 바깥 브라우저로 넘어가면 값은 넘어가지 않는다(종류와 태그는 넘어간다). 쿠키를 막은 브라우저·광고 차단은 값을 놓친다. 이 장치는 값을 저장만 하며 플랫폼으로 보내지 않는다. 2단계(구글 오프라인 전환·X 전환)는 개인정보처리방침과 사용자 결정 뒤에 한다.
- 검증: `domain/first-touch.test.ts`, `domain/signup-first-touch.test.ts`, `supabase/tests/ad_click_id_retention.sql`.

## 래플 응모 뒤 퍼널 (GROWTH-ONBOARD-RETAIN-1128, GA4 동의 뒤에만)

가입(`sign_up`) → 응모(`raffle_enter`) → 당일 두 번째 행동(`raffle_next_step`) → 다음 날부터 재방문(`raffle_return`) 순서로 GA4에서 이어 본다. 모두 `GA4_EVENT_PARAMETERS`의 열거 값만 보내며 회원·글·크리에이터 식별자와 자유 문구는 없다.

- `raffle_next_step`: 응모 직후 '오늘 기회 늘리기' 카드에서 단계 버튼을 눌렀을 때. `step`은 `pick`(최애 고르기)·`attend`(출석)·`invite`(친구 초대).
- `raffle_return`: 응모한 회원이 응모한 날의 다음 날부터 래플 화면을 다시 열었을 때 화면당 한 번. `day`는 응모 뒤 지난 날 수를 1·2·3(3~6일)·7(7일 이후)로 묶은 값이다. 날짜는 서버가 이벤트 시간대(한국 시간)로 세어 내려 주는 `daysSinceEntry`이며 브라우저 시계로 계산하지 않는다. 동의 뒤 gtag가 뜰 때까지 최대 5초 기다리고 못 뜨면 보내지 않는다.
- `raffle_notify`: 같은 카드의 이벤트 소식 메일 동의를 바꾼 결과(`choice`=on/off).
- `web_push_prompt`: 브라우저 알림 허락 묻기(응모 직후 `source`=raffle, 최애 고른 직후 favorite). `action`=shown(보임) · accept(우리 화면에서 알림 받기) · later(나중에, 7일 안 묻기) · granted(브라우저 허락 창에서 허용·구독 저장) · denied(브라우저에서 거절) · failed. 허락률 = granted ÷ shown.
- 자체 기록은 새 이벤트 없이 기존 서버 기록으로 센다: 응모(`signup_raffle_entries`), 당일 행동(`signup_raffle_actions` 출석·댓글·Fan Passport·모임·초대), 재방문(로그인 상태 `page_view`·출석 등). 앱 안 브라우저 이동은 기존 `inapp_external_open`(`method=copy`)으로 센다.

## 알림 메일 (`event_reminder`, 2026-11-28)

동의한 회원에게 가는 알림 메일의 버튼 주소는 `/s/raffle?utm_source=email&utm_medium=reminder&utm_campaign=<캠페인 키>&utm_content=cta&locale=<언어>`이고, 캠페인 키는 `event_reminder_campaigns.key`와 같다(래플: `raffle-1125-d1`). 꼬리말 `kyaa 바로가기`는 `utm_content=footer`다.

- 자체 기록: 별도 이벤트 없이 기존 유입 기록(`acquisition.session_landing`·`acquisition.identified_handoff`)의 UTM으로 클릭을 센다. 발송·실패는 `event_reminder_sends`, 전달·반송·신고는 `email_delivery_events`다. 열람은 재지 않는다(SES 열람 추적 꺼짐).
- GA4: 주소의 쿼리는 계속 보내지 않는다. `domain/ga4.ts`의 `ga4Campaign`이 세 가지 링크만 GA4의 `campaign_source`·`campaign_medium`·`campaign_name`으로 넘긴다(동의한 방문자만). `REMINDER_CAMPAIGNS`에 있는 알림 메일 링크, 광고 링크, 현재 투어와 일치하는 팝업 QR 링크다. 팝업 QR은 popup_qr/offline과 투어 슬러그 및 부스 번호(booth1~booth20)를 사용하고 부스 태그만 campaign_content로 전달한다. popup_stamp_checkin은 시도당 최종 결과 한 건이며 부스를 모르면 0이다. popup_stamp_entry는 서버가 새 응모를 확인했을 때만 보낸다. 알림 메일의 새 캠페인은 이 목록에 키를 더한다. 발송 자체는 GA4로 보내지 않는다.
- GA4 광고 링크(2026-12-01, OUTBOUND-REBOOT-1201): `utm_medium=paid`이고 `utm_source`가 `sourceSchema` 목록에 있으며 `utm_campaign`이 태그 이름 모양일 때만 셋을 넘긴다. `utm_content`·`utm_term`·`gclid`는 넘기지 않는다. 동의하기 전에 다른 화면으로 옮겨 가면 주소의 태그가 없어져 넘기지 못한다.
- GA4 로그인 복귀: 참조 주소가 로그인 제공자(`domain/sign-in-host.ts`, 자체 유입 기록과 같은 목록)면 `page_referrer`를 비운다. 그 전에는 가입 전환이 `accounts.google.com / referral`로 잡혔다(2026-11-24~30 주요 이벤트 133건 중 64건).
- 조회: `select public.event_reminder_report('raffle-1125-d1')` (service_role, 숫자만). 대상 수·언어별 대상·발송·전달·반송·신고·클릭 회원·발송 뒤 24시간 안 출석과 방문, 그리고 전날(한국 날짜) 가입자에게 간 수와 그중 방문 수를 돌려준다. 마지막 값은 24시간 기준이라 사이트의 달력일 D1과 정의가 다르다.

## 오늘의 운세 시간대 한마디 (CHEMI-DAYPART-1128, GA4 동의 뒤에만)

오전·오후·밤 칸의 한마디가 열린 것을 본 횟수와 같은 날 다시 연 방문을 GA4에서 센다. 모두 `GA4_EVENT_PARAMETERS`의 열거 값만 보내며 회원·최애·글 식별자와 자유 문구는 없다. 동의하지 않았거나 gtag가 5초 안에 뜨지 않으면 보내지 않는다(`sendGa4EventSoon`).

- `chemi_daypart_open`: 오늘 풀이에서 열린 시간대 칸을 화면에 그린 때, 풀이마다 시간대당 한 번. `period`는 `morning`·`afternoon`·`night`. 지난 날의 풀이는 모든 칸이 열려 있어도 보내지 않는다.
- `chemi_daypart_revisit`: 오늘 풀이를 이미 받은 뒤 다시 연 방문(서버가 `replayed`로 알려 줌), 풀이마다 한 번. `opened`는 그때 열려 있던 칸 수 0~3.
- 첫 확인 뒤 3시간 이상 지난 두 번째 방문은 이 이벤트의 시각과 같은 GA4 사용자의 첫 `chemi_daypart_open`·풀이 첫 화면 시각 차이로 가른다. 풀이 응답에 첫 확인 시각이 없어 브라우저가 3시간을 직접 재지 않으며, 기기에도 시각을 저장하지 않는다.
- 열리는 시각은 기기 현지 시각이고 하루의 기준은 한국 시간 자정이다. 해외 방문자는 한국 날짜가 바뀐 시각의 현지 시계로 칸이 다시 판단되므로, 같은 한국 날짜 안에서 현지 자정을 지나면 열렸던 칸이 다시 잠길 수 있다.

일상 시트의 구매처 클릭은 같은 익명 이벤트를 한 번만 전송한다. 공통 추적기가 허용한 클릭의 무작위 키만 내부 POST /api/me/dukjil/daily-buy와 공유한다. 회원은 서버 인증으로, 게시물·크리에이터·브랜드는 공개 아이템에서 확인해 별도 보관한다. 광고 보상을 꺼도 클릭은 남는다. 관리자 outbound 응답의 dailyItems는 같은 기간의 아이템별 클릭 수이며 구매 수가 아니다. GET /api/me/dukjil/daily-buy의 claimed는 한국 시간 오늘 적립한 아이템 ID 목록이다.
