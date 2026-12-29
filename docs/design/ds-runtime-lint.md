# 화면 린트 (ds-runtime-lint)

`scripts/design-lint.mjs`는 코드 문자열을 본다. 화면 린트는 **실제로 렌더된 화면의 계산된 스타일**을 읽어 `DESIGN.md` `# 현재 기준`과 어긋난 값을 찾는다.
토큰 값(간격·반경·글자·색·그림자)은 화면이 쓰는 `:root`에서 읽으므로 `globals.css`가 바뀌면 기준도 같이 바뀐다.

## 실행

```
node scripts/ds-runtime-lint.mjs --base-url https://dev.kyaa.io            # DEV 22개 화면(세션 화면은 --storage-state 가 있을 때만) × 390·1440
node scripts/ds-runtime-lint.mjs --base-url http://localhost:3000 --changed-from <기준 sha> --report-json out.json
node scripts/ds-runtime-lint.mjs --screens home,groups --report-md out.md
node scripts/ds-runtime-lint.mjs --update-baseline                          # 기준선을 낮춘다(줄거나 사라진 키만. 올릴 키가 있으면 올리지 않고 실패)
node scripts/ds-runtime-lint.mjs --list-screens
node scripts/ds-runtime-lint.mjs --check-config [--changed-from <sha>]       # 브라우저 없이 화면 목록을 코드와 대조하고, 바뀐 파일이 여는 화면을 보인다
node scripts/ds-runtime-lint.mjs --screens chemi-growth-session --storage-state <DEV 세션 파일> --require-session   # 로그인 필수 화면
node scripts/ds-runtime-lint.mjs --shots-dir <폴더>                          # 잰 화면의 스크린샷을 <화면>-<폭>.png 로 저장
```

종료 코드 0 통과 · 1 기준선보다 새로 늘어난 위반 또는 아래 "실패로 세는 것" · 2 도구 오류(측정한 화면 0개 등). `--warn-only`는 새 위반이 있어도 0으로 끝낸다.
화면 목록과 화면별 코드 경로는 `scripts/ds-runtime-screens.json`. `--changed-from`은 바뀐 파일이 닿는 화면만 연다(공통 파일이 바뀌면 전체).
로그인한 화면은 `--storage-state <playwright storageState.json>`.

## 규칙

간격·배치(1순위)

| 규칙 | 잡는 것 | 기준 |
|---|---|---|
| RC2 | 같은 줄기의 구역·카드 사이 간격이 서로 다름 | 한 줄기 안에서 같은 값, 레이아웃 간격은 16·24·32·40·48·64 |
| RC3 | 같은 줄기의 구역 왼쪽·오른쪽 끝선 어긋남 | 2px 이하(2절) |
| RC4 | 격자의 가로·세로 간격이 다름 | 같은 값 |
| RC5 | 구역 제목 아래 간격 | `--fan-section-head-gap` 12(압축 8) |
| RC1 | 같은 역할 부품(카드·구역 제목·제목·버튼·탭·글 행·배지·틀·헤더)의 값이 다른 화면과 다름 | 같은 폭에서 전체 화면의 최빈값 |
| RT4 | padding·margin·gap이 격자 밖 | `--space-*`(28 제외). 8px 미만 안쪽 간격은 보조 표 |
| RT9 | 세로 간격 64 초과 | 2절 |
| RC6 | 화면이 가로로 넘침 | — |

구역 줄기(RC2·RC3)는 `main`에서 내려가며 찾은, 세로로 쌓인 자식이 셋 이상인 첫 칸이다. 머리(`<header>`, `role="banner"`, `data-fan-site-header`, `data-fan-page-header`)는 바깥 줄기의 한 구역으로는 센다. 자식이 가장 많은 칸이 머리라서 머리 안으로 내려가게 되는 화면은 줄기 없음으로 보고 RC2·RC3 줄기 비교를 하지 않는다(다른 칸을 대신 고르지 않는다). 머리 안 이름·수치·버튼 줄의 4·8px 간격은 구역 간격이 아니다. 머리 안의 격자 밖 값(RT4 등)은 그대로 잡는다.

글자·반경·색·그림자: RT1 글자 크기(1절 표) · RT2 굵기(400·700·800, `FanDisplay` 안은 300·600 허용) · RT3 행간(1·1.2·1.4·1.5 또는 18·20·22px, `normal` 포함) · RT5 반경(`--radius-*`, 알약·원 제외) · RT6 색(`--color-*` 팔레트, 폐기 토큰 제외) · RT7 회색 채움 면 · RT8 그림자·blur(`--shadow-overlay`, 번짐 없는 1px 고리, `MediaFill` 흐린 복사본 제외).

보지 않는 것: `data-art` 소품(`FanPrint`), 키보드 초점 때만 보이는 건너뛰기 링크, 칠하지 않은 상자의 반경, 절대 위치 요소의 auto 마진.

## 기준선

`scripts/ds-runtime-lint-baseline.json`은 DEV 전체 실행 결과다(`keys` = 화면·폭·규칙·요소·속성·값별 개수, `consensus` = RC1의 전체 화면 합의).
기준선에 있는 위반은 집계만 하고, **없던 키나 개수가 두 배·8개 넘게 늘어난 키**만 새 위반이다(탭 칩·카드 수가 데이터에 따라 달라지므로). 일부 화면만 돌릴 때도 RC1은 저장된 합의와 견준다.
기준선은 줄어든 숫자만 커밋한다. 위반을 고쳤으면 DEV에 반영된 뒤 `--update-baseline`으로 낮추고, 의도한 새 값이면 이유를 작업 보고에 적는다.

## 못 잡는 것

클릭해야 열리는 시트·모달, 데이터가 없는 빈 상태, 로그인 뒤 화면(`--storage-state` 없이), 390·1440 밖의 폭, 사진 안의 모양, 그림 자체의 색.

## 실패로 세는 것 (2026-12-06, CHEMI-GROW-W3-LINT-1206)

값이 기준선 안이어도 아래는 실패(종료 코드 1)다. 화면을 잰 것이 아닌데 통과로 보이는 일을 막는다.

| 종류 | 뜻 |
|---|---|
| `missing-path` | 화면 목록의 `sources`·`shared` 경로에 해당하는 파일이 없다(폴더를 옮겼거나 오타). 어떤 화면도 열기 전에 실패 |
| `not-opened` | `strict` 화면이 정해진 폭에서 열리지 않았다(404·시간 초과). 성장 탭은 항상 390·1440 둘 다 |
| `zero-measure` | 화면을 열었는데 잰 요소가 0개다 |
| `expect-missing` | 그 화면에만 있는 고유 요소(`expect`)가 안 떴거나 `expectText` 글이 없다. 성장 탭은 방 안의 미니 최애 1개와 앨범 6칸 |
| `auth-bypass` | 로그인 화면으로 넘어갔다. 그 화면의 값을 로그인 화면에서 재지 않는다(`auth: "session"` 으로 분리) |
| `session-missing` | 세션 화면을 직접 골랐거나 `--require-session` 인데 `--storage-state` 가 없다 |

세션이 필요한 화면(`auth: "session"`)은 `--storage-state` 가 없으면 열지 않고 "세션이 필요해 열지 않은 화면(미검증)"으로 남긴다. DEV 전용 세션(하네스 `kyaa-t3 local-login` 또는 DEV 로그인 상태 파일)으로 따로 연다.
화면 목록 항목의 선택 필드: `widths`(화면이 정한 폭, 실행 옵션으로 줄이지 못함) · `strict` · `expect`(`selector`·`min`·`label`) · `expectText`(정규식) · `auth`.

## 기준선은 낮추기만 한다

- `--update-baseline`(화면 린트·`design-lint.mjs` 모두)은 기준선보다 줄거나 사라진 키만 반영한다. 늘거나 새로 생긴 키가 있으면 파일을 쓰지 않고 실패한다.
- 처음 한 번의 동결만 예외다: 화면 린트의 `--seed-screen <id>`(기준선에 그 화면 키가 하나도 없을 때), design-lint 의 `--seed-rule <규칙>`(기준선에 그 규칙이 아직 없을 때). 기준선에는 `seeded` 로 어디서 잰 값인지 남는다.
- CI 의 `scripts/baseline-freeze.mjs` 가 기준 커밋과 견줘 두 기준선이 올라갔는지 본다. 같은 키가 다른 파일로 옮겨 간 것은 총합이 같아 통과하고, 기준 커밋에 없던 규칙·화면의 처음 동결만 예외다.
- 기존 부채는 파일별(design-lint) · 화면·폭별(화면 린트) 키로 동결되어 있다. 한 건이라도 더 생기면 새 위반이다.

## 어디서 무엇을 돌리나

| 단계 | 명령 | 브라우저 |
|---|---|---|
| 로컬 커밋 전 · CI | `npm run lint:design` (= `design-lint` → `baseline-freeze` → `ds-runtime-lint --check-config`). CI 는 같은 명령을 단계로 나눠 돌린다 | 없음 |
| 화면이 바뀐 변경 | `node scripts/ds-runtime-lint.mjs --base-url <로컬 앱 또는 DEV> --changed-from <기준 sha>` — 바뀐 파일이 닿는 화면만 연다(공통 파일이면 전체). 성장 탭 소스(`app/chemi/growth/`·`features/chemi/ui/`·`public/chemi/grow/`)는 두 폭을 모두 연다 | 있음 |
| 로그인 필수 상태 | 위 명령에 DEV 전용 세션 `--storage-state` 와 `--require-session` | 있음 |
