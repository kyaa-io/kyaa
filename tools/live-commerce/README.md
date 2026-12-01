# 라이브커머스 방송 수집기

크리에이터의 라이브커머스 방송 일정을 읽어 `POST /api/internal/live-commerce`로 보냅니다. 서버는 방송 하나를 팬페이지 캘린더 일정(`celebrity_schedules`) 하나로 저장합니다.

## 무엇을 읽나

| 곳 | 방식 | 기본 | 이유 |
|---|---|---|---|
| Clickmate | 로그인 없이 읽히는 방송 JSON(문서 없는 API) | 켬 | robots 차단 없음. 약관의 자동 수집 조항은 찾지 못함(미확인) |
| 카카오 쇼핑라이브 | 편성표 JSON(문서 없는 API), 15일을 5일씩 3번 | 켬 (감독 기본값 2026-12-01) | robots는 허용. 카카오 약관은 안내하지 않은 접근을 금지하는 해석이 가능하므로, 문제가 되면 `kakao.enabled: false`로 끔 |
| 네이버 쇼핑라이브 | 자동 수집 없음. 손 등록 | — | robots가 모든 로봇을 차단하고 약관이 허락 없는 자동 접근을 금지 |
| 크리에이터 링크 페이지(인포크) | 네이버 방송 주소가 새로 생기면 알림 | 켬 | robots 허용. 시각은 없어 손으로 등록 |

## 설치(mini)

1. `collect.mjs`, `collect-core.mjs`를 `~/.local/share/kyaa-live-commerce/`에 둡니다.
2. `config.example.json`을 `~/.config/kyaa-live-commerce/config.json`으로 복사합니다. 처음에는 `targets: ["dev"]`, DEV를 확인한 뒤 `["dev","prod"]`.
3. 열쇠는 SNS 수집기와 같은 `~/.config/kyaa-sns/{dev,prod}.secret`을 씁니다.
4. `node ~/.local/share/kyaa-live-commerce/collect.mjs`를 한 번 돌려 `status.json`을 확인합니다.
5. LaunchAgent는 `hooks/harness_install.py`의 `install_launchagent`로 올립니다(3시간 간격).

## 네이버 방송 손 등록

```json
{ "celebritySlug": "leeyoonmi", "platform": "naver", "items": [
  { "externalId": "2101937", "title": "방송 제목 원문", "startsAt": "2026-11-29T19:00:00+09:00",
    "url": "https://view.shoppinglive.naver.com/lives/2101937", "brandSlug": "bardot" } ] }
```

`node collect.mjs --manual naver.json` — 손 등록은 어떤 방송도 취소하지 않습니다.

## 중복·정리·실패

- 같은 곳의 같은 방송 번호, 같은 주소·시각, 다른 곳의 같은 브랜드·시각은 한 방송으로 봅니다.
- 관리자 화면에서 고친 일정은 수집기가 덮어쓰지 않습니다.
- 목록을 끝까지 읽었고 비어 있지 않을 때만, 아직 시작하지 않았는데 사라진 방송을 '취소'로 바꿉니다. 다시 보이면 되살립니다. 시작한 방송은 지난 방송으로 남습니다.
- 같은 곳이 2번 연속 실패하면 mini에 알림을 띄우고, 매 실행 결과는 `status.json`과 서버 `creator_commerce_runs`에 남습니다.

## 시험

`node --test tools/live-commerce/collect-core.test.mjs`
