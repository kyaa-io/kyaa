# UI 규격 자동 계측 점검 (spec-audit)

DEV 의 모든 공개·회원 화면을 실제로 열어 **계산된 스타일**을 재고 DESIGN.md 규격 밖인 것을 표로 낸다. 고치지 않고 목록·증거(캡처)만 남긴다. 코드 검사(UI-SPEC-LINT)와 겹치지 않게 렌더된 화면만 잰다. 8개 주요 화면을 훑는 `e2e/qa-sweep`(탐지기 8개)과는 별개다.

## 실행

```bash
# DEV 대상(읽기 전용: 이동·스크롤만, 클릭·입력·전송 없음. 운영 kyaa.io 는 열지 않는다)
node apps/web/e2e/spec-audit/audit.mjs --base https://dev.kyaa.io --out <폴더> \
  --storage "$(python3 ~/.local/share/kyaa-t3/hooks/devstate.py path)" --prev <지난 spec-audit.json>
node apps/web/e2e/spec-audit/self-test.mjs      # 측정 규칙 시험(서버·DB 불필요)
node --test apps/web/e2e/spec-audit/unit-test.mjs   # 경로 수집·늘어난 위반 비교 시험
```

옵션: `--widths 390,1440` `--states guest,member` `--jobs 3` `--routes <정규식>` `--no-capture` `--captures-per-page 3` `--max-captures 400`. 종료 코드: 0 늘어난 위반 없음(첫 회차 포함) · 1 늘어난 위반 있음 · 2 실행 실패.

브라우저는 Playwright 가 받아 둔 **chrome-headless-shell** 만 쓴다(`browser.mjs`, 없으면 실패. 시스템 Chrome 은 쓰지 않는다). 화면 390×844·1440×900, 비회원·회원(`--storage` 가 없으면 회원은 건너뜀).

## 경로 목록 (자동)

`apps/web/app` 의 `page.*` 파일에서 경로 패턴을 모은다(`routes.mjs`). 라우트 그룹 `(x)` 는 주소에서 빼고 `@slot`·가로채기 `(.)` 는 제외한다. **새 page 가 생기면 설정을 고치지 않아도 다음 실행에 들어온다.**

- 제외 목록·시드: `route-config.json`. 관리자(`/admin`)·운영자 콘솔·토큰/콜백 화면은 제외하고 이유를 적는다.
- 동적 경로(`[slug]` 등)는 ① `seeds` ② 같은 첫 경로 조각의 이미 풀린 파라미터(`/c/[slug]` → `/c/[slug]/brands`) ③ 1단계에서 본 DEV 링크 중 패턴에 맞는 첫 번째 순서로 DEV 의 실제 값을 채운다. 값을 못 찾으면 결과의 `routes.json` 에 `unresolved` 로 남는다.
- 한 회차의 목록은 `<out>/routes.json`(패턴·상태·실제 경로·제외 이유)이다.

## 규칙 (`measure.js`, 기준값은 `spec.mjs`)

| 규칙 | 무엇을 잡나 |
|---|---|
| font-size | 직접 글자가 있는 요소의 계산된 크기가 DESIGN.md 1절 위계(11·12·13·14·15·16·18·20·24·26·32) 밖. 제목·히어로여도 목록 밖이면 위반(연속 허용 없음) |
| icon-gap | 아이콘(svg·`[data-icon]`·아이콘 파일/이름의 img)과 같은 줄 옆 글자 사이 간격이 4px 단위 목록(4~24) 밖. 붙음(0px) 포함 |
| icon-gap-mixed | 같은 컴포넌트(부모·아이콘 클래스 서명이 같음) 안에서 아이콘 간격이 서로 다름 |
| icon-align | 아이콘과 옆 글자의 세로 중심이 2px 이상 어긋남. 아이콘은 태그가 아니라 역할로 정한다: 변 40 이하의 svg · `[data-icon]` · 아이콘 img · **장식 img(alt 없음·aria-hidden, 거의 정사각)** · **장식 배경 그림 칸(글자·자식 없는 span/i/div 에 aria-hidden 또는 role=img, background-image·mask-image)** — 같은 크기·같은 장식 역할이면 태그와 관계없이 같은 판정이다(아바타·프로필·휘장·썸네일 이름은 뺀다). 장식 img·배경 칸은 세로 중심만 재고 간격(icon-gap)은 재지 않는다(12/27 넓은 시험에서 간격까지 재면 코인 알약 등 새 위반 14건이 늘어, 확대는 따로 판단). 옆 글이 한 줄이면 그 줄 가운데와 비교한다. **옆 글이 여러 줄(또는 번호+제목처럼 여러 글 요소 묶음)이면 첫 줄 가운데와 묶음 전체 가운데 둘 다 비교해 한쪽에 맞으면 통과**(둘 다 2px 이상 어긋나면 위반, 요약에 '여러 줄' 표시). 묶음에는 제목 아래 글 없는 줄(진행 막대 줄)도 더한다(12/28 덕질 미션 줄: 동그라미는 제목+막대 두 줄 가운데). 그림 자식(svg·img·picture·video·canvas, aria-hidden·role=img 칸, 그림이 든 상자)은 줄이 아니라 더하지 않는다. 아이콘이 첫 줄과 세로로 절반 넘게 겹치지 않으면 같은 줄이 아니라고 보고 재지 않는다 |
| touch-target | 눌리는 요소의 실제 눌리는 크기가 44×44 미만. 보이는 크기가 작아도 `::after` 로 늘린 영역은 `elementFromPoint` 로 재서 인정한다. 문장 속 글자 링크는 면제. 화면 전체를 덮는 고정 층(숏폼 뷰어·전체 화면 안내) 아래에 가려진 요소는 사람이 볼 수 없어 잰 대상이 아니다(작은 고정 줄이 가린 것은 계속 잡는다. 잰 요소도 그 층 안에 있으면 같은 층 안 겹침이라 계속 잡는다) |
| h-overflow | 페이지·요소가 화면 폭 밖으로 나감(overflow 가 잘라 주는 캐러셀·접힌 패널 제외) |
| text-clipped | overflow hidden 인데 글자가 잘림(말줄임·line-clamp 는 의도로 보고 제외) |
| overlap-ui / overlap-text | 눌리는 요소끼리 · 글자 줄끼리 겹침. 고정·sticky 층, 일부러 얹은(absolute) 요소, overflow 로 잘린 부분은 제외 |
| role-mismatch | 같은 역할 부품(`FanAction` 변형별 · `FanSurface` · `FanHeading` · `FanSectionHeader`)끼리 높이·패딩·반경·글자·간격이 한 화면 안에서 서로 다름 |

**같은 역할 비교에서 빼는 것**(모두 `self-test.mjs` 에 잡아야 할 것·안 잡아야 할 것이 있다): ① `spec.mjs` 의 `roleMismatchExempt` 영역(랭킹 행 펼침 · 방문 통계 동의 바 · 숏폼 뷰어 — 각각 DESIGN.md 근거가 이유 칸에 있다). `self: true` 항목은 그 요소 자신만 뺀다(홈 배너 머리의 아래 8: 안의 전체 이벤트 링크는 그대로 비교) ② 칸 전체가 눌리는 카드·행으로 쓴 `text` 변형(안에 블록 상자가 있음) ③ `aria-current` 항목(지금 보는 곳 표시는 굵기가 다른 것이 의도) ④ 구역 머리는 안에 행동(링크·버튼)·설명 글이 있는지로 따로 묶어 높이를 비교한다. 글자 크기 위계에서는 `fontSizeExempt`(FanPrint 인쇄 소품, 폭에 비례하는 장식)를 뺀다. 아이콘 간격은 면·테두리가 있는 칩 안의 그림이면 칩 가장자리에서 잰다.

같은 규칙·같은 부품(CSS 모듈 해시를 뗀 클래스 서명. 운영 빌드 `kT9xQ2_text` 와 개발 서버 `fan-action-module__7c4_9W__text` 둘 다 뗀다 — 로컬 앱으로 잰 값이 DEV 와 같은 서명이 된다)이 한 화면에서 반복되면 위반 **한 건**이고 반복 수는 `인스턴스`로 센다. `font-size: 0` 으로 숨긴 글자와 1px 로 접은 sr-only 글자는 화면에 없으므로 재지 않는다.

## 결과

`<out>/spec-audit.md`(규칙별·화면별 위반표, 많은 순) · `spec-audit.json` · `diff.json`(지난 회차 대비) · `routes.json` · `captures/`(위반 요소를 빨간 선으로 표시해 잘라 붙임). 회원 상태 캡처는 머리의 계정 영역·아바타·닉네임·잔액을 가리고(`maskMember`), `/my`·`/settings`·`/notifications`·`/onboarding` 은 글자와 그림을 모두 흐리게 만든 뒤 찍는다(위치·모양만 보인다).

## 정기 실행 (하네스)

`tools/spec-audit/nightly.sh` 를 LaunchAgent `io.kyaa.spec-audit` 이 매일 03:20 에 돈다(DEV 전용, 120분 제한, 14일 지난 결과 폴더 정리). 결과는 하네스 `board/spec-audit/<날짜>/`, 요약은 `latest.json`, 다음 회차의 비교 기준은 `prev.txt` 다. `board/assist/spec_audit_flag.py` 가 a1-extra 에서 `latest.json` 을 읽어 **지난 회차보다 늘어난 (화면·규칙)이 있을 때만** `SPEC_AUDIT_INCREASED`, 실행이 깨졌거나 06:00 까지 결과가 없으면 `SPEC_AUDIT_BROKEN` 을 낸다. 첫 회차는 기준선이라 깃발이 없다. 설치는 감독이 `staging/UI-SPEC-AUDIT-1214` 로 한다.

## 한계

- DEV 의 데이터 상태에 따라 보이는 화면이 달라진다(목록이 비면 그 줄의 위반도 없다). 값을 못 찾은 동적 화면은 `unresolved`.
- 로그인 상태 파일은 시험 계정 하나다. 권한이 다른 화면(운영자·크리에이터 전용)은 리다이렉트되어 `건너뜀`으로 남는다.
- 아이콘↔글자 규칙은 같은 줄·인접 형제 관계만 본다. 글자 없는 아이콘 버튼은 touch-target 만 본다.
- 회원 상태는 재기 전에 세션 확인 응답(`/api/auth/cognito/session`)이 끝나기를 기다린다(`session-watch.mjs`). 앱은 이 응답이 4초 넘게 늦으면 끝날 때까지 회원을 비회원으로 그린다. 200 이 아니거나 머리가 비회원이면 두 번 다시 열어 보고 그래도 같으면 건너뜀으로 남기며, 4초를 넘긴 화면은 결과 `sessionSlow`, 다시 연 화면은 `sessionRetries` 에 남는다.
- 회원이 /login·/onboarding/profile 처럼 로그인 화면을 열면 앱이 load 뒤에 홈으로 보낸다. 처음 연 직후·화면이 가라앉은 뒤·잰 직후에 주소를 세 번 확인해서 달라졌으면 '다른 화면으로 이동'으로 건너뛴다(홈 결과를 그 화면 것으로 남기지 않는다).
- 클릭해야 열리는 메뉴·시트·모달 안은 보지 않는다(읽기 전용 원칙).
- 거짓 양성은 `spec.mjs`(기준값)나 `measure.js`(제외 조건)에서 고치고 `self-test.mjs` 에 잡아야 할 것·안 잡아야 할 것을 함께 넣는다.
