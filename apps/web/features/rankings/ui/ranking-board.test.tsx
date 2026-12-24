import { MileageDisplayProvider } from "@/i18n/mileage-display";
import { MetricLine } from "./ranking-rows";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ value: { ready: true, authenticated: true, user: { id: "me" } as null | { id: string }, getAccessToken: async () => "t" } }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => auth.value }));
vi.mock("@/features/group-social/profile-modal", () => ({ ProfileModal: ({ person }: { person: { nickname: string } }) => <div role="dialog" aria-label={person.nickname} /> }));

import { clearResources } from "@/components/fan-ui/resource-cache";
import { RankingBoard } from "./ranking-board";

const fanRow = (rank: number, extra: Record<string, unknown> = {}) => ({ rank, score: 60 - rank, hearts: 60 - rank, points: null, nickname: `하트팬${rank}`, characterId: "c1", tier: null, isMe: false, delta: null, favorite: null, weekGain: null, dayGain: 0, ...extra });
const creatorRow = (rank: number, extra: Record<string, unknown> = {}) => ({ rank, slug: `c${rank}`, name: `크리에이터${rank}`, imageUrl: null, score: 3, hearts: 40, fans: 3, challenge: false, delta: null, weekGain: null, dayGain: 0, stats: { passports: 12, stamps: 48, proofs: 2 }, ...extra });
const head = { state: "ready", day: "2026-11-09", computedAt: "2026-11-09T00:00:00Z", fetchedAt: "2026-11-09T00:01:00Z", comparable: true, weekGainDays: 7 };

function stub(rowsFor: (kind: string, limit: number) => number = (_, limit) => limit) {
  const fetcher = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input), "https://x");
    const kind = url.searchParams.get("kind")!, metric = url.searchParams.get("metric");
    const n = rowsFor(kind, Number(url.searchParams.get("limit")));
    return Response.json(kind === "creators"
      ? { ...head, metric, rows: Array.from({ length: n }, (_, i) => creatorRow(i + 1, i === 0 ? { slug: "elina", name: "엘리나", challenge: true, delta: 1, score: metric === "fans" ? 3 : 40 } : {})) }
      : { ...head, metric, rows: Array.from({ length: n }, (_, i) => fanRow(i + 1)), me: auth.value.authenticated ? { rank: 12, score: 3, hearts: 3, points: null, inTop: true, delta: 1 } : null });
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}
/** The home lists start with their first row open (it cycles on its own until the reader taps), so a test that wants a row open clicks only a row that is still closed. */
const openRow = (button: Element) => { if (button.getAttribute("aria-expanded") !== "true") fireEvent.click(button); };
const inRow = async (name: string) => (await screen.findAllByText(name)).find((n) => n.closest("li"))!;
const urls = (fetcher: ReturnType<typeof stub>) => fetcher.mock.calls.map(([input]) => String(input));

beforeEach(() => window.localStorage.clear());
afterEach(() => { vi.unstubAllGlobals(); clearResources(); auth.value = { ...auth.value, authenticated: true, user: { id: "me" } }; });

function stubRows(fans: unknown[], creators: unknown[], me: unknown = null) {
  const fetcher = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input), "https://x");
    return Response.json(url.searchParams.get("kind") === "creators" ? { ...head, metric: url.searchParams.get("metric"), rows: creators } : { ...head, metric: url.searchParams.get("metric"), rows: fans, me });
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

it("numbers equal scores 1, 2, 3 in the server's order, never a shared place", async () => {
  stubRows([fanRow(1, { score: 9000, points: 9000 }), fanRow(2, { score: 7218, points: 7218 }), fanRow(3, { score: 7218, points: 7218, isMe: true }), fanRow(4, { score: 500, points: 500 })], [], { rank: 3, score: 7218, points: 7218, hearts: 0, inTop: true, delta: null });
  const { container } = render(<RankingBoard locale="ko" />);
  await screen.findByText("하트팬4");
  expect([...container.querySelectorAll("li[data-row='fan-rank'] [class*='rankCell'] > [class*='rank']")].map(node => node.textContent)).toEqual(["1", "2", "3", "4"]);
  expect(container.querySelector("p[role='status'] strong")).toHaveTextContent("3위");
  window.localStorage.clear();
});

it("reads both lists with ten heart rows each, one under the other: no tabs, no metric choice, no period chips, no podium", async () => {
  const fetcher = stub();
  const { container } = render(<RankingBoard locale="ko" />);
  await screen.findByText("하트팬1");
  expect(urls(fetcher)).toContain("/api/rankings/home?kind=fans&metric=stamps&locale=ko&limit=10");
  expect(urls(fetcher)).toContain("/api/rankings/home?kind=creators&metric=likes&locale=ko&limit=10");
  expect(urls(fetcher).some((url) => url.includes("/api/rankings/fans") || url.includes("period="))).toBe(false);
  expect(container.querySelectorAll("li[data-row='fan-rank']")).toHaveLength(5);
  expect(container.querySelectorAll("li[data-row='creator-rank']")).toHaveLength(5);
  for (const toggle of screen.getAllByRole("button", { name: "더 보기" })) fireEvent.click(toggle);
  expect(container.querySelectorAll("li[data-row='fan-rank']")).toHaveLength(10);
  expect(container.querySelectorAll("li[data-row='creator-rank']")).toHaveLength(10);
  expect([...container.querySelectorAll("[data-column]")].map((n) => n.getAttribute("data-column"))).toEqual(["fans", "creators"]);
  expect(screen.getByRole("heading", { name: "찐팬" })).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "크리에이터" })).toBeInTheDocument();
  expect(screen.queryByRole("tab")).toBeNull();
  expect(screen.queryByRole("button", { name: "포인트" })).toBeNull();
  expect(screen.queryByRole("button", { name: "찐팬 수" })).toBeNull();
  expect(screen.queryByRole("group", { name: "기간" })).toBeNull();
  expect(container.querySelector("[class*='podium']")).toBeNull();
  // Fans by cumulative stamps (the product document), creators by page likes (대표 11/11 01:55); no heart value on a row.
  expect(container.querySelector("[data-metric='hearts']")).toBeNull();
  expect(container.querySelector("[data-metric='fans']")).toBeNull();
  expect(container.querySelector("a[href*='/rankings']")).toBeNull();
  // Numbers first: ranks 1-3 read as numbers (the medal artwork is not here yet).
  expect([...container.querySelectorAll("li[data-row='fan-rank'] [data-medal]")].map((n) => n.textContent)).toEqual(["1", "2", "3"]);
  // Signed in: my rank under the fan list.
  expect(screen.getByRole("status").textContent).toContain("12위");
});

it("keeps the 찐팬 100 tag on the creator row and counts page likes", async () => {
  stub();
  render(<RankingBoard locale="ko" />);
  const row = (await inRow("엘리나")).closest("li")!;
  expect(row.querySelector("[data-metric='likes']")).toHaveAttribute("aria-label", "별점수 40");
  expect(row.textContent).toContain("찐팬 100 도전 중");
});

it("a row is one line: movement beside the name, LIVE, the value with today's gain (+N) beside it; the way to first place is not drawn on the stars list", async () => {
  stubRows(
    [], [
      creatorRow(1, { name: "일등", likes: 12345, delta: 2, dayGain: 125, liveNow: true }),
      creatorRow(2, { name: "이등", likes: 12345, delta: -1, dayGain: 0 }),
      creatorRow(3, { name: "삼등", likes: 100, delta: 0, dayGain: null }),
      creatorRow(4, { name: "새얼굴", likes: 7, delta: null, isNew: true, dayGain: -2 }),
    ],
  );
  const view = render(<RankingBoard locale="ko" />);
  await inRow("일등");
  const row = (name: string) => view.container.querySelector(`li[data-row='creator-rank']:has([title='${name}'])`) as HTMLElement;
  expect(within(row("일등")).getByLabelText("2계단 올라감")).toBeInTheDocument();
  expect(within(row("일등")).getByRole("img", { name: "일등 LIVE 중" })).toBeInTheDocument();
  expect(within(row("일등")).getByLabelText("별점수 12,345, 오늘 125 늘어남").textContent).toContain("1.2만");
  expect(row("일등").querySelector("[data-day-gain]")?.textContent).toBe("+125");
  for (const name of ["이등", "삼등", "새얼굴"]) expect(row(name).querySelector("[data-day-gain]")).toBeNull();
  expect(within(row("이등")).getByLabelText("1계단 내려감")).toBeInTheDocument();
  expect([...view.container.querySelectorAll("[data-row]")].map((row) => row.textContent).join(" ")).not.toMatch(/오늘|1위까지|현재 1위|1위와 동점/);
  expect(row("삼등").querySelector("[data-delta-cell]")).toBeNull();
  expect(row("이등").textContent).not.toContain("오늘");
  expect(row("일등").querySelector("[data-metric] [data-unit='likes'][data-icon='star']")).not.toBeNull();
  expect(row("일등").querySelector("[data-metric] img")).toBeNull();
  fireEvent.click(row("삼등").querySelector("button")!);
  // 대표 11/15 17:19: the stars list opens its totals and SNS only; the way to first place is not repeated.
  expect(row("삼등").querySelector("[data-rank-panel]")?.textContent ?? "").not.toContain("1위까지");
  expect(row("삼등").querySelector("[data-rank-panel]")!.textContent).not.toContain("오늘");
  expect(row("새얼굴").textContent).not.toContain("신규");
  expect(row("새얼굴").querySelector("[data-direction='new']")).toBeNull();
  expect(row("새얼굴").querySelector("[data-direction]")).toBeNull();
  fireEvent.click(row("새얼굴").querySelector("button")!);
  expect(row("새얼굴").querySelector("[data-rank-panel]")!.textContent).not.toContain("오늘");
});

it("opens one row at a time, the opened row's picture and name lead to the page, and the row closes with the same click", async () => {
  stub();
  const view = render(<RankingBoard locale="ko" />);
  await inRow("엘리나");
  const rows = () => [...view.container.querySelectorAll("li[data-row='creator-rank'] > button")] as HTMLButtonElement[];
  const creatorPanels = () => view.container.querySelectorAll("[data-column='creators'] [data-rank-panel]");
  // The first row starts open (the cycle), so the same click closes it and the next click opens it again.
  expect(rows()[0]).toHaveAttribute("aria-expanded", "true");
  expect(screen.getByRole("link", { name: "엘리나, 팬페이지 가기" })).toBeInTheDocument();
  fireEvent.click(rows()[0]!);
  expect(rows()[0]).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("link", { name: "엘리나, 팬페이지 가기" })).toBeNull();
  fireEvent.click(rows()[0]!);
  expect(rows()[0]).toHaveAttribute("aria-expanded", "true");
  const panelId = rows()[0]!.getAttribute("aria-controls")!;
  expect(view.container.querySelector(`#${panelId}`)).not.toBeNull();
  expect(screen.getByRole("link", { name: "엘리나, 팬페이지 가기" })).toHaveAttribute("href", "/elina?locale=ko");
  expect(view.container.querySelector("[data-rank-panel] a, [data-rank-panel] button")).toBeNull();
  fireEvent.click(rows()[1]!);
  expect(rows()[0]).toHaveAttribute("aria-expanded", "false");
  expect(rows()[1]).toHaveAttribute("aria-expanded", "true");
  expect(creatorPanels()).toHaveLength(1);
  fireEvent.click(rows()[1]!);
  expect(creatorPanels()).toHaveLength(0);
});

it("the home lists open their first row, then move the opening down on their own: 찐팬 at 4 s, 크리에이터 2 s later; a tap stops one list's cycle", async () => {
  stub();
  const view = render(<RankingBoard locale="ko" />);
  await inRow("엘리나");
  const rows = (kind: string) => [...view.container.querySelectorAll(`li[data-row='${kind}-rank'] > button`)] as HTMLButtonElement[];
  const openIndex = (kind: string) => rows(kind).findIndex((button) => button.getAttribute("aria-expanded") === "true");
  expect([openIndex("fan"), openIndex("creator")]).toEqual([0, 0]);
  await waitFor(() => expect(openIndex("fan")).toBe(1), { timeout: 5000 });
  expect(openIndex("creator")).toBe(0);
  await waitFor(() => expect(openIndex("creator")).toBe(1), { timeout: 5000 });
  fireEvent.click(rows("creator")[3]!);
  expect(openIndex("creator")).toBe(3);
  await waitFor(() => expect(openIndex("fan")).toBe(2), { timeout: 5000 });
  expect(openIndex("creator")).toBe(3);
}, 20000);

it("a signed-in fan row opens the profile window; a signed-out one leads to login", async () => {
  stubRows([fanRow(1, { profileRef: { kind: "home_ranking", day: "2026-11-09", computedAt: "2026-11-09T00:00:00Z", metric: "hearts", rank: 1, signature: "s" } })], []);
  const view = render(<RankingBoard locale="ko" />);
  await screen.findByText("하트팬1");
  const firstFan = () => view.container.querySelector("li[data-row='fan-rank'] > button")!;
  fireEvent.click(firstFan());
  expect(screen.queryByRole("button", { name: "하트팬1, 프로필 보기" })).toBeNull();
  fireEvent.click(firstFan());
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "하트팬1, 프로필 보기" }));
  expect(await screen.findByRole("dialog", { name: "하트팬1" })).toBeInTheDocument();
  view.unmount(); clearResources();
  auth.value = { ...auth.value, authenticated: false, user: null };
  const guest = render(<RankingBoard locale="ko" />);
  await screen.findByText("하트팬1");
  openRow(guest.container.querySelector("li[data-row='fan-rank'] > button")!);
  const login = screen.getAllByRole("link", { name: "하트팬1, 로그인하고 프로필 보기" })[0]!;
  expect(decodeURIComponent(login.getAttribute("href")!)).toContain("/?locale=ko");
});

it("signed out: the rows the API gives, no placeholders, and no login button under the lists (사용자 11/14 PifBetter 01:44)", async () => {
  auth.value = { ...auth.value, authenticated: false, user: null };
  stub((_, limit) => Math.min(limit, 5));
  const { container } = render(<RankingBoard locale="ko" />);
  await screen.findByText("하트팬1");
  expect(container.querySelectorAll("li[data-row='fan-rank']")).toHaveLength(5);
  expect(screen.queryByRole("link", { name: "로그인하고 내 순위 보기" })).toBeNull();
  expect(container.querySelector("[data-ranking-foot]")).toBeNull();
  expect(container.querySelector("[data-placeholder]")).toBeNull();
});

it("a short list keeps its place with rank numbers and empty rings only, and a first-place highlight of what really changed", async () => {
  stubRows([fanRow(1, { dayGain: 3, delta: 5 }), fanRow(2, { dayGain: 9 }), fanRow(3)], [creatorRow(1, { dayGain: 1 })]);
  const { container } = render(<RankingBoard locale="ko" />);
  await inRow("하트팬1");
  const placeholders = [...container.querySelectorAll("[data-column='fans'] li[data-placeholder]")];
  expect(placeholders.map((n) => n.textContent)).toEqual([]);
  expect(container.querySelector("[data-column='fans'] [data-loading]")).toBeNull();
  expect(container.querySelector("[data-rank-highlight]")).toBeNull();
});

it("puts the tier badge and its Roman numeral beside a fan's name, and only the tier when the stage is unknown", async () => {
  // stage 는 홈 랭킹 SQL(read_home_fan_ranking_v3)이 tier 바로 뒤에 돌려주는 키다. 단계를 모르면 null 로 온다.
  stubRows([fanRow(1, { tier: "Gold", stage: "gold-2" }), fanRow(2, { tier: "Silver", stage: null }), fanRow(3)], [creatorRow(1)]);
  render(<RankingBoard locale="ko" />);
  const first = (await inRow("하트팬1")).closest("li")!;
  expect(within(first).getByRole("img", { name: "골드 Ⅱ" })).toHaveTextContent("Ⅱ");
  const second = (await inRow("하트팬2")).closest("li")!;
  expect(within(second).getByRole("img", { name: "실버" })).not.toHaveTextContent(/[ⅠⅡⅢⅣ]/);
  expect((await inRow("하트팬3")).closest("li")!.querySelector("[data-author-tier]")).toBeNull();
});

it("while the first answer is read it shows loading rows and an empty frame, never placeholders or a highlight", async () => {
  vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
  const { container } = render(<RankingBoard locale="ko" />);
  expect(container.querySelectorAll("[data-column='fans'] li[data-row='fan-rank-loading']")).toHaveLength(10);
  expect(container.querySelector("[data-column='fans'] [data-placeholder]")).toBeNull();
  expect(container.querySelector("[data-rank-highlight]")).toBeNull();
});

it("an error draws no highlight and offers a retry that reads again", async () => {
  const fetcher = vi.fn(async () => new Response("no", { status: 503 }));
  vi.stubGlobal("fetch", fetcher);
  const { container } = render(<RankingBoard locale="ko" />);
  const retry = (await screen.findAllByRole("button", { name: "다시 시도" }))[0]!;
  expect(container.querySelector("[data-rank-highlight]")).toBeNull();
  const calls = fetcher.mock.calls.length;
  fireEvent.click(retry);
  await waitFor(() => expect(fetcher.mock.calls.length).toBeGreaterThan(calls));
});

it("tries a failed first read again by itself 3 times, further apart each time, then stops", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const fetcher = vi.fn(async () => new Response("no", { status: 503 }));
    vi.stubGlobal("fetch", fetcher);
    render(<RankingBoard locale="ko" />);
    await vi.waitFor(() => expect(screen.getAllByRole("button", { name: "다시 시도" })).toHaveLength(2));
    const reads = () => fetcher.mock.calls.length;
    const timeline: number[] = [];
    for (let second = 1; second <= 120; second += 1) { await act(async () => { await vi.advanceTimersByTimeAsync(1_000); }); timeline.push(reads()); }
    // Both lists (찐팬, 크리에이터) are read again at +2 s, +6 s (4 s later) and +14 s (8 s later), and then no more.
    expect(timeline[0]).toBe(2);
    expect(timeline[1]).toBe(4);
    expect(timeline[4]).toBe(4);
    expect(timeline[5]).toBe(6);
    expect(timeline[12]).toBe(6);
    expect(timeline[13]).toBe(8);
    expect(timeline.at(-1)).toBe(8);
  } finally {
    vi.mocked(Math.random).mockRestore();
    vi.useRealTimers();
  }
});

it("gives up a ranking read the server does not answer after 8 s, so the list does not stay loading", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  try {
    const fetcher = vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
    }));
    vi.stubGlobal("fetch", fetcher);
    render(<RankingBoard locale="ko" />);
    await act(async () => { await vi.advanceTimersByTimeAsync(7_999); });
    expect(screen.queryAllByRole("button", { name: "다시 시도" })).toHaveLength(0);
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(screen.getAllByRole("button", { name: "다시 시도" })).toHaveLength(2);
  } finally {
    vi.useRealTimers();
  }
});

it("rests the retry button 2 s, 4 s, then 8 s between presses; a press meanwhile runs when the rest ends", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] });
  try {
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    const fetcher = vi.fn(async (_url: string) => new Response("no", { status: 503 }));
    vi.stubGlobal("fetch", fetcher);
    render(<RankingBoard locale="ko" />);
    await vi.waitFor(() => expect(screen.getAllByRole("button", { name: "다시 시도" })).toHaveLength(2));
    const fans = () => fetcher.mock.calls.filter(([url]) => String(url).includes("kind=fans")).length;
    const press = async () => { await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "다시 시도" })[0]!); await vi.advanceTimersByTimeAsync(0); }); };
    const start = fans();
    await press();
    expect(fans()).toBe(start + 1);
    await act(async () => { await vi.advanceTimersByTimeAsync(500); });
    await press();
    expect(fans()).toBe(start + 1);
    await act(async () => { await vi.advanceTimersByTimeAsync(1_500); });
    expect(fans()).toBe(start + 2);
  } finally {
    vi.mocked(Math.random).mockRestore();
    vi.useRealTimers();
  }
});

it("counts the update line from the server time every ten seconds, stops hidden, and shows the Korean-time stamp after an hour or when stale", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "Date"] });
  try {
    vi.setSystemTime(new Date("2026-11-09T00:00:30Z"));
    stubRows([fanRow(1)], [creatorRow(1)]);
    const view = render(<RankingBoard locale="ko" />);
    await vi.waitFor(() => expect(screen.getAllByText("30초 전 업데이트").length).toBeGreaterThan(0));
    expect(view.container.querySelector("[data-column='fans'] [data-metric-line]")!.textContent).toContain("누적 스탬프");
    act(() => { vi.advanceTimersByTime(10_000); });
    expect(screen.getAllByText("40초 전 업데이트").length).toBeGreaterThan(0);
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(screen.getAllByText("1분 전 업데이트").length).toBeGreaterThan(0);
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(vi.getTimerCount()).toBeLessThan(2);
    act(() => { vi.setSystemTime(new Date("2026-11-09T01:30:00Z")); });
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    expect(screen.getAllByText("11. 09. 09:00 업데이트").length).toBeGreaterThan(0);
    view.unmount();
    expect(vi.getTimerCount()).toBe(0);
  } finally { vi.useRealTimers(); Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" }); }
});

it("shows the empty line and no highlight when the day has no rows", async () => {
  stub(() => 0);
  const { container } = render(<RankingBoard locale="ko" />);
  expect((await screen.findAllByText("아직 순위가 없어요")).length).toBe(2);
  expect(container.querySelector("[data-rank-highlight]")).toBeNull();
});

it("a day where nothing moved and nobody gained hearts draws no highlight, and no 변동 없음 line", async () => {
  stubRows([fanRow(1), fanRow(2)], [creatorRow(1)]);
  const { container } = render(<RankingBoard locale="ko" />);
  await inRow("하트팬1");
  expect(container.querySelector("[data-rank-highlight]")).toBeNull();
  expect(container.textContent).not.toContain("변동 없음 ·");
  expect(screen.queryByText("오늘 가장 많이 오름")).toBeNull();
});

it("draws no dead value anywhere: no 신규, no — mark, no +0, no 변동 없음, and no my-rank line without a rank", async () => {
  stubRows(
    [fanRow(1, { dayGain: 0, delta: 0 }), fanRow(2, { dayGain: null, delta: null, isNew: true }), fanRow(3, { dayGain: 0 })],
    [creatorRow(1, { dayGain: 0, delta: 0 }), creatorRow(2, { dayGain: 0, delta: null, isNew: true })],
    null,
  );
  const { container } = render(<RankingBoard locale="ko" />);
  await inRow("하트팬1");
  // The first rows start open: their panels have their own dash for a cell the answer lacks, so the lines are read without the panels.
  const lines = container.cloneNode(true) as HTMLElement;
  lines.querySelectorAll("[data-rank-panel]").forEach((panel) => panel.remove());
  const text = lines.textContent!;
  for (const dead of ["신규", "—", "+0", "변동 없음"]) expect(text).not.toContain(dead);
  expect(container.querySelector("[data-delta-cell]")).toBeNull();
  expect(container.querySelector("[data-ranking-foot]")).toBeNull();
  expect(container.querySelector("[data-rank-highlight]")).toBeNull();
});

it("period pills: 누적 is the default; 오늘 and 7일 read the period list, drop the highlight, the placeholders and the day gain under the name", async () => {
  const fetcher = stub();
  const { container } = render(<RankingBoard locale="ko" />);
  await screen.findByText("하트팬1");
  const pill = (name: string) => screen.getByRole("button", { name });
  expect(["오늘", "7일", "누적"].map((n) => pill(n).getAttribute("aria-pressed"))).toEqual(["false", "false", "true"]);
  expect(urls(fetcher).some((u) => u.includes("period="))).toBe(false);
  expect(container.querySelector("[data-rank-highlight]")).toBeNull();
  fireEvent.click(pill("오늘"));
  await waitFor(() => expect(urls(fetcher)).toContain("/api/rankings/home?kind=fans&metric=stamps&locale=ko&limit=10&period=day"));
  expect(urls(fetcher)).toContain("/api/rankings/home?kind=creators&metric=likes&locale=ko&limit=10&period=day");
  await screen.findByText("하트팬1");
  expect(pill("오늘").getAttribute("aria-pressed")).toBe("true");
  expect(container.querySelector("[data-column='fans'] [data-metric-line]")!.textContent).toContain("오늘 모은 스탬프");
  expect(container.querySelector("[data-column='creators'] [data-metric-line]")!.textContent).toContain("오늘 받은 팬페이지 별점수");
  expect(container.querySelector("[data-rank-highlight]")).toBeNull();
  expect(container.querySelector("li[data-placeholder]")).toBeNull();
  expect(container.textContent).not.toContain("오늘 +");
  fireEvent.click(pill("7일"));
  await waitFor(() => expect(urls(fetcher)).toContain("/api/rankings/home?kind=fans&metric=stamps&locale=ko&limit=10&period=week"));
  await waitFor(() => expect(container.querySelector("[data-column='fans'] [data-metric-line]")!.textContent).toContain("7일간 모은 스탬프"));
  fireEvent.click(pill("누적"));
  await waitFor(() => expect(container.querySelector("[data-column='fans'] [data-metric-line]")!.textContent).toContain("누적 스탬프"));
});

it("a period with nobody gaining shows the empty line and no pill is lost", async () => {
  stubRows([], [], null);
  render(<RankingBoard locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "오늘" }));
  expect((await screen.findAllByText("아직 순위가 없어요")).length).toBe(2);
  expect(screen.getByRole("button", { name: "누적" })).toBeInTheDocument();
});

it("a phone reads one list at a time behind the 찐팬 | 크리에이터 segment; both stay in the page for the two-column desktop", async () => {
  stub();
  const { container } = render(<RankingBoard locale="ko" />);
  await screen.findByText("하트팬1");
  const column = (name: string) => container.querySelector(`[data-column='${name}']`)!;
  expect(column("fans").getAttribute("data-active")).toBe("true");
  expect(column("creators").getAttribute("data-active")).toBe("false");
  const tab = (name: string) => screen.getAllByRole("button", { name }).find((b) => b.hasAttribute("aria-pressed") && !b.closest("li"))!;
  expect(tab("찐팬").getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(tab("크리에이터"));
  expect(column("creators").getAttribute("data-active")).toBe("true");
  expect(column("fans").getAttribute("data-active")).toBe("false");
  expect(column("fans").querySelectorAll("li[data-row='fan-rank']").length).toBeGreaterThan(0);
});

it("movement is a small triangle right after the rank number: up and down differ by direction, nothing when the row did not move, no number drawn", async () => {
  stubRows([fanRow(1, { delta: 3 }), fanRow(2, { delta: -2 }), fanRow(3, { delta: 0 }), fanRow(4, { delta: null })], [creatorRow(1, { delta: 1 })]);
  const { container } = render(<RankingBoard locale="ko" />);
  await inRow("하트팬1");
  const item = (name: string) => container.querySelector(`li:has([title='${name}'])`)!;
  const mark = (name: string) => item(name).querySelector("[data-delta-cell]");
  expect(mark("하트팬1")).toHaveAttribute("data-direction", "up");
  expect(mark("하트팬1")?.getAttribute("aria-label")).toBe("3계단 올라감");
  expect(mark("하트팬1")?.textContent).toBe("");
  expect(mark("하트팬2")).toHaveAttribute("data-direction", "down");
  expect(mark("하트팬2")?.getAttribute("aria-label")).toBe("2계단 내려감");
  expect(mark("하트팬3")).toBeNull();
  expect(mark("하트팬4")).toBeNull();
  expect(mark("하트팬1")!.previousElementSibling).toBe(item("하트팬1").querySelector("[data-medal='1']"));
  expect(mark("하트팬1")!.parentElement).toBe(item("하트팬1").querySelector("[data-medal='1']")!.parentElement);
});

it("draws no gauge bar on any row, and no way-to-first text in the line", async () => {
  stub();
  const { container } = render(<RankingBoard locale="ko" />);
  await screen.findByText("하트팬1");
  expect(container.querySelector("[class*='share']")).toBeNull();
  expect(container.querySelector("[role='progressbar'], progress, meter")).toBeNull();
  expect(container.querySelector("li[data-row='fan-rank'] [class*='gap']")).toBeNull();
});

it("opens a fan row with entry tickets and no heart cell, a creator row with passports, stamps and 찐팬 인증 under a star like count; zero stays out and no follower count is made up", async () => {
  stubRows(
    [fanRow(1, { points: 900, score: 900, hearts: 12, tickets: 3, totalPoints: 900 }), fanRow(2, { nickname: "빈팬", points: 400, score: 400, hearts: 0, tickets: 0, totalPoints: 400 })],
    [creatorRow(1, { name: "좋아요일등", likes: 50, score: 50, hearts: 77, fans: 9, totalLikes: 50, stats: { passports: 1234, stamps: 5678, proofs: 10 } }),
      creatorRow(2, { slug: "c-empty", name: "인증없음", likes: 4, score: 4, hearts: 3, fans: 1, totalLikes: 4, stats: { passports: 3, stamps: 7, proofs: 0 } })],
  );
  const view = render(<RankingBoard locale="ko" />);
  await inRow("좋아요일등");
  const fan = view.container.querySelector("li[data-row='fan-rank']:has([title='하트팬1'])") as HTMLElement;
  openRow(fan.querySelector("button")!);
  const fanPanel = fan.querySelector("[data-rank-panel]")!.textContent!;
  expect(fanPanel).not.toMatch(/하트/);
  expect(fanPanel).toContain("응모권3");
  expect(fan.querySelector("[data-rank-panel] [data-unit='hearts']")).toBeNull();
  const empty = view.container.querySelector("li[data-row='fan-rank']:has([title='빈팬'])") as HTMLElement;
  fireEvent.click(empty.querySelector("button")!);
  expect(empty.querySelector("[data-rank-panel]")!.textContent).toContain("응모권0");
  const creator = view.container.querySelector("li[data-row='creator-rank']:has([title='좋아요일등'])") as HTMLElement;
  expect(creator.querySelector("[data-metric='likes']")).toHaveAttribute("aria-label", "별점수 50");
  openRow(creator.querySelector("button")!);
  const creatorPanel = creator.querySelector("[data-rank-panel]")!.textContent!;
  // 대표 11/26 22:17: "패스포트 발급 100, 누적 스탬프 500, 찐팬 인증 10" in that order, in place of 찐팬하트 and the 찐팬 head count; the page likes are a star, never a heart.
  expect(creatorPanel).toBe("패스포트 발급1,234누적 스탬프5,678찐팬 인증10");
  expect(creatorPanel).not.toMatch(/하트|명/);
  expect(creator.querySelector("[data-rank-panel] [data-unit='hearts']")).toBeNull();
  const noProof = view.container.querySelector("li[data-row='creator-rank']:has([title='인증없음'])") as HTMLElement;
  fireEvent.click(noProof.querySelector("button")!);
  expect(noProof.querySelector("[data-rank-panel]")!.textContent).toBe("패스포트 발급3누적 스탬프7");
  expect(creator.querySelector("[data-metric] [data-unit]")).toHaveAttribute("data-unit", "likes");
  expect(creator.querySelector("[data-metric] [data-unit='likes']")).toHaveAttribute("data-icon", "star");
  expect(creator.querySelector("[data-metric] [data-unit='likes']")).toHaveAttribute("fill", "none");
  expect(creatorPanel).not.toMatch(/팔로워/);
});

it("signed out, an opened creator row's picture and name still lead to the fan page, and the link does not close the row", async () => {
  auth.value = { ...auth.value, authenticated: false, user: null };
  stub();
  const view = render(<RankingBoard locale="ko" />);
  await inRow("엘리나");
  openRow(view.container.querySelector("li[data-row='creator-rank'] > button")!);
  const link = screen.getByRole("link", { name: "엘리나, 팬페이지 가기" });
  expect(link).toHaveAttribute("href", "/elina?locale=ko");
  fireEvent.click(link);
  expect(view.container.querySelectorAll("[data-column='creators'] [data-rank-panel]")).toHaveLength(1);
});


it("uses mileage captions for each period only when the display switch is enabled", () => {
  const caption = (period: "all" | "day" | "week", enabled: boolean) =>
    <MileageDisplayProvider value={enabled}><MetricLine locale="ko" metric="points" period={period} computedAt={null} /></MileageDisplayProvider>;
  const view = render(caption("all", false));
  expect(view.container.textContent).toBe("누적 포인트");
  view.rerender(caption("all", true));
  expect(view.container.textContent).toBe("누적 마일리지");
  view.rerender(caption("day", true));
  expect(view.container.textContent).toBe("오늘 모은 마일리지");
  view.rerender(caption("week", true));
  expect(view.container.textContent).toBe("7일간 모은 마일리지");
});
