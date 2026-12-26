// UI-SPEC-AUDIT-1214 — 점검 기준값. 값의 원본은 DESIGN.md `# 현재 기준`이다(1절 글자 위계표, 2절 간격, 3절 반경, `--min-target` 44).
// 기준이 바뀌면 이 파일만 고친다.
export const SPEC = {
  // 1절 위계표의 크기: 11 태그sm · 12 배지·메타 · 13 메타·라벨·탭(390) · 14 버튼·칩·메뉴 · 15 primary 버튼·탭(768+) · 16 본문·항목 ·
  // 18 구역 제목 h2·h3 · 20 캘린더 월 · 24 숫자 lg · 26 h1 · 32 숫자 xl(768+). 목록 밖은 태그·클래스(h1·h2·hero)와 관계없이 모두 위반이다 —
  // `# 현재 기준`에 '히어로 제목 연속 허용'은 없다(R2 판정 SPEC-AUDIT-FONT-HERO-RANGE). 의도한 예외가 생기면 DESIGN.md 근거와 함께 여기에 선택자로만 추가한다.
  allowedFontSizes: [11, 12, 13, 14, 15, 16, 18, 20, 24, 26, 32],
  // 2절: 아이콘↔글자 4(버튼 안은 8). 4px 단위 목록 4~24. 0(붙음)은 목록 밖이다.
  iconGapAllowed: [4, 8, 12, 16, 20, 24],
  iconAlignPx: 2,
  minTarget: 44,
  // 의도된 예외 영역(선택자 + DESIGN.md 근거). 여기에 든 요소는 해당 규칙에서 뺀다. 근거 없이 추가하지 않는다.
  // roleMismatchExempt: 같은 역할 부품끼리 크기·간격 비교에서 뺀다.
  roleMismatchExempt: [
    { selector: "[data-rank-panel]", why: "랭킹 행 펼침의 SNS 팔로워 링크는 값 칸(13px)을 따른다(rank-row-panel.module.css 주석, 12/25 FIX-SPEC-AUDIT-1225-INCREASE)" },
    { selector: "[data-analytics-consent-bar], [data-analytics-consent-reserve]", why: "방문 통계 동의 바: 버튼 가로 여백 4px 로 좁힌 한 줄 바(DESIGN.md 방문 통계 동의 바, FB-1203-GA-CONSENT-COMPACT). 선택 전에는 모든 화면 위에 같은 모양으로 얹힌다" },
    { selector: 'section[aria-labelledby="live-heading"] > [data-fan-section-header]', self: true, why: "홈 배너 위 머리(Kyaa. 제목·슬로건·전체 이벤트)는 머리 줄 아래 8px(DESIGN.md 현재 기준 홈 절, 대표 제보 194739). 머리 요소 자신의 아래 여백만 빼고 안의 전체 이벤트 링크는 그대로 비교한다" },
    { selector: "[data-shorts-viewer]", why: "숏폼 뷰어 안 컨트롤은 44 원형(반경 22 `--radius-shortform-control`) 전용 모양이다(DESIGN.md 3절 승인 예외 + `ShortsFeed` 부품 행)" },
  ],
  // fontSizeExempt: 글자 크기 위계 검사에서 뺀다.
  fontSizeExempt: [
    { selector: "[data-fan-print]", why: "FanPrint 인쇄 소품(응모권·기프트카드·도장)은 aria-hidden 장식 그림이고 크기가 소품 폭에 비례한다(DESIGN.md 7-2 디스플레이·인쇄 소품 규칙, 3절 폭 비례 승인 예외)" },
    { selector: "[data-calendar-month-art]", why: "달력 머리의 월 그림(`CalendarMonthArt`, 큰 월 숫자 + 월 이름 레터링)은 aria-hidden 장식 그림이고 읽는 글은 따로 있다(DESIGN.md 1절 '홍보 화면 글자 예외', 감독 12/26 T2 그림 역할 화면)" },
    { selector: "[data-display-art]", why: "화면·부분 자체가 그림 역할인 곳: 패스포트 발급 그림 위 글자(폭 비례 cqw), 외부용 랜딩 3화면(/pages/us-fanmeetings·partners·creator-onboarding, 공통 us-fanmeetings-page.module.css)과 kyaa wave 초대장(/connect/kyaa-wave, byus-day-screen). 앱 위계가 아닌 홍보·포스터 글자 크기를 쓴다(DESIGN.md 1절 '홍보 화면 글자 예외', 감독 12/26 T1·T2). 머리는 그대로 잰다" },
  ],
  // 캡처 가림(회원 상태): 머리의 계정 영역·아바타·닉네임·잔액. 개인 화면(privateRoutes)은 글자·그림 전부 가린다.
  // 사람 이름 자리는 비회원 캡처에서도 가린다(공개 글 작성자 닉네임).
  personSelectors: ['[class*="author" i]', '[class*="nickname" i]', '[class*="writer" i]', '[class*="username" i]', '[class*="handle" i]', "[data-source-text]", "[data-user-content]"],
  maskSelectors: ["header *", '[class*="avatar" i]', '[class*="profile" i]', '[class*="balance" i]', '[class*="mileage" i]', "[data-member-private]"],
  maskImageSelectors: ["header img", '[class*="avatar" i] img', 'img[class*="avatar" i]', '[class*="profile" i] img'],
};

export const RULE_LABELS = {
  "font-size": "글자 크기가 위계 밖",
  "icon-gap": "아이콘-글자 간격",
  "icon-gap-mixed": "같은 컴포넌트 아이콘 간격 불일치",
  "icon-align": "아이콘-글자 세로 중심",
  "touch-target": "누르는 영역 < 44×44",
  "h-overflow": "가로 넘침",
  "text-clipped": "글자 잘림",
  "overlap-ui": "눌리는 요소 겹침",
  "overlap-text": "글자 겹침",
  "role-mismatch": "같은 역할 부품 불일치",
};
