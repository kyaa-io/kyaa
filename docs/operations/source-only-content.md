# 외부 콘텐츠 원문 보존

외부 콘텐츠는 **원문 그대로 수집·저장**한다. 2026-10-26 승인(AGENTS.md)에 따라 화면에서는 선택 언어의 번역을 원문과 분리해 표시할 수 있고, 원문 보기를 제공한다. 번역이 실패하면 원문을 표시하며 번역 결과는 수집 원문이나 CMS 원문 필드를 덮어쓰지 않는다. 수집 자동화와 기존 초안 복구도 원문 보존 계약을 따른다.

현재 CMS 공지와 LIVE 제목에는 외부 출처를 구분하는 필드가 없다(2026-11-05 결정: 출처 필드는 추가하지 않는다). 따라서 외부·내부 글을 가리지 않고 번역이 적용될 수 있다. 공지 상세는 제목과 본문이 하나의 번역/원문 토글을 따르고, LIVE 상세(이벤트 제목·미션 머리말 제목)에는 제목 옆 원문 토글이 있다. 목록·카드의 제목은 토글 없이 번역 시 `title` 속성으로만 원문이 보이므로 원문 확인은 상세에서 한다. 번역 표시는 원문 데이터와 별도 상태이며 실패 시 원문이 남는다는 점만 자동 테스트로 보장된다.

홈 숏폼·숏폼 격자·숏폼 보기의 접힌 설명처럼 칸 전체가 링크인 자리는 번역하면 `번역`, 번역이 없거나 실패해 한글 원문이 남으면 `원문` 표식을 함께 보인다. 원문 보기는 숏폼 보기의 펼친 설명에 있다. kyaa 홈 공지와 팬페이지 공지의 제목은 번역하지 않고(2026-11-12 결정) 한국어가 아닌 화면에 한글 제목이면 `원문` 표식을 붙인다. 표식·검사 규칙은 아래 '화면 언어 검사' 절을 따른다.

## 수집·등록 계약

- 원문 URL과 실제 출처에서 읽은 제목·캡션을 증거와 함께 실행 디렉터리에 보존한다. 메타 description의 좋아요·댓글 수, 계정명·게시일 래퍼를 작성자의 캡션으로 가져오지 않는다.
- 새 제목·요약·홍보 문구·장면 설명을 만들지 않는다. 이모지·해시태그·본문 줄바꿈과 언어를 보존한다. 원문 제목이나 캡션을 확보하지 못했거나 비어 있으면 신규 항목을 보류한다.
- CMS는 ko/en 두 항목을 요구하므로 둘 모두 같은 원문을 저장한다. 제목은 원제 또는 캡션의 첫 비어 있지 않은 줄에서 앞부분을 연속으로 최대 160자 발췌한다. 전체 제목·캡션은 본문에 남긴다.
- 원문 캡션이 없는 사진 글은 제목과 대체 설명에 원문 계정 식별자(`@계정`)만 둔다. 사진 카드는 이 제목이나 빈 캡션을 글 줄로 만들지 않고, 제목·메타 줄 없이 사진만 그린다. 다른 제목이 있는 카드는 그대로다.
- 사진 대체 설명도 같은 원문 발췌를 사용한다. 사진의 옷·행동·장소를 추측하지 않는다. 대체 설명을 카드 제목으로 승격하지 않는다.
- 원문 링크는 원문 URL로 표시한다. 플랫폼·날짜·방송 상태 같은 앱 메타정보는 서비스 정보로 구분하며 작성자가 쓴 문장처럼 섞지 않는다.
- 기존 내부 게시물·운영 공지의 작성 기능, 앱 안내 번역과 사용자 글 번역은 별도 기능이다.

## 자동화가 사용하는 공통 함수

`apps/web/server/notice/source-only-content.ts`의 함수를 필수로 사용한다. Node 24에서 다음처럼 불러올 수 있다.

```js
import { buildSourceOnlyLocalizations, assertSourceOnlyLocalizations }
  from './apps/web/server/notice/source-only-content.ts';

const input = {
  source: { url: originalUrl, title: originalTitle, text: originalCaption },
  images: uploadedImages.map(({ src, width, height }) => ({ src, width, height })),
};
const localizations = buildSourceOnlyLocalizations(input);
assertSourceOnlyLocalizations(input, localizations);
// CMS 재조회 결과의 body_json을 body로 매핑한 뒤 다시 대조한다.
assertSourceOnlyLocalizations(input, cmsReadbackLocalizations);
```

이미지를 아직 업로드하지 않은 초안도 같은 함수에 `images: []`를 전달한다. 본문·제목을 따로 작성한 임시 문구를 먼저 저장하지 않는다. 함수는 제목·원문이 없는 입력, 비 HTTPS/인증정보 포함 원문 URL, 임의 alt 필드, 재조회 결과의 번역·변경을 거절한다. 원문을 실제 출처에서 확보했는지는 수집 작업이 증거로 확인해야 하며 문자열 대조만으로 진위를 판정하지 않는다.

`work/ego-content-refresh-20261014/publish-cms.mjs`, `work/ego-content-refresh/runs/20261017-103057/cms-drafts.mjs`와 과거 `spec`·`payload`는 당시 작업 증거다. 원문 외 문구를 생성하므로 현재 자동화의 등록기로 재사용하지 않는다. 기존 초안을 복구할 때도 원문부터 다시 대조한다.

## 기계 수집 경로 (`POST /api/internal/sns-ingest`)

브라우저 관리자 세션 없이 공식 Instagram·TikTok 게시물을 등록하는 경로다. 전용 비밀 `SNS_INGEST_SECRET`(32자 이상, `CRON_SECRET`과 별개)이 없으면 503으로 꺼진다.

- 입력은 원문뿐이다: `celebritySlug`, `platform`, 게시물마다 `sourceId`·`sourceUrl`·`sourcePublishedAt`·`text`·`images[{url}]`(최대 2). 제목·본문·대체 설명 필드는 받지 않는다(400). 캡션 없는 사진·영상 글의 제목 `@계정`은 서버가 CMS 등록 계정 URL에서 만든다(영상은 2026-12-10부터 — 그 전에는 캡션 없는 영상을 `SOURCE_TEXT_MISSING`으로 받지 않았다).
- 서버가 `buildSourceOnlyLocalizations`로 만들어 초안 저장 → 이미지 저장 → 재조회 결과를 `assertSourceOnlyLocalizations`로 대조하고, 같을 때만 공개한다. 대조·이미지 실패는 비공개 초안으로 남긴다.
- CMS에 등록된 활성 공식 계정 URL과 게시물 URL의 핸들이 같아야 한다. 게시물 URL은 핸들이 들어간 형태(`instagram.com/<계정>/p/<코드>/`, `tiktok.com/@<계정>/video/<ID>`)만 받는다.
- slug는 `<platform>-<sha256(sourceId) 앞 16자>`다. 같은 slug의 공개 글은 `duplicate`, 한 번이라도 공개됐거나 관리자가 만든 글은 `blocked`로 두고 바꾸지 않는다. 이 수집 경로가 만든 미공개 초안도 이전 실행에서 생성됐거나 검수자가 수정했으면 제목·본문·미디어를 덮어쓰지 않는다. 같은 실행의 초기 사진 저장만 machine_revision이 일치할 때 허용한다.
- 활성 공식 계정의 영상 표지(`videoThumbnail`)가 있는 글은 저장·원문 대조를 통과하면 기존 공개 함수로 자동 공개한다(2026-11-16 승인). 영상 표지가 없는 사진 글은 held / PHOTO_REVIEW_REQUIRED 초안으로 남기고 사람이 검수한 뒤 기존 CMS 경로로 공개한다. 글만 있는 게시물도 원문 대조를 통과하면 자동 공개한다. 기존 초안은 재수집으로 덮어쓰지 않으며 별도 원문 대조 후 공개한다.
- 수집 원문(원문 URL·ID·게시 시각·전체 캡션·사진 URL·영상 표지 URL)은 CMS 편집 내용과 별도로 `sns_ingest_source_revisions`에 저장한다. DB가 JSONB 원문의 SHA-256을 계산해 최신 해시와 같으면 `ALREADY_HELD`로 건너뛰고, 다르면 별도 원문 리비전을 추가하고 `SOURCE_UPDATED`로 검수를 기다린다. 바뀐 원문도 검수자의 제목·본문·사진·공지 revision을 덮어쓰지 않는다. 원문이 이전 상태로 돌아온 경우도 새 리비전으로 남긴다.
- 재수집에서는 기존 초안의 사진과 영상 표지를 다시 다운로드·등록·업로드하지 않는다. 바뀐 원문의 사진 URL도 원문 리비전에만 보관하며 검수 전 자동으로 새 미디어를 만들지 않는다. 중단·실패한 초안도 이 보존 규칙을 따른다. 원문 리비전과 해시는 비공개이고 RPC는 service_role 전용이다. `video_thumbnails`의 영상 표지는 원문 본문과 별도 메타데이터이며 양쪽 S3 객체가 ready이고 공지가 공개된 때만 노출한다.
- 이미지는 `cdninstagram.com`·`fbcdn.net`·`tiktokcdn*.com`에서만 리디렉션 없이 받아 WebP로 저장하고 `/api/public/notice-media/<id>`로 공개 글일 때만 보인다.
- HTTP 요청별 서버 실행당 공개 시도 5건 (여러 요청·플랫폼 합산 상한은 아님), 30일 지난 게시물 제외. 인증·입력·등록 출처 검사를 통과해 시작한 실행은 `sns_ingest_runs`, 출처별 마지막 시도·성공·오류는 `sns_ingest_sources`, 글 생성·복구·공개는 `audit_logs`(`notice.sns_ingest.*`)에 남는다.
- 매시 `telegram-alerts` 정비(`maintain_telegram_alerts`)가 24시간 넘게 성공하지 못한 출처를 하루 한 번 `sns_ingest_stale`로 알린다. 한 번도 호출되지 않은 출처는 기록이 없어 알리지 않는다.

## 2026-10-18 경로 조사와 수정

| 경로 | 확인한 동작·조치 |
| --- | --- |
| Instagram provider·최근 활동·사진/영상 패널 | 원문 caption을 전달한다. caption이 없을 때 원문 계정 식별자를 사용한다. 사진/영상 패널의 사진 카드는 caption이 없으면 글 줄을 뺀다(2026-11-07). |
| YouTube uploads | API의 원제 그대로 전달한다. |
| CHZZK community·통합 피드 | 원문 content/text를 그대로 전달한다. 사진만 있는 글에 생성하던 번역 제목을 제거했다. 상세 제목은 플랫폼 식별 라벨을 사용한다. |
| 공식 CMS 사진 추출 | 이미지 alt를 제목으로 사용하던 경로를 공지 제목으로 변경했다. 과거 잘못 저장한 공지 제목·본문은 이 코드 수정만으로 정정되지 않는다. |
| TikTok/YouTube/Instagram 관측 LIVE | 원제가 없을 때 만들던 한국어·영어 문장을 제거했다. 확보된 원문 계정/채널 식별자를 사용한다. |
| CHZZK LIVE | 원제가 없을 때 생성하던 제목을 제거했다. 원문 채널명 또는 채널 ID를 사용한다. |
| 모바일 공용 공지·피드 RPC | 저장된 제목·본문을 읽는다. 웹의 CMS 원문 저장 규칙을 함께 적용하며 원문 응답은 유지한다. 이 저장소에는 네이티브 클라이언트 소스가 없다. |
| 매일 SNS 자동화 | `byus-ego-content-daily`의 ko/en 재작성 지시를 원문 복사·공통 함수 사용·재조회 대조로 교체했다. |
| 주간 LIVE 자동화 | `byus-live`에도 수집한 제목·설명·근거의 번역·재작성 금지를 명시했다. 기존 일정 처리 계약은 유지한다. |
| 홈 공지(`/admin/home-notices`) | kyaa가 쓰는 내부 글이 기본이다. 외부 원문을 옮길 때만 원문 URL·원제·캡션 원문·원문 화면이나 HTML·확보 시각을 `work/home-notice-source-<YYYYMMDD>-<slug>/`에 남기고, `buildSourceOnlyLocalizations` 결과를 그대로 초안 저장한 뒤 `/api/admin/home-notices` 재조회 본문을 `assertSourceOnlyLocalizations`로 대조해 통과한 경우에만 발행한다. 원문을 확보하지 못하면 싣지 않는다. |

기존 LIVE 제목의 160자 저장 제한은 연속된 원문 발췌로 유지한다. 이미 저장된 생성 문구의 범위와 원문 확보 상태는 `work/source-only-content-20261018/`에 별도로 기록한다. 과거 증거 파일을 덮어쓰지 않는다.

인증·입력·미등록 출처 거절은 서버 로그의 `sns_ingest_rejected`에 코드·HTTP 상태만 기록한다. 요청 본문·URL·인증 헤더·비밀값은 기록하지 않는다. 이 거절 로그는 DB 실행 기록과 별개다.

## YouTube Shorts 자동 수집
`/api/internal/youtube-shorts`는 공식 채널 API 원문 제목을 그대로 저장한다.
300자를 넘을 때만 앞에서 연속 발췌한다. 번역·윤문·요약을 저장하지 않는다.
수집 행만 제목을 갱신하고, 수동 등록 행은 보존한다. 재확인에서 사용할 수 없는 영상은
삭제 대신 숨긴다. UUSH API 실검증은 dev 키 접근이 가능한 환경에서 완료해야 한다.

## Instagram 릴스의 숏폼 노출
영상 표지(`video_thumbnails`)가 저장된 공개 Instagram 게시물 공지(`instagram-…` slug, 등록된 공식 계정 수집분)는
`home_shortform`(platform `instagram`)으로 동기화되어 홈·`/shorts`의 숏폼에 섞인다(`20261229000000_home_shortform_instagram.sql`).
제목은 공지의 원문 캡션 발췌 그대로, 시각은 게시물 원본 시각이다. 앱 안 재생기는 없고 카드가 원 게시물(공통 UTM·클릭 측정 적용)을 연다.
저장된 표지를 공개할 수 없는 릴스는 서버가 목록에서 뺀다. 사진 글(표지 없음)은 숏폼이 되지 않는다.

## 화면 언어 검사 — 다른 언어 화면의 한글

한국어가 아닌 화면(12개 언어)에 표식 없는 한글이 보이면 결함이다(FB-1129-I18N-LEAK-LINT, 2026-11-29 사용자 지시 "지침이 아니라 무조건 걸리게").

### 검사 세 가지

| 검사 | 무엇을 보나 | 언제 실패하나 | 도는 곳 |
|---|---|---|---|
| 코드 `scripts/hangul-lint.mjs` | `apps/web` 화면 코드의 한글 문자열(메시지 파일 `apps/web/i18n`·시험 제외) | 허용 목록 밖 새 한글, 허용 개수 초과 | `design-lint.mjs` 안에서: 커밋 훅·게이트 사전 검사·push 게이트·`Fan design system` CI. `pregate` 는 `apps/web/i18n/hangul-lint.test.ts`(모든 화면 소스를 관련 파일로 묶음) |
| 화면 `apps/web/e2e/hangul-screen` | 홈·공지·숏폼·팬페이지·알림·MY·덕질 지갑·케미를 en·ja·zh-Hans·zh-Hant, 390·1440 으로 연 DOM 글자와 `aria-label`·`alt`·`title`·`placeholder` | 표식 없는 한글 1개 이상 | `npx playwright test --config apps/web/e2e/hangul-screen/playwright.config.ts`, `Fan design system` CI |
| 데이터 `scripts/i18n-data-check.sql` | 공개 중인 크리에이터·홈 공지·팬페이지 공지·홈 배너·LIVE·추첨의 영어 행 누락, 영어 칸의 한글, 한국어 행 누락 | 실패시키지 않고 보고한다(읽기 전용) | 감독이 개발 DB 에 `psql -X -v ON_ERROR_STOP=1 -P footer=off -f scripts/i18n-data-check.sql` |

화면 검사는 예시 데이터를 돌려주는 로컬 대역(`fixture-rest.mjs`)과 실제 `next dev` 로 돈다. 비밀 값과 실제 DB 가 필요 없다. 로그인 뒤 화면, 팬페이지의 게시판·인증 탭, 케미의 풀이 결과 화면은 보지 않는다.

### 크리에이터 이름의 언어별 표기

ko·en 이름은 `celebrity_localizations`, 나머지 11개 언어(ja·zh-Hans·zh-Hant·es·id·vi·th·pt·fr·ru·mn)는 `celebrities.display_names`(jsonb, 20270117300100)가 정본이다. 관리자 크리에이터 화면의 '언어별 이름'에서 저장하고(감사 기록 남김, 한글은 DB 가 거부), 비운 언어는 영문 이름으로 보인다. 앱은 `read_celebrity_display_names()` 를 60초마다 읽어(`server/content/creator-name-directory.ts`) 서버 화면과 `app/layout` 이 내려보내는 브라우저 화면의 `creatorName()` 에 쓴다. 읽기에 실패하면 코드 표(`features/fanpage/domain/creator-names.ts`)로 그린다. 빠진 언어 수는 `scripts/i18n-data-check.sql` 의 두 번째 표가 센다.

### 한글을 남겨도 되는 방법

- 코드: ko 이름의 항목(`ko:`, `labelsKo`), `locale === "ko"` 쪽 분기, `if (locale !== "ko") return` 아래, 값 비교·검색에 쓰는 문자열은 자동으로 넘어간다. 원문 데이터 한 줄은 `// hangul-ok: 이유`. 그 밖의 파일은 `scripts/hangul-lint-allow.json` 에 개수와 이유를 적고 **감독 승인**을 받는다. 개수가 줄면 `node scripts/hangul-lint.mjs --tighten` 으로 줄인다.
- 화면: 원문은 `data-original-content` 와 함께 보이는 `data-original-mark`(원문·번역) 또는 번역 버튼이 같은 `data-original-scope` 안에 있어야 한다. 일부러 한글로 적는 자리는 `data-hangul-ok="이유"`.

### 번역 데이터

콘텐츠 언어는 `ko`·`en` 두 칸(`content_locale`)이다. 나머지 11개 언어는 저장 칸이 없고, 화면은 번역 서비스 결과(저장·캐시)나 영어·원문을 보인다. 크리에이터의 ja·th·ru 표기는 `features/fanpage/domain/creator-names.ts` 표가 맡는다.

관리자 화면 제안(미구현): 공지·크리에이터·배너 목록의 각 행에 `영어 없음`·`영어 칸에 한글` 표시를 `i18n-data-check.sql` 과 같은 기준으로 붙이고, 저장할 때 영어 제목에 한글이 있으면 확인을 받는다.
