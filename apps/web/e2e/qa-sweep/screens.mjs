// UI-AUTO-QA-SWEEP-1129 — 훑을 화면·폭·언어와 탐지기 기준값. 화면을 늘리려면 여기에 한 줄 추가한다.

export const SCREENS = [
  { name: "home", path: "/" },
  { name: "groups", path: "/pages/groups" },
  { name: "goods", path: "/benefits" },
  { name: "chemi", path: "/chemi" },
  { name: "fanpage", path: "/c/elina" },
  { name: "my", path: "/my", needsLogin: true },
  { name: "notices", path: "/notices" },
  { name: "rankings", path: "/rankings" },
];

export const WIDTHS = [390, 1440];
export const FONT_WIDTHS = [390, 1024, 1440];
export const LANGS = ["ko", "en"];

// 같은 역할의 글자 크기를 폭마다 비교한다. 화면마다 selector 를 덮어쓸 수 있다.
export const FONT_ROLES = {
  "page-title": "main h1, h1",
  "section-title": "main h2",
  "banner-title": '[class*="anner" i] :is(h1,h2,h3), [class*="hero" i] :is(h1,h2,h3)',
};

// 3D 마스코트·캐릭터 그림 판별(파일 이름·경로 규칙, 대소문자 무시). 새 캐릭터 폴더가 생기면 여기에 추가한다.
export const MASCOT_PATTERNS = [
  "(^|[/_.-])(mascot|mascots|character|characters|kyaa-char|kyaa-3d|char3d)([/_.-]|$)",
  "/images/avatars/star-",
  "/chemi/my-star",
  "/chemi/grow/.*star",
];

export const THRESHOLDS = {
  emptySpacePx: 160,
  ratioDiff: 0.06,
  popoverGapPx: 8,
};
