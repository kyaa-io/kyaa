// QA-SWEEP-UGC-FP-1202 — 12/02 DEV 훑기의 '한글 새어 나옴' 70건(전부 영어 화면의 사용자 작성 내용)을 같은 모양·화면별 개수로 다시 만든다.
// 저장소가 공개라서 DEV 의 닉네임·글 제목 대신 만든 글을 넣는다. marked=false 는 화면 코드에 원문 표식이 없던 때의 마크업이다.
const text = (what, n) => `예시 ${what} ${n}`;

// 8가지 모양. mark 는 지금 화면 코드가 다는 속성이다.
const SHAPES = {
  // 갤러리 공식 게시물 사진의 대체 글
  photoAlt: (n, mark) => `<img src="/banner.png" width="120" height="60" alt="${text("글 사진", n)}"${mark("data-source-text")}>`,
  // 팬페이지 영상 재생 버튼 'Play · 영상 제목'
  playButton: (n, mark) => `<button aria-label="Play · ${text("영상 제목", n)}"${mark("data-source-part", text("영상 제목", n))}>▶</button>`,
  // 글 행 작성자(글자 + title)
  author: (n, mark) => `<span title="${text("작성자", n)}"${mark("data-source-text")}>${text("작성자", n)}</span>`,
  // 쇼츠 카드 링크 이름표 = 영상 제목
  shortLink: (n, mark) => `<a href="#" aria-label="${text("쇼츠 제목", n)}"${mark("data-source-part", text("쇼츠 제목", n))}>▶</a>`,
  // 글 행 제목
  postTitle: (n, mark) => `<a href="#"${mark("data-source-text")}>${text("글 제목", n)}</a>`,
  // 랭킹 닉네임(글자 + title)과 행 버튼 이름표 '#순위 닉네임'
  rankName: (n, mark) => `<span title="${text("닉네임", n)}"${mark("data-source-text")}>${text("닉네임", n)}</span>`,
  rankButton: (n, mark) => `<button aria-label="#2 ${text("닉네임", n)}"${mark("data-source-part", text("닉네임", n))}>+</button>`,
  // 모임 디렉터리 칸 이름
  tileName: (n, mark) => `<span${mark("data-source-text")}>${text("모임 이름", n)}</span>`,
};

const ranking = (short) => ({ rankName: 1, rankButton: 1, photoAlt: 7, shortLink: short });
const fanpage = { author: 2, playButton: 6 };
const groups = { postTitle: 2, author: 2, tileName: 1 };

// [화면, 폭, 모양별 개수] — 합 70
export const UGC_SCREENS = [
  ["home", 390, ranking(3)],
  ["home", 1440, ranking(1)],
  ["rankings", 390, ranking(3)],
  ["rankings", 1440, ranking(1)],
  ["fanpage", 390, fanpage],
  ["fanpage", 1440, fanpage],
  ["groups", 390, groups],
  ["groups", 1440, groups],
];

export function ugcBody(counts, marked) {
  const mark = (name, value = "") => (marked ? ` ${name}="${value}"` : "");
  return Object.entries(counts).map(([shape, count]) => Array.from({ length: count }, (_, i) => `<p>${SHAPES[shape](i + 1, mark)}</p>`).join("")).join("");
}

// 진짜 번역 누락: 원문 표식이 있는 화면에서도 고정 문구의 한글은 모두 잡아야 한다. 한 줄이 1건이다.
export const MISSED_TRANSLATIONS = [
  `<button aria-label="재생 · 예시 영상" data-source-part="예시 영상">▶</button>`,
  `<button aria-label="2위 예시 닉네임" data-source-part="예시 닉네임">+</button>`,
  `<span data-source-part="예시 작성자">예시 작성자 · 아티스트</span>`,
  `<h2>인기 글</h2><a href="#" data-source-text="">예시 글 제목</a>`,
  `<button>더 보기</button>`,
  `<img src="/banner.png" width="120" height="60" alt="팬 게시물 사진">`,
  // 조각이 비었거나 문자열에 없으면 아무것도 지우지 않는다
  `<button aria-label="공유하기" data-source-part="">↗</button>`,
  `<a href="#" aria-label="전체 보기" data-source-part="예시 다른 제목">→</a>`,
  // data-source-part 는 그 요소 자신에게만 — 안쪽 요소의 글은 그대로 검사
  `<div data-source-part="예시 순위표"><span>순위표</span></div>`,
  // 원문 조각과 같은 글이 고정 문구에도 있으면 한 번만 지우므로 남는다
  `<button aria-label="저장 · 저장" data-source-part="저장">★</button>`,
];
