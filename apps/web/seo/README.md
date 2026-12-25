# 검색 변경 통지와 유입 후 전환

## 공개 페이지 발견

`server/seo/sitemap-content.ts`가 사이트맵과 변경 통지에 쓰는 공개 콘텐츠를 함께 읽는다. 실제로 공개된 크리에이터, LIVE, 선물 목록·상세와 해당 페이지가 제공하는 언어만 포함한다. 선물 목록에 보이는 공개 예고는 목록 내용에는 반영하지만 아직 공개되지 않은 상세 주소는 추가하지 않는다. 일부 조회가 실패하거나 페이지 수가 도중에 바뀌면 전체 작업을 실패시켜 잘못된 삭제 통지를 막는다.

## 변경 통지

운영 Vercel cron이 5분마다 `/api/internal/seo/indexnow`를 호출한다. 기존 `CRON_SECRET` 인증을 사용하고 운영 환경에서만 동작한다. 전체 공개 콘텐츠의 안정적인 내용 지문을 이전에 접수된 지문과 비교해 추가·수정·제외된 주소만 공식 IndexNow endpoint로 전달한다. 사용자 상태·팬 수·현재 시각은 지문에 넣지 않는다. 정적 문구는 배포 커밋이 바뀌면 다시 통지하며 공개 목록도 게시 데이터 변경을 반영한다.

`search_indexnow_state`는 서비스 역할만 읽고 수정한다. 겹친 실행은 5분 lease와 토큰으로 제한한다. 모든 묶음의 응답이 200 또는 202일 때만 지문을 갱신하므로 실패한 통지는 다음 주기에 다시 시도한다. 202는 키 검증 대기를 뜻하며 검색 반영 완료가 아니다. 네트워크 응답이 유실되면 같은 주소가 재통지될 수 있다. 외부 전송에는 정규 공개 주소와 공개 소유 확인 키만 사용한다.

앱보다 먼저 `20261018082701_search_indexnow_state.sql`, `20261018082738_acquisition_conversion_analytics.sql`을 적용한다. 소유 확인 파일은 앱의 루트 정적 파일로 배포된다. 별도 유료 서비스나 추가 환경 변수는 필요하지 않다.

## 자동 점검

`Search health` GitHub Actions가 운영 배포 성공 후, 매일 한국 시간 07:43, 수동 실행 시 동작한다. 신뢰한 저장소와 Vercel 배포 이벤트만 허용하고 현재 main의 코드를 실행한다. robots·사이트맵, 홈/크리에이터/LIVE/선물 목록·상세의 KO/EN, JA→EN 대표 URL, 초기 head 메타, 실제 이미지 응답과 외부 표시 정책, 없는 페이지의 noindex, 익명 API 접근 거부를 검사한다. 어느 공개 종류·언어가 전부 사라져도 검토가 필요하도록 실패시킨다.

실패는 Actions 상태에서 확인하며 JSON 증거를 30일 보존한다. 별도의 메신저 알림을 보내지 않는다. 점검은 일부 대표 페이지의 응답 검사이며 모든 URL의 순위나 색인을 보장하지 않는다.

검증 명령: `node --test scripts/search-health.test.mjs`, `node scripts/search-health.mjs`. 출력 위치는 `SEARCH_HEALTH_OUTPUT`으로 지정한다. 검사 대상 호스트는 운영 kyaa로 고정되어 있다.

## 구조화 데이터

공개 페이지 종류마다 구조화 데이터 하나(`seo/structured-data.ts`, 출력은 `StructuredDataScript`): 홈 Organization·WebSite, 가이드 FAQPage, 크리에이터·팬 페이지 ProfilePage, LIVE 상세와 공연 일정 상세(`/live/calendar/schedules/[id]`) Event, 공지 상세 Article. 값은 화면에 이미 보이는 공개 필드만 쓰고 원문을 바꾸지 않는다. 팬 수·예약·시청 주소·예매 주소·공지 본문은 넣지 않는다. `sameAs`는 크리에이터가 공개한 채널 주소 그대로이며 기계가 읽는 식별 주소라 UTM을 붙이지 않는다(사람이 누르는 링크가 아니므로 공통 외부 링크 측정 대상이 아니다). 검색 대상이 아닌 화면(캘린더 탭, 끝난 정기 LIVE, 짧은 안내 공지, kyaa wave 팬 페이지)에는 넣지 않는다. 주소·언어는 메타데이터의 canonical과 같은 값이다.

프로필의 주체와 Event의 출연자는 브랜드면 `Organization`, 음악 그룹이면 `MusicGroup`, 그 밖은 `Person`이다. 공개 역할에는 그룹 값이 없어서 그룹은 `MUSIC_GROUP_SLUGS`에 근거를 확인한 것만 적는다. 새 그룹 팬페이지를 열면 여기에 추가한다.

크리에이터 페이지·LIVE·공연 데이터는 공개 디렉터리와 sitemap이 알리는 팬페이지에만 넣는다(`offersCreatorStructuredData`, sitemap과 같은 `list_unlisted_creator_slugs` 읽기). 비공개 등록(unlisted)·시험 주소·kyaa 공식 표시가 없는 페이지(Unverified)·언더아이돌(11/30 보류)에는 넣지 않고, 읽기에 실패해도 넣지 않는다. Unverified 페이지의 화면·디렉터리·sitemap은 이 규칙으로 바뀌지 않는다.

공연 Event는 일정 종류가 공연이고 장소가 적힌 공개 일정에만 넣는다. 장소는 일정에 적힌 한 줄을 `Place`와 `PostalAddress`의 이름으로 그대로 쓰고 주소를 나누어 추측하지 않는다. kyaa가 주최하지 않으므로 organizer와 offers는 없다. Google은 온라인 전용 행사를 이벤트 리치 결과로 보여 주지 않으므로 LIVE Event는 schema.org 데이터로만 쓰인다(https://developers.google.com/search/docs/appearance/structured-data/event, 2026-11-30 확인).

`/llms.txt`(`seo/llms.ts`)의 팬페이지 항목은 sitemap에 있는 디렉터리 주소를 가리킨다. 개별 팬페이지 주소는 파일에 옮겨 적지 않고 sitemap을 따른다(`seo/metadata.test.ts`).

## 가입 래플 규정 페이지

`/s` 아래는 비공개 공유 주소라 검색에 내지 않지만 `/s/raffle` 하나만 예외다(`isSearchableRaffleAddress`). 운영에서만 색인하고, 친구 초대 주소(`?invite=`)는 초대한 사람의 닉네임이 보이므로 제외한다. 캠페인 꼬리표가 붙은 주소에는 canonical을 적지 않는다. 공유 미리보기 수집기가 canonical을 따라가면 꼬리표가 빠질 수 있어서다. 사이트맵에는 긴 문구를 직접 쓴 ko·en만 넣는다.

구조화 데이터는 `WebPage`다. Google은 행사가 아닌 것을 Event로 표시하지 말라고 하고 온라인 전용 행사는 이벤트 리치 결과로 보여 주지 않는다(위 문서, 2026-12-01 확인). `/llms.txt`의 Current events 구역은 요청할 때마다 만들며 응모 마감 뒤에는 빠진다. 페이지는 남아서 마감을 알린다(`seo/raffle.ts`, `seo/raffle.test.ts`).

## AI 봇 접근 점검

`node scripts/ai-bot-access.mjs [--site https://kyaa.io] [--json]`. 읽기 전용 GET만 보낸다. 봇을 학습용(GPTBot·ClaudeBot·CCBot·Google-Extended), 검색용(OAI-SearchBot·Claude-SearchBot·PerplexityBot), 사용자 요청용(ChatGPT-User·Claude-User·Perplexity-User) 세 가지로 나눠 robots.txt 규칙과 봇 이름을 단 요청의 응답 코드를 대표 경로 네 곳에서 본다. 차단·200이 아닌 응답이 있으면, 또 200인데 `<title>`이 `</head>` 뒤(본문)에 있으면 종료 코드 1이다. 학습 봇을 열어 둘지는 정책 판단이며 이 점검은 현재 상태만 보여 준다. 우리 주소에서 이름만 바꾼 요청이라 실제 봇 IP 대역에 대한 CDN 동작은 확인하지 못한다. 사용자 요청용 중 ChatGPT-User·Perplexity-User는 공식 문서상 robots.txt를 따르지 않을 수 있다. 시험: `node --test scripts/ai-bot-access.test.mjs`.

## 유입 후 전환

관리자 `/admin/traffic`에서 같은 7·30·90일 조건으로 조회한다. 기존 탭 단위 첫 유입 기록을 사용하며 선물 목록·상세도 `benefit` 첫 화면으로 분류한다. 선택 기간 안의 첫 식별 유입 이후 발생한 가입·프로필·예약·응모의 확정 기록을 각각 회원당 한 번 집계한다. 출석이나 팬 인증을 먼저 해야 집계되는 순차 퍼널이 아니다.

신규 회원 수와 전체 생애 최초 유입을 뜻하지 않는다. 익명 방문 기록을 회원과 결합하지 않으며, 개인 식별자·원본 주소·검색어는 반환하지 않는다. 1~4명인 수치와 이를 역산할 수 있는 합계는 숨긴다. 검색어별 노출·클릭은 Search Console에서, 공개 페이지·유입 도메인별 방문은 기존 방문 통계에서 확인한다. 보고서는 유입과 실제 참여를 비교할 수 있지만 특정 검색어를 특정 회원에게 연결하지 않는다.

관련 검증: `supabase/tests/search_indexnow_state.sql`, `supabase/tests/acquisition_conversion_analytics.sql`, `server/seo/*test.ts`, acquisition 관련 웹 테스트. 기존 안내·FAQ는 이미 공개 본문과 구조화 데이터가 일치하므로 이번 작업에서 새 질문을 임의로 만들지 않았다.
