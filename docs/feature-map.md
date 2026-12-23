# kyaa 화면 지도 (feature map)

<!-- 이 파일은 `node apps/web/scripts/feature-map.mjs write` 가 docs/feature-map.json 에서 만든다. 손으로 고치지 않는다. -->

kyaa 웹 화면 지도. 사진 한 장으로 어느 화면·상태인지 찾고, 같은 상태를 로컬·DEV 에서 다시 만들어 캡처하기 위한 기계용 표. 사람이 읽는 판은 docs/feature-map.md(스크립트가 이 파일에서 만든다).

사용자 화면 148개. 관리자(`/admin`)는 제외한다: 관리자 화면은 사용자 화면이 아니라 이 지도에서 제외한다. 관리자 화면 지도는 별도 작업(범위 밖).

## 사진 한 장으로 화면 찾기 (초안)

1. 사진에 주소창이 보이면 `node apps/web/scripts/feature-map.mjs find '<주소>'` — 주소 모양(`[slug]` 같은 자리)까지 맞춰 화면을 찾는다.
2. 주소가 안 보이면 사진 속 글자(제목·버튼·구역 이름)로 `node apps/web/scripts/feature-map.mjs find '<글자>'` — 화면 이름·키워드·구역 이름에서 후보를 점수 순으로 보여 준다.
3. 후보마다 `node apps/web/scripts/feature-map.mjs capture <id> --port <포트>` 가 출력하는 명령으로 **사진과 같은 폭(폰 390·PC 1440)·같은 언어·같은 상태**의 화면을 찍어 사진과 나란히 본다. 머리·하단 내비 모양, 구역 순서, 구역 제목 글자가 맞으면 그 화면이다.
4. 사진의 상태(로그아웃·빈 상태·포인트 있음·운영자 등)는 그 화면의 `states` 가 알려 주는 계정으로 만든다.
5. 어느 후보도 맞지 않으면 지도에 없는 화면이거나 모달·팝오버 안일 수 있다. 새 화면이 지도에 없으면 CI 가 실패하므로 지도를 먼저 고치고, 제보에는 화면 id 를 적는다.
6. 화면별 대표 캡처 모음은 아직 저장소에 두지 않는다. 필요하면 `node apps/web/scripts/feature-map.mjs capture --all --out <폴더>` 가 출력하는 명령으로 찍어 쓴다(미검증 초안).

## 접근 종류

| 값 | 뜻 |
| --- | --- |
| `public` | 로그아웃 상태에서도 화면 전체가 보인다. |
| `guest-prompt` | 열리지만 데이터·행동은 로그인 안내나 잠긴 행으로 보인다. |
| `member` | 로그인한 회원 전용. 로그아웃이면 로그인 안내가 나온다. |
| `operator` | 채널·모임 운영자 전용. |
| `token` | 한 번 쓰는 링크·토큰·초대 코드가 있어야 의미 있는 화면이 된다. |
| `redirect` | 다른 화면으로 보낸다(조건부 포함). 캡처 대상이 아니라 도착 화면을 본다. |
| `callback` | 로그인·연동이 되돌아오는 주소. |
| `modal` | 끼어드는 창(병렬 경로). 단독 화면이 아니다. |

## 상태를 만드는 공통 방법

| 이름 | 방법 |
| --- | --- |
| `guest` | 로그아웃 상태로 연다(쿠키 없는 새 브라우저 컨텍스트, DEV 는 devshot.py --guest). |
| `fan` | 로컬 시험 계정 fan(포인트·응모권 0, 가입 모임 없음): kyaa-t3 local-login --account fan. |
| `gold` | 로컬 시험 계정 fan-gold(포인트 80·응모권 20·가입 스탬프 1): kyaa-t3 local-login --account fan-gold. |
| `creator` | 로컬 시험 계정 creator(채널 local-test-creator 의 운영자): kyaa-t3 local-login --account creator. |
| `admin` | 로컬 시험 계정 admin: kyaa-t3 local-login --account admin. |
| `devlogin` | DEV 저장 로그인 상태: devshot.py --state (kyaa-t3 devstate 로 만든 상태). |

로컬 시험 계정: 로컬 시험 계정은 kyaa-t3 local-login 이 만든다(고정 시험 비밀번호는 전용 로컬 DB 에서만). 계정 정의 원본: ~/.local/share/kyaa-t3/checkout/work/local-login-1113/INSTALL.md·seed-data.sql.

| 계정 | 데이터 |
| --- | --- |
| `fan` | 포인트·응모권 0, 가입 모임 없음. |
| `fan-gold` | 크리에이터 local-test-creator 에 대해 점수 80·응모권 20·가입 스탬프 1. |
| `creator` | 채널 local-test-creator 의 운영자. |
| `admin` | 로컬 allowlist·모의 Google 연결을 가진 관리자. |

DEV: DEV 는 kyaa-t3 devstate 로 저장한 로그인 상태(devshot.py --state).

## 캡처 명령 틀

- 폭: 390 → 390x844, 1440 → 1440x900
- devGuest: `python3 ~/.local/share/kyaa-t3/hooks/devshot.py --guest '<경로>' --width <폭> --out <파일.png>`
- devLogin: `python3 ~/.local/share/kyaa-t3/hooks/devshot.py --state '<경로>' --width <폭> --out <파일.png>`
- localLogin: `~/.local/share/kyaa-t3/kyaa-t3 local-login --port <포트> --account <계정> --path '<경로>' --viewport <폭x높이> --capture <파일.png>`
- 경로 끝에 ?locale=ko 또는 ?locale=en 을 붙이면 언어가 바뀐다. 로컬 앱은 kyaa-t3 localdev-port <worktree> <포트> 로 띄운다(local-login 패치가 적용된 worktree).

## 알려진 한계

- 기능 스위치(gate)와 옛 주소 이동(redirect)은 app/**/page.tsx 의 서버 쪽 분기에서 가져왔다(accessBasis: page.tsx).
- public·guest-prompt·member·operator 구분은 경로 이름과 화면 구성을 보고 정한 추정이다(accessBasis: estimate). 화면에서 확인되면 고친다.
- states.how 의 시드 계정 값은 local-login 설치 문서에서 가져왔다. 상태를 실제로 모두 재현해 보지는 않았으며, '미검증'이라고 적은 것은 시드 데이터를 따로 넣어야 한다.
- sections.selector 는 소스에 실제 있는 data-testid·id·data-* 만 쓴다(스크립트 검사로 확인). CSS 모듈 클래스는 해시되어 쓰지 않는다.
- 화면 뿌리에 붙일 data-testid 는 아직 거의 없다(data-testid 는 /c/[slug]/raffles 의 raffle-grid 와 패스포트 쪽 passport-page-indicator 뿐). 지금은 화면마다 이미 있는 id(#my-content 등)와 data-* 표식을 쓴다.
- 예시 주소(example)가 없는 동적 경로는 exampleHow 가 가리키는 목록 화면에서 카드 주소를 가져온다.

## 홈·랭킹·갤러리

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/` | `home` | 홈 / Home | 공개 |  | guest · member · banner-load-error · gallery-empty · jjinfan-strip | 홈 전체: `[data-fan-pulse-home]`<br>메인 배너 캐러셀 구역: `#live-heading`<br>오늘의 랭킹: `#home-ranking`<br>갤러리·숏폼 줄: `[data-home-measure="photos"], [data-home-measure="shorts"]`<br>광고·띠 배너 자리: `[data-banner-slot]` |
| `/rankings` → /#home-ranking | `rankings` | 랭킹(옛 주소) / Rankings (legacy) | 이동 |  |  |  |
| `/rankings/[slug]` → /[slug]?tab=members&people=ranking | `rankings-slug` | 크리에이터 랭킹(옛 주소) / Creator ranking (legacy) | 이동 |  |  |  |
| `/gallery` | `gallery` | 갤러리 / Gallery | 공개 |  | guest |  |
| `/shorts` | `shorts` | 숏폼 / Shorts | 공개 |  | guest |  |

## 약관·안내

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/about` | `about` | 서비스 소개 / About | 공개 |  | guest |  |
| `/account-deletion` | `account-deletion` | 계정 삭제 안내 / Account deletion | 공개 |  | guest |  |
| `/terms` | `terms` | 이용약관 / Terms of service | 공개 |  | guest |  |
| `/terms/2026-11-23` | `terms-2026-11-23` | 이용약관(2026-11-23 보관본) / Terms of service (2026-11-23 archive) | 공개 |  | guest |  |
| `/privacy` | `privacy` | 개인정보처리방침 / Privacy policy | 공개 |  | guest |  |
| `/refund` | `refund` | 환불 규정 / Refund policy | 공개 |  | guest |  |
| `/pricing` | `pricing` | 요금·결제 안내 / Pricing | 공개 |  | guest |  |

## 로그인·가입

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/login` | `login` | 로그인 / Log in | 공개 |  | guest · native-return |  |
| `/onboarding` | `onboarding` | 처음 시작하기 / Getting started | 열림·로그인 안내 |  | guest · member |  |
| `/onboarding/profile` | `onboarding-profile` | 프로필 만들기 / Create profile | 로그인 필요 |  | member |  |
| `/auth/cognito/link` → /login?... | `auth-cognito-link` | 로그인 연결(되돌아오기) / Auth link | 이동 |  |  |  |
| `/auth/cognito/native/finish` | `auth-cognito-native-finish` | 앱 로그인 마무리 / Native login finish | 되돌아오기 | AUTH_PROVIDER=cognito |  |  |
| `/settings/kakao/callback` | `settings-kakao-callback` | 카카오 연결 되돌아오기 / Kakao callback | 되돌아오기 |  |  |  |
| `/email/unsubscribe` | `email-unsubscribe` | 메일 수신 거부 / Email unsubscribe | 링크·토큰 |  | valid-link · invalid-link |  |

## MY

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/settings` | `settings` | 설정 / Settings | 로그인 필요 |  | guest · member |  |
| `/notifications` | `notifications` | 알림 / Notifications | 로그인 필요 |  | guest · empty · has-items | 날짜별 알림 묶음: `[data-block="list"]` |
| `/my/birth` | `my-birth` | 내 생일 설정 / My birthday | 로그인 필요 | CHEMI_TAB=true | guest · member |  |
| `/my` | `my` | MY(내 팬 활동) / My | 열림·로그인 안내 |  | guest · member-empty · member-gold · creator | 본문: `#my-content`<br>내 활동 수치: `[data-block="my-stats"]` |
| `/my/activity` | `my-activity` | 내 활동 기록 / My activity | 로그인 필요 |  | member |  |
| `/my/capsules` | `my-capsules` | 내 캡슐 / My capsules | 로그인 필요 |  | guest · member |  |
| `/my/friends` | `my-friends` | 내 친구 / My friends | 로그인 필요 | KYAA_GROUPS_ENABLED=true | guest · member |  |
| `/my/gifts` | `my-gifts` | 내 선물함 / My gifts | 로그인 필요 |  | guest · empty · has-gift | 선물 목록: `[data-block="gift-section"]`<br>로그아웃 안내: `[data-block="gift-guest"]` |
| `/my/gifts/[rewardResultId]` | `my-gifts-rewardresultid` | 선물 상세 / Gift detail | 로그인 필요 |  | guest · member | 선물 상세: `[data-block="gift-detail"]`<br>선물 안내: `[data-block="gift-notice"]` |
| `/my/groups/reports` | `my-groups-reports` | 내 모임 신고 / My group reports | 로그인 필요 |  | guest · member |  |
| `/my/inquiries` | `my-inquiries` | 내 문의 / My inquiries | 로그인 필요 |  | guest · member |  |
| `/my/inquiries/[id]` | `my-inquiries-id` | 문의 상세 / Inquiry detail | 로그인 필요 |  | guest · member |  |
| `/my/invitations` | `my-invitations` | 내 초대 / My invitations | 로그인 필요 |  | member |  |
| `/my/presence` | `my-presence` | 지금 접속 / Presence | 로그인 필요 |  | guest · member |  |
| `/my/raffles` | `my-raffles` | 내 래플 / My raffles | 로그인 필요 |  | guest · member |  |
| `/my/requests` | `my-requests` | 내 요청 / My requests | 로그인 필요 |  | guest · member |  |
| `/my/rewards/[winnerId]/recipient` | `my-rewards-winnerid-recipient` | 당첨 수령 정보 / Reward recipient | 링크·토큰 |  | valid-link · invalid-link |  |
| `/my/wallet` | `my-wallet` | 내 지갑 / My wallet | 로그인 필요 | KYAA_GROUPS_ENABLED=true | member |  |

## 모임·둘러보기

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/celebrities` → /pages/groups?... | `celebrities` | 둘러보기(크리에이터 목록) / Explore creators | 이동 | KYAA_GROUPS_ENABLED=true |  |  |
| `/pages/groups` | `pages-groups` | 모임 둘러보기 / Explore groups | 공개 | KYAA_GROUPS_ENABLED=true | guest · member-empty · member-joined | 내 최애 줄: `[data-directory-block="my-artists"]`<br>핫한 글: `[data-directory-block="hot-posts"]`<br>얇은 배너: `[data-directory-block="thin-banner"]`<br>크리에이터 홍보: `[data-directory-block="creator-promo"]` |
| `/pages/groups/apply` | `pages-groups-apply` | 모임 신청 / Apply for a group | 로그인 필요 | KYAA_GROUPS_ENABLED=true | member |  |
| `/pages/groups/underground/[country]/[name]` | `pages-groups-underground-country-name` | 언더그라운드 모임 미리보기 / Underground group preview | 공개 | APP_ENV=dev 또는 NODE_ENV=development | guest |  |
| `/pages/groups/[pageId]` | `pages-groups-pageid` | 모임 페이지 / Group page | 공개 | KYAA_GROUPS_ENABLED=true | guest · member · operator |  |
| `/pages/groups/[pageId]/manage` | `pages-groups-pageid-manage` | 모임 관리 / Manage group | 운영자 | KYAA_GROUPS_ENABLED=true | operator · member |  |
| `/pages/groups/[pageId]/earnings` | `pages-groups-pageid-earnings` | 모임 수익 / Group earnings | 운영자 | KYAA_GROUPS_ENABLED=true | operator · member |  |
| `/pages/groups/[pageId]/earnings/[entryKey]` | `pages-groups-pageid-earnings-entrykey` | 모임 수익 상세 / Group earning detail | 운영자 |  | operator · member |  |
| `/pages/groups/[pageId]/events/[eventId]` | `pages-groups-pageid-events-eventid` | 모임 이벤트 / Group event | 공개 |  | guest |  |
| `/pages/groups/[pageId]/events/[eventId]/support` | `pages-groups-pageid-events-eventid-support` | 모임 이벤트 응원 / Group event support | 로그인 필요 |  | guest · member |  |
| `/pages/groups/[pageId]/gifts` | `pages-groups-pageid-gifts` | 모임 선물 신청 목록 / Group gift applications | 운영자 | KYAA_GROUPS_ENABLED=true | operator · member |  |
| `/pages/groups/[pageId]/gifts/[applicationId]` | `pages-groups-pageid-gifts-applicationid` | 모임 선물 신청 상세 / Group gift application | 운영자 | KYAA_GROUPS_ENABLED=true | operator · member |  |
| `/pages/groups/[pageId]/missions` | `pages-groups-pageid-missions` | 모임 미션 / Group missions | 열림·로그인 안내 | KYAA_GROUPS_ENABLED=true | guest · member |  |
| `/pages/groups/[pageId]/missions/[missionId]` | `pages-groups-pageid-missions-missionid` | 모임 미션 상세 / Group mission | 열림·로그인 안내 |  | guest · member |  |
| `/pages/groups/[pageId]/raffles/[raffleId]` | `pages-groups-pageid-raffles-raffleid` | 모임 래플 / Group raffle | 열림·로그인 안내 |  | guest · member |  |
| `/groups/invitations/[invitationId]` | `groups-invitations-invitationid` | 모임 초대 수락 / Group invitation | 링크·토큰 | KYAA_GROUPS_ENABLED=true | valid-link · invalid-link |  |
| `/bias` → /bias/promotion | `bias` | 내 최애(옛 주소) / My bias (legacy) | 이동 |  |  |  |
| `/bias/promotion` | `bias-promotion` | 최애 홍보 / Bias promotion | 열림·로그인 안내 |  | guest · member |  |
| `/bias/requests` → /pages/groups/apply | `bias-requests` | 최애 신청(옛 주소) / Bias requests (legacy) | 이동 |  |  |  |
| `/bias/instagram` → /connect/instagram | `bias-instagram` | 인스타 연결(옛 주소) / Instagram connect (legacy) | 이동 |  |  |  |
| `/creator/instagram` → /connect/instagram | `creator-instagram` | 인스타 연결(옛 주소) / Instagram connect (legacy) | 이동 |  |  |  |

## 가이드

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/pages/creator-onboarding` | `pages-creator-onboarding` | 크리에이터 시작 안내 / Creator onboarding guide | 공개 |  | guest |  |
| `/pages/elina-fan-guide` → 엘리나 래플 주소(영구 이동) | `pages-elina-fan-guide` | 엘리나 팬 가이드(옛 주소) / Elina fan guide (legacy) | 이동 |  |  |  |
| `/pages/ifew-fan-guide` → 이퓨 LIVE 주소 | `pages-ifew-fan-guide` | 이퓨 팬 가이드(옛 주소) / IFEW fan guide (legacy) | 이동 |  |  |  |
| `/guide` | `guide` | 이용 가이드 / Guide | 공개 |  | guest |  |
| `/guide/chemi` | `guide-chemi` | 케미 가이드 / Chemi guide | 공개 |  | guest |  |
| `/guide/dukjil` → /follow | `guide-dukjil` | 덕질 가이드(옛 주소) / Dukjil guide (legacy) | 이동 |  |  |  |
| `/guide/jjinfan` | `guide-jjinfan` | 찐팬 가이드 / Jjinfan guide | 공개 | KYAA_FEATURE_JJINFAN_GAUGE=true | guest |  |

## LIVE

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/pages/live-dashboard` | `pages-live-dashboard` | LIVE 현황판 / LIVE dashboard | 공개 |  | guest |  |
| `/live` | `live` | LIVE 목록 / LIVE | 공개 |  | guest · member | LIVE 본문: `#live-catalog-main` |
| `/live/calendar` | `live-calendar` | LIVE 일정 / LIVE calendar | 공개 |  | guest |  |
| `/live/calendar/schedules/[id]` | `live-calendar-schedules-id` | LIVE 일정 상세 / LIVE schedule | 공개 |  | guest |  |
| `/live/[slug]` | `live-slug` | LIVE 상세 / LIVE detail | 공개 |  | guest |  |
| `/live/[slug]/missions` | `live-slug-missions` | LIVE 미션 / LIVE missions | 열림·로그인 안내 |  | guest · member |  |
| `/live/[slug]/suggestions` | `live-slug-suggestions` | LIVE 건의 / LIVE suggestions | 열림·로그인 안내 |  | guest · member |  |
| `/live/[slug]/survey` | `live-slug-survey` | LIVE 설문 / LIVE survey | 열림·로그인 안내 |  | guest · member |  |

## 그 밖

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/pages/onchain` | `pages-onchain` | 온체인 기록 / On-chain records | 공개 |  | guest |  |
| `/pages/partners` | `pages-partners` | 파트너 / Partners | 공개 |  | guest |  |
| `/pages/us-fanmeetings` | `pages-us-fanmeetings` | 미국 팬미팅 / US fan meetings | 공개 |  | guest |  |

## 팬페이지

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/[slug]` | `slug` | 크리에이터 팬페이지 / Creator fan page | 공개 |  | guest · member · joined · operator · tab-board · tab-members · tab-raffles |  |
| `/[slug]/programs/[program]` | `slug-programs-program` | 프로그램 소개 / Program | 공개 |  | guest |  |
| `/c/[slug]` → /[slug] (영구 이동) | `c-slug` | 크리에이터 팬페이지(옛 주소) / Creator fan page (legacy) | 이동 |  |  |  |
| `/c/[slug]/certifications` | `c-slug-certifications` | 팬 인증 목록 / Certifications | 열림·로그인 안내 |  | guest · member | 인증 종류 격자: `[data-certification-grid="kinds"]`<br>인증 항목: `[data-certification-grid="items"]` |
| `/c/[slug]/certifications/[id]` | `c-slug-certifications-id` | 팬 인증 상세 / Certification detail | 열림·로그인 안내 |  | guest · member |  |
| `/c/[slug]/brands` | `c-slug-brands` | 크리에이터 브랜드 목록 / Creator brands | 공개 |  | guest |  |
| `/c/[slug]/brands/[brand]` | `c-slug-brands-brand` | 크리에이터 브랜드 상세 / Creator brand detail | 공개 |  | guest |  |
| `/c/[slug]/community/[postId]` | `c-slug-community-postid` | 팬게시판 글 / Fan board post | 공개 | KYAA_GROUPS_ENABLED=true | guest |  |
| `/c/[slug]/leaderboard` → /[slug]?tab=leaderboard#celebrity-content | `c-slug-leaderboard` | 멤버 랭킹(옛 주소) / Leaderboard (legacy) | 이동 |  |  |  |
| `/c/[slug]/lounge` → 팬페이지 게시판(source=fans) | `c-slug-lounge` | 팬 라운지(옛 주소) / Fan lounge (legacy) | 이동 |  |  |  |
| `/c/[slug]/notices/[noticeSlug]` | `c-slug-notices-noticeslug` | 크리에이터 공지 / Creator notice | 공개 |  | guest |  |
| `/c/[slug]/proofs` | `c-slug-proofs` | 팬 인증 모아보기 / Proofs | 열림·로그인 안내 |  | guest · member | 인증 피드: `[data-block="proof-feed"]` |
| `/c/[slug]/raffles` | `c-slug-raffles` | 크리에이터 래플 목록 / Creator raffles | 공개 |  | guest · member | 래플 카드 격자: `[data-testid="raffle-grid"]` |
| `/c/[slug]/raffles/[benefitId]` | `c-slug-raffles-benefitid` | 크리에이터 래플 상세 / Creator raffle detail | 공개 |  | guest |  |
| `/c/[slug]/schedule-suggestions` | `c-slug-schedule-suggestions` | 일정 제안 / Schedule suggestions | 열림·로그인 안내 |  | guest · member |  |
| `/c/[slug]/tickets` → /my/wallet | `c-slug-tickets` | 응모권(옛 주소) / Tickets (legacy) | 이동 |  |  |  |
| `/c/[slug]/updates/chzzk/[postId]` | `c-slug-updates-chzzk-postid` | 치지직 소식 / Chzzk update | 공개 |  | guest |  |
| `/c/[slug]/verify` | `c-slug-verify` | 입국 심사(팬 인증 퀴즈 시작) / Fan verification | 열림·로그인 안내 |  | guest · member |  |
| `/c/[slug]/verify/questions` | `c-slug-verify-questions` | 입국 심사 문제 / Verification questions | 로그인 필요 |  | guest · member |  |
| `/c/[slug]/verify/result` | `c-slug-verify-result` | 입국 심사 결과 / Verification result | 로그인 필요 | KYAA_FEATURE_QUIZ_LEARN=true | guest · member | 틀린 문항 알아보기: `[data-block="quiz-learning"]` |
| `/community` → /c/[slug] 또는 /pages/groups (영구 이동) | `community` | 커뮤니티(옛 주소) / Community (legacy) | 이동 |  |  |  |

## 이벤트

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/follow` | `follow` | 팔로우 미션북 / Follow mission book | 열림·로그인 안내 |  | guest · member · stamped | 팔로우 미션: `[data-block="follow-missions"]`<br>Gleam 위젯: `[data-block="gleam-widget"]` |
| `/events` | `events` | 이벤트 목록 / Events | 공개 |  | guest · donation-vote | 본문: `#events-content` |
| `/events/donation-vote` | `events-donation-vote` | 후원 투표 / Donation vote | 열림·로그인 안내 | DONATION_VOTE_ENABLED=true | guest · member |  |
| `/events/popup/[slug]` | `events-popup-slug` | 팝업 스탬프 투어 / Pop-up stamp tour | 열림·로그인 안내 |  | guest · member |  |
| `/s/raffle` | `s-raffle` | 가입 래플 / Sign-up raffle | 열림·로그인 안내 | KYAA_FEATURE_SIGNUP_RAFFLE=true | guest · member · invited | 응모: `[data-block="raffle-enter"]`<br>경품: `[data-block="raffle-prize"]`<br>보너스 기회: `[data-block="raffle-bonus"]`<br>유의사항: `[data-block="raffle-foot"]` |
| `/s/raffle/rules` → /s/raffle#rules | `s-raffle-rules` | 가입 래플 규정(옛 주소) / Sign-up raffle rules | 이동 |  |  |  |
| `/s/x` | `s-x` | X 미션 / X mission | 열림·로그인 안내 |  | guest · member | 미션: `[data-block="x-mission"]`<br>도장: `[data-block="x-mission-stamp"]` |

## 공유·초대

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/i/[slug]` → 초대 대상 주소(영구) | `i-slug` | 초대 링크 / Invite link | 이동 |  |  |  |
| `/s/[token]` | `s-token` | 공유 링크 / Shared link | 링크·토큰 |  | valid-link · invalid-link |  |

## 케미

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/chemi` | `chemi` | 케미 입구 / Chemi home | 열림·로그인 안내 | CHEMI_TAB=true | guest · member · weekly-rankings · flag-off | 케미 홈: `[data-chemi-hide-dm]` |
| `/chemi/christmas` | `chemi-christmas` | 케미 크리스마스 / Chemi Christmas | 열림·로그인 안내 | CHEMI_TAB=true, 크리스마스 시즌 | guest · member |  |
| `/chemi/fortune` | `chemi-fortune` | 오늘의 운세 / Daily fortune | 열림·로그인 안내 | CHEMI_TAB=true | guest · member |  |
| `/chemi/newyear` | `chemi-newyear` | 신년 운세 / New Year fortune | 열림·로그인 안내 | CHEMI_TAB=true | guest · member |  |
| `/chemi/fortune/card` | `chemi-fortune-card` | 운세 카드 / Fortune card | 로그인 필요 | CHEMI_TAB=true | guest · member |  |
| `/chemi/fortune/deep` | `chemi-fortune-deep` | 깊은 운세 / Deep fortune | 로그인 필요 | CHEMI_TAB=true | guest · member |  |
| `/chemi/games/match` | `chemi-games-match` | 케미 짝 맞추기 게임 / Chemi match game | 열림·로그인 안내 | CHEMI_TAB=true | guest · member |  |
| `/chemi/games/run` | `chemi-games-run` | 최애 런 게임 / Chemi run game | 열림·로그인 안내 | CHEMI_TAB=true | guest · member |  |
| `/chemi/games/run/map/[course]` | `chemi-games-run-map-course` | 최애 런 콘텐츠 맵(코스) / Chemi run content map | 열림·로그인 안내 | CHEMI_TAB=true | guest · member |  |
| `/chemi/moabogi` | `chemi-moabogi` | 모아보기 / Chemi moabogi | 열림·로그인 안내 | CHEMI_TAB=true | guest · member |  |
| `/chemi/points/topup` → /chemi (스위치가 꺼져 있으면) | `chemi-points-topup` | 케미 포인트 충전 / Chemi points top-up | 이동 | CHEMI_TAB=true, APP_ENV=dev, CHEMI_TOPUP_ENABLED=true |  |  |
| `/chemi/saju` | `chemi-saju` | 사주 / Saju | 열림·로그인 안내 | CHEMI_TAB=true | guest · member |  |
| `/chemi/star` | `chemi-star` | 별자리 / Star signs | 열림·로그인 안내 | CHEMI_TAB=true | guest · member |  |
| `/chemi/star/match` | `chemi-star-match` | 별자리 궁합 / Star match | 열림·로그인 안내 | CHEMI_TAB=true | guest · member |  |
| `/chemi/tarot` | `chemi-tarot` | 타로 / Tarot | 열림·로그인 안내 | CHEMI_TAB=true | guest · member |  |
| `/chemi/tarot/spread` | `chemi-tarot-spread` | 타로 펼치기 / Tarot spread | 열림·로그인 안내 | CHEMI_TAB=true | guest · member |  |
| `/chemi/type` | `chemi-type` | 케미 MBTI / Chemi MBTI | 열림·로그인 안내 | CHEMI_TAB=true | guest · member |  |

## 덕질(굿즈)

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/benefits` | `benefits` | 덕질(굿즈·미션·럭키드로우) / Benefits (goods) | 열림·로그인 안내 | KYAA_GROUPS_ENABLED=true (아니면 옛 화면) | guest · member-empty · member-points · goods-menu | 본문 영역: `#benefits-main`<br>덕질배너1: `[data-dukjil-banner]`<br>덕질배너2(1280px 이상): `[data-dukjil-side]` |
| `/benefits/[id]` | `benefits-id` | 혜택·래플 상세 / Benefit detail | 공개 |  | guest · member |  |

## 공지

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/notices` | `notices` | 공지 / Notices | 공개 |  | has-items · empty |  |
| `/notices/[slug]` | `notices-slug` | 공지 상세 / Notice detail | 공개 |  | guest | 다른 공지: `[data-block="notice-related"]` |
| `/notices/tier-guide` | `notices-tier-guide` | 등급 안내 / Tier guide | 공개 |  | guest |  |

## 패스포트·스탬프

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/passports` | `passports` | 내 패스포트 모음 / My passports | 열림·로그인 안내 |  | guest · none · issued | 본문: `#passport-content`<br>미션북 쪽 표시: `[data-testid="passport-page-indicator"]` |
| `/passports/[id]` | `passports-id` | 패스포트 상세 / Passport detail | 로그인 필요 |  | guest · member | 본문: `#passport-content` |
| `/passports/[id]/issuance` | `passports-id-issuance` | 패스포트 발급 / Passport issuance | 로그인 필요 |  | guest · member |  |
| `/stamps/[id]` | `stamps-id` | 스탬프 상세 / Stamp detail | 로그인 필요 |  | guest · member |  |

## 연결·행사

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/connect` | `connect` | 연결 / Connect | 공개 |  | guest |  |
| `/connect/instagram` | `connect-instagram` | 인스타그램 연결 / Connect Instagram | 로그인 필요 |  | guest · member |  |
| `/connect/kyaa-wave` | `connect-kyaa-wave` | kyaa wave 연결 / kyaa wave | 공개 |  | guest |  |
| `/connect/kyaa-wave/participate` | `connect-kyaa-wave-participate` | kyaa wave 참여 확인 / kyaa wave participate | 로그인 필요 |  | guest · member |  |
| `/connect/kyaa-wave/staff` | `connect-kyaa-wave-staff` | kyaa wave 스태프 / kyaa wave staff | 운영자 |  | operator · member |  |
| `/connect/runmusic` | `connect-runmusic` | RUN&MUSIC / RUN&MUSIC | 공개 |  | guest |  |
| `/connect/runmusic/notice` | `connect-runmusic-notice` | RUN&MUSIC 당첨 안내 / RUN&MUSIC winner notice | 공개 |  | guest |  |
| `/connect/runmusic/results` | `connect-runmusic-results` | RUN&MUSIC 결과 / RUN&MUSIC results | 공개 |  | guest |  |

## 운영자

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/operator` | `operator` | 운영자 홈 / Operator home | 운영자 |  | operator · guest |  |
| `/operator/[id]/notices` | `operator-id-notices` | 운영자 공지 / Operator notices | 운영자 |  | operator · member |  |
| `/operator/[id]/schedules` | `operator-id-schedules` | 운영자 일정 / Operator schedules | 운영자 |  | operator · member |  |

## 병렬 모달 자리

| 주소 | id | 이름(ko / en) | 접근 | 켜는 조건 | 상태 | 구역 선택자 |
| --- | --- | --- | --- | --- | --- | --- |
| `/@modal` | `modal` | 모달 자리(기본 빈 칸) / Modal slot | 모달 |  |  |  |
| `/@modal/(.)login` | `modal-intercept-login` | 로그인 창(모달) / Login modal | 모달 |  |  |  |
| `/@modal/(.)benefits/[id]` | `modal-intercept-benefits-id` | 혜택 상세 창(모달) / Benefit detail modal | 모달 |  |  |  |
| `/@modal/(.)stamps/[id]` | `modal-intercept-stamps-id` | 스탬프 상세 창(모달) / Stamp detail modal | 모달 |  |  |  |
| `/@modal/[...catchAll]` | `modal-catchall-all` | 모달 자리(그 밖의 주소) / Modal catch-all | 모달 |  |  |  |

## 화면별 메모와 따로 만드는 상태 (공통 방법이 아닌 것만)

- `home` 홈
  - banner-load-error(배너 읽기 실패(재시도 안내 role=alert)): 미검증: 로컬 PostgREST 를 끊거나 home_banners 조회를 실패시켜야 한다.
  - gallery-empty(갤러리 비어 있음): 로컬 DB 에 공개 갤러리 글이 없으면 빈 상태(미검증).
  - jjinfan-strip(찐팬 하트 후원 띠): KYAA_FEATURE_JJINFAN_GAUGE=true (BYUS_DATA_ENVIRONMENT=development 면 기본 켜짐)
- `terms-2026-11-23` 이용약관(2026-11-23 보관본)
  - 검색 결과에는 올리지 않고 지금 약관(/terms)으로 안내한다.
- `login` 로그인
  - 같은 화면이 모달로도 뜬다: /@modal/(.)login.
  - native-return(앱 복귀 주소가 있으면 그 주소로 보냄): 쿼리에 앱 복귀 주소(nativeReturn)를 붙여 연다. 미검증.
- `onboarding-profile` 프로필 만들기
  - 엔터티·셀럽이 없으면 홈으로 보낸다(page.tsx).
- `auth-cognito-link` 로그인 연결(되돌아오기)
  - noindex
- `auth-cognito-native-finish` 앱 로그인 마무리
  - 아니면 404.
- `settings-kakao-callback` 카카오 연결 되돌아오기
  - noindex
- `notifications` 알림
  - has-items(알림 있음(날짜별 묶음 data-block=list)): 알림 행을 notifications 테이블에 넣는다. 미검증.
- `celebrities` 둘러보기(크리에이터 목록)
  - 모임이 꺼져 있으면 옛 목록 화면.
- `pages-groups-underground-country-name` 언더그라운드 모임 미리보기
  - 예시 주소: dev 전용. country·name 은 모임 목록의 언더그라운드 카드 주소에서 가져온다.
- `pages-groups-pageid` 모임 페이지
  - 예시 주소: pages/groups 목록의 카드 주소. ?tab=manage 는 /manage 로 보낸다.
- `pages-groups-pageid-manage` 모임 관리
  - 예시 주소: 운영자 계정으로 자기 모임의 pageId.
- `pages-groups-pageid-earnings` 모임 수익
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `pages-groups-pageid-earnings-entrykey` 모임 수익 상세
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `pages-groups-pageid-events-eventid` 모임 이벤트
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `pages-groups-pageid-events-eventid-support` 모임 이벤트 응원
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `pages-groups-pageid-gifts` 모임 선물 신청 목록
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `pages-groups-pageid-gifts-applicationid` 모임 선물 신청 상세
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `pages-groups-pageid-missions` 모임 미션
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `pages-groups-pageid-missions-missionid` 모임 미션 상세
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `pages-groups-pageid-raffles-raffleid` 모임 래플
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `groups-invitations-invitationid` 모임 초대 수락
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
  - noindex. 초대 id 가 있어야 열린다.
  - valid-link(유효한 링크·토큰으로 연 상태): 링크를 만든 화면(초대·공유·당첨 알림)에서 실제 주소를 가져온다. 시드는 없다(미검증).
  - invalid-link(없거나 만료된 링크(404 또는 안내)): 존재하지 않는 토큰으로 연다.
- `pages-onchain` 온체인 기록
  - 스냅샷 오래됨 점검은 ONCHAIN-SNAPSHOT-STALE-1129 참고.
- `slug` 크리에이터 팬페이지
  - 예시 주소: 로컬: /local-test-creator (local-login 시드). DEV/운영: /elina 등 공개 크리에이터 slug.
  - slug 가 크리에이터 주소가 아니거나 비공개면 404. /c/[slug] 는 이곳으로 영구 이동한다. ?tab=leaderboard·collection 등은 탭 규칙에 따라 다시 보낸다.
  - tab-board(게시판 탭): ?tab=board
  - tab-members(멤버 탭): ?tab=members
  - tab-raffles(래플 탭): ?tab=raffles
- `slug-programs-program` 프로그램 소개
  - 예시 주소: 팬페이지의 프로그램 카드 주소.
- `c-slug-certifications` 팬 인증 목록
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `c-slug-certifications-id` 팬 인증 상세
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `c-slug-brands` 크리에이터 브랜드 목록
  - 예시 주소: 브랜드가 있는 공개 크리에이터의 팬페이지 주소 뒤에 /brands. 브랜드가 없으면 404.
- `c-slug-brands-brand` 크리에이터 브랜드 상세
  - 예시 주소: 브랜드 목록의 카드 주소. 없는 브랜드면 404.
- `c-slug-community-postid` 팬게시판 글
  - 예시 주소: 팬페이지 게시판의 글 주소.
- `c-slug-leaderboard` 멤버 랭킹(옛 주소)
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `c-slug-lounge` 팬 라운지(옛 주소)
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `c-slug-notices-noticeslug` 크리에이터 공지
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `c-slug-proofs` 팬 인증 모아보기
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `c-slug-raffles` 크리에이터 래플 목록
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `c-slug-raffles-benefitid` 크리에이터 래플 상세
  - 예시 주소: 래플 목록의 카드 주소.
- `c-slug-schedule-suggestions` 일정 제안
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `c-slug-tickets` 응모권(옛 주소)
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `c-slug-updates-chzzk-postid` 치지직 소식
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `c-slug-verify` 입국 심사(팬 인증 퀴즈 시작)
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `c-slug-verify-questions` 입국 심사 문제
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `c-slug-verify-result` 입국 심사 결과
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
  - 스위치가 꺼져 있으면 404.
- `i-slug` 초대 링크
  - 예시 주소: MY 의 초대 링크.
  - 초대 코드가 없으면 404.
- `chemi` 케미 입구
  - weekly-rankings(주간 랭킹 줄(기본 켜짐, CHEMI_WEEKLY_RANKINGS=false 로 끔)): 환경 변수
  - flag-off(스위치 꺼짐(404)): CHEMI_TAB 를 켜지 않고 연다.
- `chemi-christmas` 케미 크리스마스
  - 시즌 밖이면 비어 있을 수 있다(christmasAvailable).
- `chemi-newyear` 신년 운세
  - 운영은 2026-12-26~2027-02-08 에만 열리고 DEV·미리보기는 늘 열린다. 닫히면 404.
- `chemi-fortune-deep` 깊은 운세
  - 다른 날짜 운세 구매(10P).
- `chemi-games-run-map-course` 최애 런 콘텐츠 맵(코스)
  - 코스 id 가 andong 이 아니면 404.
- `my-birth` 내 생일 설정
  - 만 14세 미만은 저장 거절.
- `benefits` 덕질(굿즈·미션·럭키드로우)
  - goods-menu(굿즈 메뉴(data-goods-menu)): 굿즈 메뉴 진입 주소는 헤더 메뉴에서 확인(미검증).
- `benefits-id` 혜택·래플 상세
  - 예시 주소: /benefits 카드 주소. 모달 버전은 /@modal/(.)benefits/[id].
- `events` 이벤트 목록
  - donation-vote(투표 이벤트 카드): DONATION_VOTE_ENABLED=true
- `events-popup-slug` 팝업 스탬프 투어
  - 예시 주소: 운영 중인 팝업 투어의 주소 이름(slug)을 /events/popup/ 뒤에 붙인다
- `s-raffle` 가입 래플
  - invited(초대 링크로 진입): ?invite=<코드>
- `s-token` 공유 링크
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
  - 토큰이 없으면 404.
  - valid-link(유효한 링크·토큰으로 연 상태): 링크를 만든 화면(초대·공유·당첨 알림)에서 실제 주소를 가져온다. 시드는 없다(미검증).
  - invalid-link(없거나 만료된 링크(404 또는 안내)): 존재하지 않는 토큰으로 연다.
- `live-calendar-schedules-id` LIVE 일정 상세
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `live-slug` LIVE 상세
  - 예시 주소: /live 목록의 카드 주소.
  - noindex
- `live-slug-missions` LIVE 미션
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `live-slug-suggestions` LIVE 건의
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `live-slug-survey` LIVE 설문
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `notices` 공지
  - empty(공지 없음(빈 문구)): 로컬 DB 에 공개 공지가 없을 때(미검증)
- `notices-slug` 공지 상세
  - 예시 주소: /notices 목록의 공지 주소.
- `my-activity` 내 활동 기록
  - ?kind=rewards 면 /my/gifts 로 보낸다.
- `my-gifts` 내 선물함
  - has-gift(선물 있음): fan-gold 에 선물(reward result)을 넣는다. 미검증.
- `my-gifts-rewardresultid` 선물 상세
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `my-inquiries-id` 문의 상세
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `my-rewards-winnerid-recipient` 당첨 수령 정보
  - 예시 주소: 당첨 알림의 수령 주소. 당첨 상태는 래플 당첨 행이 있어야 한다(미검증).
  - valid-link(유효한 링크·토큰으로 연 상태): 링크를 만든 화면(초대·공유·당첨 알림)에서 실제 주소를 가져온다. 시드는 없다(미검증).
  - invalid-link(없거나 만료된 링크(404 또는 안내)): 존재하지 않는 토큰으로 연다.
- `my-wallet` 내 지갑
  - ?view=support 는 /benefits 로 보낸다.
- `passports-id` 패스포트 상세
  - 예시 주소: /passports 모음의 카드 주소.
- `passports-id-issuance` 패스포트 발급
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `stamps-id` 스탬프 상세
  - 예시 주소: MY 의 스탬프 카드 주소.
  - 모달 버전은 /@modal/(.)stamps/[id].
- `connect-instagram` 인스타그램 연결
  - noindex
- `connect-kyaa-wave` kyaa wave 연결
  - noindex
- `connect-kyaa-wave-participate` kyaa wave 참여 확인
  - noindex
- `connect-kyaa-wave-staff` kyaa wave 스태프
  - noindex
- `connect-runmusic` RUN&MUSIC
  - noindex
- `connect-runmusic-notice` RUN&MUSIC 당첨 안내
  - noindex
- `connect-runmusic-results` RUN&MUSIC 결과
  - noindex
- `email-unsubscribe` 메일 수신 거부
  - noindex. 수신 거부 토큰이 있어야 처리된다.
  - valid-link(유효한 링크·토큰으로 연 상태): 링크를 만든 화면(초대·공유·당첨 알림)에서 실제 주소를 가져온다. 시드는 없다(미검증).
  - invalid-link(없거나 만료된 링크(404 또는 안내)): 존재하지 않는 토큰으로 연다.
- `operator-id-notices` 운영자 공지
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `operator-id-schedules` 운영자 일정
  - 예시 주소: 상위 목록 화면의 카드·링크 주소를 가져온다.
- `modal` 모달 자리(기본 빈 칸)
  - 화면이 아니라 병렬 경로 기본값.
- `modal-intercept-login` 로그인 창(모달)
  - 다른 화면 위에서 /login 을 누르면 뜬다.
- `modal-catchall-all` 모달 자리(그 밖의 주소)
  - 화면 없음.
