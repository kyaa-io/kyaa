# 화면 린트 (ds-runtime-lint)

`scripts/design-lint.mjs`는 코드 문자열을 본다. 화면 린트는 **실제로 렌더된 화면의 계산된 스타일**을 읽어 `DESIGN.md` `# 현재 기준`과 어긋난 값을 찾는다.
토큰 값(간격·반경·글자·색·그림자)은 화면이 쓰는 `:root`에서 읽으므로 `globals.css`가 바뀌면 기준도 같이 바뀐다.

## 실행

```
node scripts/ds-runtime-lint.mjs --base-url https://dev.kyaa.io            # DEV 20개 화면 × 390·1440
node scripts/ds-runtime-lint.mjs --base-url http://localhost:3000 --changed-from <기준 sha> --report-json out.json
node scripts/ds-runtime-lint.mjs --screens home,groups --report-md out.md
node scripts/ds-runtime-lint.mjs --update-baseline                          # 지금 위반을 기준선으로 저장(실행한 화면만)
node scripts/ds-runtime-lint.mjs --list-screens
```

종료 코드 0 통과 · 1 기준선보다 새로 늘어난 위반 · 2 도구 오류(열린 화면 0개 등). `--warn-only`는 새 위반이 있어도 0으로 끝낸다.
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

글자·반경·색·그림자: RT1 글자 크기(1절 표) · RT2 굵기(400·700·800, `FanDisplay` 안은 300·600 허용) · RT3 행간(1·1.2·1.4·1.5 또는 18·20·22px, `normal` 포함) · RT5 반경(`--radius-*`, 알약·원 제외) · RT6 색(`--color-*` 팔레트, 폐기 토큰 제외) · RT7 회색 채움 면 · RT8 그림자·blur(`--shadow-overlay`, 번짐 없는 1px 고리, `MediaFill` 흐린 복사본 제외).

보지 않는 것: `data-art` 소품(`FanPrint`), 키보드 초점 때만 보이는 건너뛰기 링크, 칠하지 않은 상자의 반경, 절대 위치 요소의 auto 마진.

## 기준선

`scripts/ds-runtime-lint-baseline.json`은 DEV 전체 실행 결과다(`keys` = 화면·폭·규칙·요소·속성·값별 개수, `consensus` = RC1의 전체 화면 합의).
기준선에 있는 위반은 집계만 하고, **없던 키나 개수가 두 배·8개 넘게 늘어난 키**만 새 위반이다(탭 칩·카드 수가 데이터에 따라 달라지므로). 일부 화면만 돌릴 때도 RC1은 저장된 합의와 견준다.
기준선은 줄어든 숫자만 커밋한다. 위반을 고쳤으면 DEV에 반영된 뒤 `--update-baseline`으로 낮추고, 의도한 새 값이면 이유를 작업 보고에 적는다.

## 못 잡는 것

클릭해야 열리는 시트·모달, 데이터가 없는 빈 상태, 로그인 뒤 화면(`--storage-state` 없이), 390·1440 밖의 폭, 사진 안의 모양, 그림 자체의 색.
