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
