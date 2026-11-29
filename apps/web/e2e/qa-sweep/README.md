# UI 자동 훑기 (qa-sweep)

사용자보다 먼저 화면 문제를 기계로 찾는 검사다. 주요 화면 8개(홈·모임·굿즈·케미 입구·팬페이지·MY·공지·랭킹) × 폭 390·1440(글자 크기는 1024 포함) × 언어 ko·en 을 Playwright 로 열어 탐지기 8개를 돌리고 표로 낸다.

## 실행

```bash
# 실제 화면 훑기(DEV 또는 로컬 앱). 결과: <out>/sweep.md · sweep.json · captures/
node apps/web/e2e/qa-sweep/run.mjs --base https://dev.kyaa.io --out <폴더>
# 로그인 화면까지: --storage "$(python3 ~/.local/share/kyaa-t3/hooks/devstate.py path)" --login-all
# 탐지기 시험(서버·DB 불필요, 시험 화면 14건)
node apps/web/e2e/qa-sweep/self-test.mjs
# 현재 DEV 에서 잡히는지 시험(실제 DEV 화면을 이 탭 안에서만 변형 — 서버·데이터는 건드리지 않음)
node apps/web/e2e/qa-sweep/dev-proof.mjs --base https://dev.kyaa.io --out <폴더>
```

`run.mjs` 종료 코드: 0 새 오류 없음 · 1 새 오류 있음 · 2 실행 실패. 경고는 `--strict` 일 때만 실패다. 옵션: `--screens home,chemi` `--widths 390,1440` `--langs ko,en` `--detectors dup-content,popover` `--jobs 3` `--no-capture`.

## 탐지기

| 탐지기 | 무엇을 잡나 | 기준 |
|---|---|---|
| dup-content | 한 화면 높이 안에 같은 이미지 src(error)·그림 파일은 다른데 대체 글이 같은 이미지(error, 같은 캠페인의 가로·세로 배너)·같은 링크+같은 글(warn)·같은 제목(warn) 2곳 이상 | 100×60 이상 이미지, 대체 글은 20자 이상, 머리·푸터·내비 링크 제외 |
| media-ratio | 늘어진 이미지(object-fit fill 인데 원본 비율과 6% 넘게 다름), 배경 100% 100% 늘임, 소재 가장자리 픽셀 줄이 반복되는 늘이기 흔적 | 가장자리 줄 차이 0.8/255 미만이 8px·2% 이상 이어짐, 줄 안 결이 있는 것만 |
| cards-touch | 테두리·그림자·바탕이 있고 네 모서리 6px+ 둥근 형제 카드 사이 간격 0 | 간격 ≤0.5px |
| popover | 열린 메뉴·팝오버가 트리거에서 8.5px 넘게 떨어짐·트리거 50%+ 가림·좌우로 잘림 | aria-haspopup·aria-expanded 트리거를 눌러 확인. 모달·시트는 제외 |
| hangul-leak | ko 가 아닌 언어에서 `data-original-content` 밖 DOM 글자·alt·aria-label·placeholder·title·문서 제목의 한글 | '한국어' 언어 이름만 허용 |
| empty-space | 칸 안 세로 빈 공간 160px 초과, 1024+ 에서 2단 중 한쪽이 비어 있음 | 큰 사진·영상이 칸의 절반 이상이면 연출로 봐 제외 |
| mascot-count | 장식 캐릭터 그림이 한 화면(뷰포트 높이)에 2개 이상 | `screens.mjs` 의 `MASCOT_PATTERNS`(파일 이름·경로 규칙) |
| font-jitter | 같은 역할 글자 크기가 390·1024·1440 에서 서로 다름(값 3개 모두 다를 때) | `FONT_ROLES` 의 selector |

한글 탐지기는 FB-1129-I18N-LEAK-LINT 의 화면 검사와 같은 규칙(표식 `data-original-content`)을 쓴다. 그 작업의 코드가 나오면 `browser.js` 의 `hangulLeaks` 를 그쪽 것으로 바꿔 중복을 없앤다.

## 오탐 관리

오탐은 `known-false-positives.json` 에 `{ detector, screen?, lang?, width?, keyIncludes, reason }` 로 적는다. 결과표에서는 '오탐' 절에 따로 나오고 새 문제로 세지 않는다. 이유 없이 넣지 않는다.

## 새 화면·역할 추가

`screens.mjs` 의 `SCREENS`(경로), `FONT_ROLES`(글자 역할), `MASCOT_PATTERNS`(캐릭터 파일 규칙)에 한 줄 추가한다. 탐지기를 바꾸면 `self-test.mjs` 에 잡아야 할 화면과 안 잡아야 할 화면을 함께 넣는다.

## 한계

- 로그인 화면은 `--storage` 가 없으면 건너뛴다(표의 '건너뜀').
- 팝오버는 ARIA 로 표시된 트리거만 누른다. 표시 없는 맞춤 팝업은 못 본다.
- 가장자리 늘이기는 줄 안에 결이 있는 소재만 본다(부드러운 그라데이션 소재는 못 잡는다).
- 캐릭터 판별은 파일 이름 규칙이라 새 폴더 이름은 `MASCOT_PATTERNS` 에 넣어야 한다.
