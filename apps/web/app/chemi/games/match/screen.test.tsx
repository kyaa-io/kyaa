import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { board, FPS } from "@/features/chemi/games/engine";
import { getMatchCopy } from "./copy";
import { MatchScreen } from "./screen";

const auth = vi.hoisted(() => ({
  authenticated: true,
  ready: true,
  user: { id: "local-member" },
  getAccessToken: async () => "local-token",
  login: vi.fn(),
}));
vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => auth,
}));
// jsdom 은 사진을 받지 않으므로, 붙는 즉시 다 받은 것으로 알린다(미리 받기가 제한 시간까지 기다리지 않게).
// images.hold 이면 받음 알림을 모아 두었다가 시험이 직접 보낸다(느린 망).
const images = vi.hoisted(() => ({ hold: false, waiting: new Map<string, () => void>() }));
vi.mock("next/image", () => ({
  default: ({ src, alt, onLoad }: { src: string; alt: string; onLoad?: () => void }) => (
    <img src={src} alt={alt} ref={(node) => {
      if (!node || !onLoad) return;
      if (images.hold) images.waiting.set(src, onLoad);
      else queueMicrotask(onLoad);
    }} />
  ),
}));
const copy = getMatchCopy("ko");
const art = {
  portrait: "/portrait.jpg",
  scene: "/scene.jpg",
  cards: ["/1.jpg", "/2.jpg", "/3.jpg", "/4.jpg", "/5.jpg"],
} as const;
const photos = { changha: art, elina: art, yuna: art };

beforeEach(() => {
  localStorage.setItem("chemi.match.guide", "1");
});
afterEach(() => {
  images.hold = false;
  images.waiting.clear();
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("plays all five seeded boards, reveals a miss, pauses and submits exactly one result", async () => {
  // 앞면 미리 보기(2026-11-23 0시 KST부터 켜짐) 전의 판 흐름을 본다. 날짜가 지나도 같은 결과가 나오게 시계를 고정한다.
  vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 10, 22, 14));
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true, value(this: HTMLDialogElement) { this.open = true; },
  });
  const requests: Record<string, unknown>[] = [];
  const lobby = {
    sound: false,
    freeRemaining: 3,
    extraRemaining: 3,
    ranking: [],
  };
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    requests.push(body);
    if (body.action === "lobby") return Response.json(lobby);
    if (body.action === "start")
      return Response.json({ playId: "local-round", seed: 12, game: "match" });
    if (body.action === "finish")
      return Response.json({
        score: body.score,
        exp: 10,
        shareId: "local-share",
      });
    throw Error(body.action);
  });
  let frame: FrameRequestCallback | undefined;
  let now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {
    frame = undefined;
  });
  function advance(ticks: number) {
    now += ((ticks + 0.01) * 1000) / FPS;
    act(() => frame?.(now));
  }
  let currentStage = 1;
  function tap(i: number) {
    const cell = currentStage === 1 && i >= 4 ? i + 2 : i + 1;
    fireEvent.click(
      screen.getByRole("button", {
        name: new RegExp("^" + copy.card + " " + cell + " "),
      }),
    );
    advance(1);
    advance(6);
  }
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  const choose = screen.getByRole("button", { name: copy.elina });
  await waitFor(() => expect(choose).toBeEnabled());
  const ranking = await screen.findByRole("region", { name: copy.ranking });
  expect(within(ranking).queryAllByRole("listitem")).toHaveLength(0);
  fireEvent.click(choose);
  fireEvent.click(screen.getByRole("button", {name: copy.start}));
  await screen.findByRole("button", { name: copy.pause });
  fireEvent.click(screen.getByRole("button", { name: copy.pause }));
  expect(
    screen.queryByRole("button", { name: new RegExp("^" + copy.card) }),
  ).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: copy.continuePlay }));
  for (let stage = 1; stage <= 5; stage++) {
    currentStage = stage;
    const deck = board(12, "match", stage);
    if (stage === 1) {
      tap(0);
      tap(deck.findIndex((x) => x !== deck[0]));
      expect(
        screen.getAllByRole("button", { name: new RegExp(copy.openCard) }),
      ).toHaveLength(2);
      advance(40);
    }
    for (let photo = 0; photo < deck.length / 2; photo++) {
      const indexes = deck.flatMap((n, i) => (n === photo ? [i] : []));
      tap(indexes[0]);
      tap(indexes[1]);
    }
    if (stage < 5) {
      fireEvent.click(screen.getByRole("button", { name: copy.round + " " + (stage+1) + " · " + copy.start }));
      advance(1);
      // 다음 라운드 사진이 뜰 때까지 시계가 멈춰 있다(사진 받음 알림을 처리한 뒤 다시 센다).
      await act(async () => {});
      advance(1);
    }
  }
  await screen.findByRole("button", { name: copy.share });
  expect(requests.filter((r) => r.action === "finish")).toHaveLength(1);
  expect(screen.getByText(copy.care.replace("{name}", copy.elina))).toBeInTheDocument();
  expect(screen.getByText("+10")).toBeInTheDocument();
  // 결과 화면의 이번 주 랭킹도 비었으면 고르기 화면과 같은 문장을 쓴다(빈 상자로 두지 않는다).
  expect(screen.getByText(copy.emptyRanking)).toBeInTheDocument();
  // 결과에서 브라우저 뒤로 = 최애 고르기 화면. 끝내기 요청은 다시 나가지 않는다(K-7578e3, CHEMI-GAME-RESULT-BACK-1213).
  const before = requests.length;
  const popped = new Promise<void>((done) => window.addEventListener("popstate", () => done(), { once: true }));
  history.back();
  await act(async () => { await popped; });
  await waitFor(() => expect(screen.queryByRole("button", { name: copy.share })).toBeNull());
  expect(screen.getByRole("button", { name: copy.elina })).toBeInTheDocument();
  expect(requests.slice(before).filter((r) => r.action === "finish")).toHaveLength(0);
  expect(requests.filter((r) => r.action === "finish")).toHaveLength(1);
}, 20000);

it("waits for explicit 100 마일리지 confirmation after the free games run out", async () => {
  const requests: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    requests.push(body);
    if (body.action === "lobby")
      return Response.json({
        sound: false,
        freeRemaining: 0,
        extraRemaining: 2,
        points: 122,
        extraCost: 100,
        ranking: [],
      });
    if (body.action === "start")
      return Response.json({ error: "INSUFFICIENT_POINTS" }, { status: 409 });
    throw Error(body.action);
  });
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  const choice = screen.getByRole("button", { name: copy.changha });
  await waitFor(() => expect(choice).toBeEnabled());
  fireEvent.click(choice);
  const extra = await screen.findByRole("button", { name: "한 판 더 · 100 마일리지" });
  expect(requests.filter((r) => r.action === "start")).toHaveLength(0);
  fireEvent.click(extra);
  expect(await screen.findByRole("dialog")).toBeVisible();
  expect(requests.some(r => r.action === "start")).toBe(false);
  fireEvent.click(await screen.findByRole("button", { name: "100 마일리지 쓰고 시작" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(copy.insufficient);
  expect(requests.find((r) => r.action === "start")).toMatchObject({
    character: "changha",
    extra: true,
  });
});

it("shows the rules and a free 2x2 practice before the first game", async () => {
  localStorage.clear();
  const requests: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    requests.push(body);
    if (body.action === "lobby")
      return Response.json({ sound: false, freeRemaining: 3, extraRemaining: 3, points: 0, extraCost: 100, ranking: [] });
    throw Error(body.action);
  });
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  await waitFor(() => expect(screen.getByRole("button", { name: copy.start })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: copy.start }));
  expect(await screen.findByText(copy.rulePreview)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: copy.skip })).toBeEnabled();
  // 연습 판 [0,1,1,0]: 1·2번은 다른 사진(틀림), 1·4번과 2·3번이 짝이다.
  const card = (n: number) => screen.getByRole("button", { name: new RegExp("^" + copy.card + " " + n + " ") });
  // 처음 2초는 앞면을 보여 주고 누를 수 없다.
  expect(card(1)).toBeDisabled();
  await waitFor(() => expect(card(1)).toBeEnabled(), { timeout: 3000 });
  fireEvent.click(card(1));
  fireEvent.click(card(2));
  expect(await screen.findAllByText(copy.wrong)).toHaveLength(2);
  await waitFor(() => expect(screen.queryByText(copy.wrong)).toBeNull(), { timeout: 2000 });
  fireEvent.click(card(1));
  fireEvent.click(card(4));
  fireEvent.click(card(2));
  fireEvent.click(card(3));
  expect(await screen.findByRole("button", { name: copy.start, description: copy.freePlays + " 3" })).toBeEnabled();
  expect(requests.some(r => r.action === "start")).toBe(false);
});

it("goes back from the rules to the choose screen with one browser back, and leaves no stray history entry after the on-screen back (K-7578e3)", async () => {
  localStorage.clear();
  history.replaceState(null, "", location.href);
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "lobby")
      return Response.json({ sound: false, freeRemaining: 3, extraRemaining: 3, points: 0, extraCost: 100, ranking: [] });
    throw Error(body.action);
  });
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  await waitFor(() => expect(screen.getByRole("button", { name: copy.start })).toBeEnabled());
  const entries = history.length;
  fireEvent.click(screen.getByRole("button", { name: copy.start }));
  expect(await screen.findByText(copy.rulePreview)).toBeInTheDocument();
  expect(history.length).toBe(entries + 1);
  const popped = new Promise<void>((done) => window.addEventListener("popstate", () => done(), { once: true }));
  history.back();
  await act(async () => { await popped; });
  await waitFor(() => expect(screen.queryByText(copy.rulePreview)).toBeNull());
  expect(screen.getByRole("button", { name: copy.start })).toBeEnabled();
  // the on-screen back also takes the entry it pushed, so the next browser back is not a no-op
  fireEvent.click(screen.getByRole("button", { name: copy.start }));
  expect(await screen.findByText(copy.rulePreview)).toBeInTheDocument();
  expect(history.state?.matchGuard).toBe(true);
  const settled = new Promise<void>((done) => window.addEventListener("popstate", () => done(), { once: true }));
  fireEvent.click(screen.getAllByRole("button", { name: copy.back })[0]);
  await act(async () => { await settled; });
  await waitFor(() => expect(screen.queryByText(copy.rulePreview)).toBeNull());
  expect(history.state?.matchGuard).toBeFalsy();
});

it("gives back a game that was issued but never received when the page reloads (DF-GAME-009)", async () => {
  sessionStorage.setItem("chemi.match.pending", JSON.stringify({ key: "6f1c2a1e-3b0b-4a59-9d55-2a0f1c4e8b11" }));
  const requests: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    requests.push(body);
    if (body.action === "cancel") return Response.json({ refunded: true });
    if (body.action === "lobby")
      return Response.json({ sound: false, freeRemaining: 3, extraRemaining: 3, points: 0, extraCost: 100, ranking: [] });
    throw Error(body.action);
  });
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  await waitFor(() => expect(screen.getByRole("button", { name: copy.start })).toBeEnabled());
  // 취소가 로비보다 먼저 가야 로비가 돌려받은 판까지 센다.
  expect(requests.map(r => r.action)).toEqual(["cancel", "lobby"]);
  expect(requests[0]).toEqual({ action: "cancel", key: "6f1c2a1e-3b0b-4a59-9d55-2a0f1c4e8b11" });
  expect(screen.queryByText(copy.prevEnded)).toBeNull();
  expect(sessionStorage.getItem("chemi.match.pending")).toBeNull();
});

it("ends a game left mid-play and says so with the games left (DF-GAME-009)", async () => {
  sessionStorage.setItem("chemi.match.pending", JSON.stringify({ playId: "7a6e0f43-9d1d-4c0e-8f53-6d5b1c2e9a10" }));
  const requests: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    requests.push(body);
    if (body.action === "leave") return Response.json({ left: false });
    if (body.action === "lobby")
      return Response.json({ sound: false, freeRemaining: 2, extraRemaining: 3, points: 0, extraCost: 100, ranking: [] });
    throw Error(body.action);
  });
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  const notice = (await screen.findByText(copy.prevEnded)).closest("[role=status]");
  expect(notice).toHaveTextContent(copy.prevEnded);
  expect(notice).toHaveTextContent(copy.freePlays + " 2");
  expect(requests.map(r => r.action)).toEqual(["leave", "lobby"]);
});

it("remembers the start key until the game arrives, then the game itself", async () => {
  const seen: (string | null)[] = [];
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "lobby")
      return Response.json({ sound: false, freeRemaining: 3, extraRemaining: 3, points: 0, extraCost: 100, ranking: [] });
    if (body.action === "start") {
      seen.push(sessionStorage.getItem("chemi.match.pending"));
      return Response.json({ playId: "local-round", seed: 12, game: "match" });
    }
    throw Error(body.action);
  });
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  await waitFor(() => expect(screen.getByRole("button", { name: copy.start })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: copy.start }));
  await screen.findByRole("button", { name: copy.pause });
  expect(JSON.parse(seen[0] ?? "{}")).toHaveProperty("key");
  // 첫 라운드 사진이 다 뜬 뒤에야 판이 시작된 것으로 남긴다.
  await waitFor(() => expect(JSON.parse(sessionStorage.getItem("chemi.match.pending") ?? "{}")).toEqual({ playId: "local-round" }));
});

it("tells an expired sign-in apart from a server error in the lobby (DF-STATE-008)", async () => {
  vi.stubGlobal("fetch", async () => Response.json({ error: "AUTH_REQUIRED" }, { status: 401 }));
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(copy.authExpired);
  fireEvent.click(screen.getByRole("button", { name: copy.signIn }));
  expect(auth.login).toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: copy.retry })).toBeNull();
});

it("keeps the daily free count hidden until the lobby answers, then shows the server's number (CHEMI-DOGFOOD-FIX-1213)", async () => {
  let answer: (response: Response) => void = () => {};
  vi.stubGlobal("fetch", (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "lobby") return new Promise<Response>((resolve) => { answer = resolve; });
    throw Error(body.action);
  });
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  await waitFor(() => expect(answer).not.toBe(undefined));
  // 조회 전에는 3도 4도 읽히거나 보이지 않는다(자리만 남는다).
  expect(screen.queryByText("하루 무료 3판")).toBeNull();
  expect(screen.queryByText("하루 무료 4판")).toBeNull();
  // 회원은 응답 전에도 '남은 무료 판' 줄 자리를 같은 높이로 지켜 시작 버튼이 밀리지 않는다.
  expect(document.querySelectorAll("[class*='freeCount']").length).toBe(1);
  await act(async () => { answer(Response.json({ sound: false, freeRemaining: 4, freeLimit: 4, extraRemaining: 3, points: 0, extraCost: 100, ranking: [] })); });
  const line = await screen.findByText("하루 무료 4판");
  expect(document.querySelectorAll("[class*='freeCount']").length).toBe(1);
  expect(line).not.toHaveAttribute("aria-hidden");
});

it("holds the lobby ranking in one fixed slot before and after the lobby answers, even when the ranking comes back empty (CHEMI-DOGFOOD-FIX-R3-1213)", async () => {
  let answer: (response: Response) => void = () => {};
  vi.stubGlobal("fetch", (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "lobby") return new Promise<Response>((resolve) => { answer = resolve; });
    throw Error(body.action);
  });
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  await waitFor(() => expect(document.querySelector("[class*='rankSlot'] section")).not.toBeNull());
  const slot = document.querySelector("[class*='rankSlot']");
  await act(async () => { answer(Response.json({ sound: false, freeRemaining: 4, freeLimit: 4, extraRemaining: 3, points: 0, extraCost: 100, ranking: [] })); });
  await screen.findByText("하루 무료 4판");
  expect(document.querySelector("[class*='rankSlot']")).toBe(slot);
  expect(slot!.querySelector("section")).not.toBeNull();
});

it("writes the participant line under the how-to button with the same today/week/all rule as the entry card (FIX-CHEMI-CONFORM-ENTRY-GAME-1227)", async () => {
  vi.stubGlobal("fetch", (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "lobby") return Promise.resolve(Response.json({ sound: false, freeRemaining: 3, freeLimit: 3, points: 0, extraCost: 20, ranking: [], participation: { today: 2, week: 9, total: 40 } }));
    throw Error(body.action);
  });
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  expect(await screen.findByText("이번 주 9명 참여")).toBeInTheDocument();
  expect(screen.queryByText(/오늘 .*명 참여|지금까지/)).toBeNull();
});

it("says the lobby ranking is empty inside the slot, and keeps two lines above the button when every game is spent (CHEMI-DOGFOOD-FIX-R4-1213)", async () => {
  const lobby = (extra: object) => vi.stubGlobal("fetch", (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "lobby") return Promise.resolve(Response.json({ sound: false, freeRemaining: 0, freeLimit: 3, points: 0, extraCost: 0, ranking: [], ...extra }));
    throw Error(body.action);
  });
  const lines = () => [...document.querySelector("[class*='startAction']")!.querySelectorAll("[class*='startLine'], [class*='freeCount']")].map((line) => line.textContent);
  lobby({ extraRemaining: null, previous: { place: 7, score: 1200 } });
  const first = render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  expect(await screen.findByText(copy.emptyRanking)).toBeInTheDocument();
  expect(document.querySelector("[class*='rankSlot']")).toContainElement(screen.getByText(copy.emptyRanking));
  // 지난주 순위는 시작 영역 맨 아래(방법 버튼 뒤)에 적는다: 응답 뒤에 생겨도 위의 시작 버튼을 밀지 않는다.
  // 시작 버튼까지는 startMain, 방법 버튼과 지난주 순위는 그 아래 startMore 에 있다(768px부터 시작 버튼 아래 끝 = 대표 사진 아래 끝, CHEMI-DOGFOOD-FIX-R5-1213).
  const startArea = document.querySelector("[class*='startAction']")!;
  const [startMain, startMore] = [...startArea.children];
  expect(startMain.className).toMatch(/startMain/);
  expect(startMain.lastElementChild?.tagName).toBe("BUTTON");
  expect(startMore.className).toMatch(/startMore/);
  expect(startMore.lastElementChild).toHaveTextContent(`${copy.lastWeek} 7`);
  expect(startMore.lastElementChild?.previousElementSibling).toHaveTextContent(copy.howTo);
  expect(lines()).toHaveLength(2);
  expect(lines()[0]).toBe("하루 무료 3판");
  expect(lines()[1]).toMatch(/^다음 무료 3판까지 \d\d:\d\d:\d\d$/);
  expect(screen.getByRole("button", { name: copy.playsDone })).toBeDisabled();
  first.unmount();
  // 추가 판 상한이 있는 날 추가 판까지 다 쓰면 첫 줄이 그 사실을 적는다(줄 수는 그대로 둘).
  lobby({ extraRemaining: 0 });
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  await screen.findByRole("button", { name: copy.playsDone });
  expect(lines()).toHaveLength(2);
  expect(lines()[0]).toBe("오늘 추가 판 3번을 모두 썼어요");
});

it("gives up on a silent lobby after 20 seconds and offers a retry (DF-STATE-007)", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  try {
    vi.stubGlobal("fetch", (_path: string, init: RequestInit) => new Promise((_, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }));
    render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
    await act(async () => { await vi.advanceTimersByTimeAsync(19_000); });
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
    expect(screen.getByRole("alert")).toHaveTextContent(copy.error);
    expect(screen.getByRole("button", { name: copy.retry })).toBeInTheDocument();
  } finally {
    vi.useRealTimers();
  }
});

it("says the record is not saved yet and keeps the retry beside it (DF-GAME-006)", async () => {
  vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 10, 22, 14));
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true, value(this: HTMLDialogElement) { this.open = true; },
  });
  let failFinish = true;
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "lobby") return Response.json({ sound: false, freeRemaining: 3, extraRemaining: 3, ranking: [] });
    if (body.action === "start") return Response.json({ playId: "local-round", seed: 12, game: "match" });
    if (body.action === "finish")
      return failFinish ? Response.json({ error: "CHEMI_UNAVAILABLE" }, { status: 503 }) : Response.json({ score: body.score, exp: 0 });
    throw Error(body.action);
  });
  let frame: FrameRequestCallback | undefined;
  let now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frame = callback; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => { frame = undefined; });
  const advance = (ticks: number) => { now += ((ticks + 0.01) * 1000) / FPS; act(() => frame?.(now)); };
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  await waitFor(() => expect(screen.getByRole("button", { name: copy.start })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: copy.start }));
  await screen.findByRole("button", { name: copy.pause });
  advance(1);
  expect(screen.getByText(copy.goal.replace("{s}", "30").replace("{n}", "4"))).toBeInTheDocument();
  const deck = board(12, "match", 1);
  for (let photo = 0; photo < 4; photo++) {
    for (const i of deck.flatMap((n, k) => (n === photo ? [k] : []))) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp("^" + copy.card + " " + (i >= 4 ? i + 2 : i + 1) + " ") }));
      advance(1);
      advance(6);
    }
  }
  expect(screen.getByText(copy.clearBonus)).toBeInTheDocument();
  expect(screen.queryByText("CLEAR")).toBeNull();
  expect(screen.getByText(copy.nextGoal.replace("{n}", "6").replace("{s}", "45"))).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: copy.result }));
  const alert = await screen.findByRole("alert");
  expect(alert).toHaveTextContent(copy.saveFailed);
  expect(alert).not.toHaveTextContent(copy.error);
  failFinish = false;
  fireEvent.click(within(alert).getByRole("button", { name: copy.retry }));
  expect(await screen.findByText(copy.received)).toBeInTheDocument();
  expect(screen.queryByText(copy.saveFailed)).toBeNull();
});

it("shows no reward line value for a 0-point game the server paid nothing for (DOGFOOD-CHEMI-DEV-1227PM #3)", async () => {
  vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 10, 22, 14));
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true, value(this: HTMLDialogElement) { this.open = true; },
  });
  const finished: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "lobby") return Response.json({ sound: false, freeRemaining: 3, extraRemaining: 3, ranking: [] });
    if (body.action === "start") return Response.json({ playId: "local-round", seed: 12, game: "match" });
    if (body.action === "finish") {
      finished.push(body);
      return Response.json({ score: body.score, exp: 0, excitement: 4 });
    }
    throw Error(body.action);
  });
  let frame: FrameRequestCallback | undefined;
  let now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frame = callback; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => { frame = undefined; });
  const advance = (ticks: number) => { now += ((ticks + 0.01) * 1000) / FPS; act(() => frame?.(now)); };
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  await waitFor(() => expect(screen.getByRole("button", { name: copy.start })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: copy.start }));
  await screen.findByRole("button", { name: copy.pause });
  // 아무 카드도 누르지 않고 첫 라운드 시간(30초)을 다 쓴다.
  for (let i = 0; i < 40; i++) advance(FPS);
  await screen.findByText(copy.zeroScore);
  await waitFor(() => expect(finished).toHaveLength(1));
  expect(finished[0].score).toBe(0);
  expect(await screen.findByText(copy.care.replace("{name}", copy.changha))).toBeInTheDocument();
  expect(screen.getByText(copy.excitement + " +4")).toBeInTheDocument();
  expect(screen.queryByText(copy.received)).toBeNull();
  expect(screen.queryByText("+0")).toBeNull();
});

it("does not count the preview until the round's photos have arrived (DF-GAME-002)", async () => {
  images.hold = true;
  vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2026, 10, 23, 3));
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "lobby") return Response.json({ sound: false, freeRemaining: 3, extraRemaining: 3, ranking: [] });
    if (body.action === "start") return Response.json({ playId: "local-round", seed: 12, game: "match" });
    throw Error(body.action);
  });
  let frame: FrameRequestCallback | undefined;
  let now = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => now);
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { frame = callback; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => { frame = undefined; });
  const wait = (ms: number) => { now += ms; act(() => frame?.(now)); };
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  await waitFor(() => expect(screen.getByRole("button", { name: copy.start })).toBeEnabled());
  fireEvent.click(screen.getByRole("button", { name: copy.start }));
  await screen.findByRole("button", { name: copy.pause });
  for (let i = 0; i < 10; i++) wait(500);
  // 5초가 지나도 사진이 안 왔으면 미리 보기도 시계도 그대로다.
  expect(screen.queryByText(new RegExp(copy.memorize))).toBeNull();
  expect(screen.getByRole("progressbar", { name: copy.time })).toHaveValue(30 * FPS);
  expect(sessionStorage.getItem("chemi.match.pending")).toContain("key");
  await act(async () => { for (const load of images.waiting.values()) load(); });
  wait(16);
  wait(500);
  expect(screen.getByText(copy.memorize + " · 3")).toBeInTheDocument();
  expect(JSON.parse(sessionStorage.getItem("chemi.match.pending") ?? "{}")).toEqual({ playId: "local-round" });
});

it("says the three extra games are used up when the server refuses a fourth one (previous terms)", async () => {
  let used = false;
  vi.stubGlobal("fetch", async (_path: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (body.action === "lobby")
      return Response.json({ sound: false, freeRemaining: 0, points: 122, ranking: [], ...(used ? { extraCost: 0, extraRemaining: 0 } : { extraCost: 20, extraRemaining: 1 }) });
    if (body.action === "start") {
      // 다른 화면에서 세 번째 판을 이미 썼다.
      used = true;
      return Response.json({ error: "CHEMI_LIMIT" }, { status: 409 });
    }
    throw Error(body.action);
  });
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  const choice = screen.getByRole("button", { name: copy.changha });
  await waitFor(() => expect(choice).toBeEnabled());
  fireEvent.click(await screen.findByRole("button", { name: "한 판 더 · 20 마일리지" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByRole("img", { name: "남은 추가 판 1번 → 0번" })).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "20 마일리지 쓰고 시작" }));
  expect(await screen.findByText("오늘 추가 판 3번을 모두 썼어요")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /한 판 더 · .*마일리지/ })).toBeNull();
});

it("disables an exhausted lobby and shows the free count only in the ended banner", async () => {
  sessionStorage.setItem("chemi.match.pending", JSON.stringify({ playId: "ended-game" }));
  vi.stubGlobal("fetch", async () => Response.json({
    freeRemaining: 0, extraRemaining: 0, extraCost: 0, ranking: [], sound: false,
  }));
  render(<MatchScreen copy={copy} locale="ko" photos={photos} share={null} />);
  expect(await screen.findByRole("button", { name: copy.playsDone })).toBeDisabled();
  expect(screen.getByText(copy.freePlays + " 0")).toBeVisible();
  expect(screen.getByText(new RegExp(copy.nextFree.replace("{n}", "3")))).toBeVisible();
  // 다음 줄(다음 무료까지)과 붙어 읽히지 않게 따로 선 문단이다.
  expect(screen.getByText("오늘 추가 판 3번을 모두 썼어요").tagName).toBe("P");
});
