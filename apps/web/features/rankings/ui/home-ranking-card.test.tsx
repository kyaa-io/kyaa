import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ value: { ready: true, authenticated: false, user: null as null | { id: string }, getAccessToken: async () => "t" } }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => auth.value }));

vi.mock("@/features/group-social/profile-modal", () => ({ ProfileModal: ({ person, onClose }: { person: { ref: unknown }; onClose: () => void }) => <div data-testid="ranking-profile">{JSON.stringify(person.ref)}<button onClick={onClose}>close profile</button></div> }));

import { clearResources } from "@/components/fan-ui/resource-cache";
import { HomeRankingCard } from "./home-ranking-card";
import { APP_LOCALES } from "@/i18n/locales";
import { messages } from "@/i18n/catalogs/features__rankings__ui__rankings-copy";
import { rankingsText } from "./rankings-copy";
import { nextReadDelay } from "./ranking-rows";

const fanRow = (rank: number, extra: Record<string, unknown> = {}) => ({ rank, score: 30 - rank, hearts: 30 - rank, points: null, nickname: `팬${rank}`, characterId: "star-pink", fans: 2, liveNow: false, isNew: false, tier: rank === 1 ? "Gold" : null, isMe: false, delta: null, favorite: null, ...extra });
const fans = (rows = [fanRow(1, { nickname: "별빛", delta: 2, favorite: { slug: "elina", name: "엘리나" } }), fanRow(2, { nickname: "나", isMe: true, delta: -1 }), fanRow(3, { delta: 0 }), fanRow(4, { nickname: "새별", isNew: true })], me: unknown = null, extra: Record<string, unknown> = {}) =>
  ({ state: "ready", metric: "hearts", day: "2026-11-08", computedAt: "2026-11-08T00:00:00Z", fetchedAt: "2026-11-08T00:01:00Z", comparable: true, weekGainDays: 7, me, rows, ...extra });
const creatorRow = (rank: number, extra: Record<string, unknown> = {}) => ({ rank, slug: `c${rank}`, name: `크리에이터${rank}`, imageUrl: null, score: 900 - rank, hearts: 900 - rank, fans: 200 - rank, challenge: false, delta: null, weekGain: null, ...extra });
const creators = (extra: Record<string, unknown> = {}) => ({ state: "ready", metric: "hearts", day: "2026-11-08", computedAt: null, comparable: true, weekGainDays: 7,
  rows: [creatorRow(1, { slug: "elina", name: "엘리나", score: 40, hearts: 40, fans: 3, challenge: true, weekGain: 12 }), creatorRow(2, { weekGain: 0 }), creatorRow(3)], ...extra });
const visibleRows = () => vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(() => ({ top: 0, bottom: 48, left: 0, right: 300, width: 300, height: 48, x: 0, y: 0, toJSON: () => ({}) }));

/** A name on screen does not mean the list's effects ran: the re-read listener is armed after the commit, and a busy machine runs that late, so a
 * `visibilitychange` sent right then reaches nobody. React runs pending effects before it renders again; call this before moving the clock. */
const armReread = (view: ReturnType<typeof render>) => view.rerender(<HomeRankingCard locale="ko" />);

afterEach(() => { window.localStorage.clear(); vi.unstubAllGlobals(); vi.useRealTimers(); clearResources(); auth.value = { ...auth.value, authenticated: false, user: null }; });

/** Answers by URL: the fan or creator body, with the asked metric written back as the server does. */
function stub(fanBody: Record<string, unknown> = fans(), creatorBody: Record<string, unknown> = creators()) {
  const fetcher = vi.fn(async (input: string | URL | Request, _init?: RequestInit) => {
    const url = new URL(String(input), "https://x");
    const body = url.searchParams.get("kind") === "creators" ? creatorBody : fanBody;
    return Response.json({ ...body, metric: url.searchParams.get("metric") });
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

it("is the shared ranking board under one heading: ten heart rows per group, no full-list link", async () => {
  auth.value = { ...auth.value, authenticated: true, user: { id: "viewer" } };
  const fetcher = stub(fans(Array.from({ length: 10 }, (_, i) => fanRow(i + 1))), creators({ rows: Array.from({ length: 10 }, (_, i) => creatorRow(i + 1)) }));
  const { container } = render(<HomeRankingCard locale="ko" />);
  await screen.findByText("팬5");
  expect(screen.queryByText("팬10")).toBeNull();
  for (const toggle of screen.getAllByRole("button", { name: "더 보기" })) fireEvent.click(toggle);
  await screen.findByText("팬10");
  expect(container.querySelectorAll("[data-row='fan-rank']")).toHaveLength(10);
  expect(container.querySelectorAll("[data-row='creator-rank']")).toHaveLength(10);
  expect(screen.getByRole("heading", { level: 2, name: "오늘의 랭킹" })).toBeInTheDocument();
  expect(screen.queryByRole("tab")).toBeNull();
  expect(screen.queryByText("포인트")).toBeNull();
  expect(screen.queryByText("전체 보기")).toBeNull();
  expect(container.querySelector("a[href*='/rankings']")).toBeNull();
  for (const [url] of fetcher.mock.calls.filter(([url]) => !String(url).startsWith("/api/groups/online-creators?"))) expect(String(url)).toMatch(/metric=(stamps|likes).*limit=10/);
});

it("the new creator row has no heading, sits under the plus button in the same slot as my rank, and follows the ninth row when opened", async () => {
  auth.value = { ...auth.value, authenticated: true, user: { id: "viewer" } };
  stub(fans(Array.from({ length: 10 }, (_, i) => fanRow(i + 1)), { rank: 22, score: 5, inTop: false, hearts: 5, points: null }), creators({ rows: Array.from({ length: 10 }, (_, i) => creatorRow(i + 1)), newCreators: [{ slug: "elle", name: "Elle", imageUrl: null }] }));
  const { container } = render(<HomeRankingCard locale="ko" />);
  await screen.findByText("팬5");
  expect(screen.queryByText("새 크리에이터")).toBeNull();
  expect(container.querySelector("[data-column='creators'] h4")).toBeNull();
  const creatorBoard = container.querySelector("[data-column='creators'] > div:last-child")!;
  const [plus] = within(creatorBoard as HTMLElement).getAllByRole("button", { name: "더 보기" });
  expect(plus.querySelector("[data-icon='plus']")).not.toBeNull();
  const intro = container.querySelector("[data-row='new-creator']")!;
  expect(intro.textContent).toContain("NEW");
  expect(intro.closest("[data-ranking-foot]")).not.toBeNull();
  expect(plus.compareDocumentPosition(intro) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const mine = container.querySelector("[data-column='fans'] [data-ranking-foot]");
  expect(mine).not.toBeNull();
  fireEvent.click(plus);
  expect(plus).toHaveAccessibleName("접기");
  expect(plus.querySelector("[data-icon='minus']")).not.toBeNull();
  expect(container.querySelectorAll("[data-column='creators'] [data-row='creator-rank']")).toHaveLength(9);
  expect(container.querySelector("[data-row='new-creator']")!.closest("[data-ranking-foot]")).toBeNull();
  expect(plus.compareDocumentPosition(container.querySelector("[data-row='new-creator']")!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
});

it("signed out: five rows per group, an opened row's picture and name lead to sign-in, and no sign-in button under the list", async () => {
  stub(fans(Array.from({ length: 10 }, (_, i) => fanRow(i + 1))), creators({ rows: Array.from({ length: 10 }, (_, i) => creatorRow(i + 1)) }));
  const { container } = render(<HomeRankingCard locale="ko" />);
  await screen.findByText("팬1");
  expect(container.querySelectorAll("[data-row='fan-rank']")).toHaveLength(5);
  expect(container.querySelectorAll("[data-row='creator-rank']")).toHaveLength(5);
  expect(container.querySelectorAll("[data-column='fans'] a[href*='/login']:not(li a)")).toHaveLength(0);
  expect(screen.queryByRole("link", { name: "팬1, 로그인하고 프로필 보기" })).toBeNull();
  fireEvent.click(container.querySelector("[data-column='fans'] li[data-row='fan-rank'] > button")!);
  expect(screen.getAllByRole("link", { name: "팬1, 로그인하고 프로필 보기" })[0]!.getAttribute("href")).toContain("/login");
  expect(container.querySelector("[data-rank-panel] a, [data-rank-panel] button")).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("shows movement as a triangle right after the rank number on one line, no 신규 mark, no weekly column; another fan's open panel contains only the four public fields", async () => {
  stub(fans([fanRow(1, { dayGain: 0, weekGain: 999, delta: 2 }), fanRow(2, { dayGain: -3 }), fanRow(3, { dayGain: null, isNew: true })]));
  const { container } = render(<HomeRankingCard locale="ko" />);
  await screen.findAllByText("팬1");
  const rows = container.querySelectorAll("[data-row='fan-rank']");
  expect(rows[0]!.querySelector("[data-delta-cell]")).toHaveAttribute("data-direction", "up");
  expect(rows[0]!.querySelector("[data-delta-cell]")!.previousElementSibling).toBe(rows[0]!.querySelector("[data-medal='1']"));
  expect(rows[0]!.querySelector("[title='팬1']")!.parentElement!.querySelector("[data-delta-cell]")).toBeNull();
  expect([...container.querySelectorAll("[data-row]")].map((row) => row.textContent).join(" ")).not.toMatch(/1위까지|현재 1위|1위와 동점|오늘/);
  expect(container.textContent).not.toContain("신규");
  expect(rows[2]!.querySelector("[data-delta-cell]")).toBeNull();
  expect(rows[0]!.textContent).not.toContain("999");
  fireEvent.click(rows[1]!.querySelector("button")!);
  expect(Array.from(rows[1]!.querySelectorAll("[data-rank-panel] dt"), cell => cell.textContent)).toEqual(["등급", "최애", "응모권", "스탬프"]);
  // 제보 197331: the stamp cell names the row's mark and repeats the row's own number — or "—" where the row hides another fan's count (12/03 196844).
  const stampCell = rows[1]!.querySelectorAll("[data-rank-panel] dd")[3]!;
  expect(stampCell.querySelector("img[data-unit='stamps']")).not.toBeNull();
  expect(Array.from(rows[1]!.querySelectorAll("img[data-unit='stamps']")).some(img => !img.closest("[data-rank-panel]"))).toBe(true);
  expect(stampCell.textContent).toBe("28");
});

it("passes the original signed profile reference without replacing its stored rank", async () => {
  auth.value = { ...auth.value, authenticated: true, user: { id: "viewer" } };
  const ref = { kind: "home_ranking", day: "2026-11-08", computedAt: "2026-11-08T00:00:00Z", metric: "hearts", rank: 7, signature: "a".repeat(64) };
  stub(fans([fanRow(1, { profileRef: ref })]));
  const view = render(<HomeRankingCard locale="ko" />);
  await screen.findAllByText("팬1");
  fireEvent.click(view.container.querySelector("li[data-row='fan-rank'] > button")!);
  fireEvent.click(await screen.findByRole("button", { name: "팬1, 프로필 보기" }));
  expect(await screen.findByTestId("ranking-profile")).toHaveTextContent(JSON.stringify(ref));
  fireEvent.click(screen.getByRole("button", { name: "close profile" }));
  expect(screen.queryByTestId("ranking-profile")).toBeNull();
});

it("does not invent ranks for short/empty data and exposes retry on failure", async () => {
  let fail = true;
  vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL) => String(url).includes("kind=fans") && fail ? new Response("{}", { status: 503 }) : Response.json(String(url).includes("kind=fans") ? fans([fanRow(1)]) : creators({ rows: [] }))));
  const { container } = render(<HomeRankingCard locale="ko" />);
  expect(await screen.findByText("순위를 불러오지 못했어요")).toBeInTheDocument();
  expect(await screen.findByText("아직 순위가 없어요")).toBeInTheDocument();
  fail = false;
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  await screen.findByText("팬1");
  expect(container.querySelectorAll("[data-row='fan-rank']")).toHaveLength(1);
  expect(container.querySelector("[data-placeholder]")).toBeNull();
});

it.each(APP_LOCALES)("renders the home contract in %s", async locale => {
  stub(fans([fanRow(1, { dayGain: 0 })]));
  render(<HomeRankingCard locale={locale} />);
  expect(await screen.findByText("팬1")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: rankingsText(locale, "rkHomeTitle") })).toBeInTheDocument();
  expect(screen.queryByLabelText(rankingsText(locale, "rkTodayGain", ["0"]))).toBeNull();
  for (const key of ["rkHomeTitle", "rkHomeFans", "rkHomeLocked", "rkTodayGain"] as const) {
    if (locale !== "ko" && locale !== "en" && locale !== "mn") expect(messages[key][locale]).toBeTruthy();
  }
});

it("moves only changed rows on refresh and respects reduced motion (a place change alone does not flash the numbers)", async () => {
  const rect = visibleRows();
  auth.value = { ...auth.value, authenticated: true, user: { id: "viewer" } };
  const animate = vi.fn(() => ({ cancel() {} }) as unknown as Animation);
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "offsetTop");
  Object.defineProperty(HTMLElement.prototype, "offsetTop", { configurable: true, get(this: HTMLElement) { return this.parentElement ? Array.from(this.parentElement.children).indexOf(this) * 34 : 0; } });
  Element.prototype.animate = animate;
  const now = vi.spyOn(Date, "now");
  let clock = Date.parse("2026-11-08T03:00:00Z"); now.mockImplementation(() => clock);
  try {
    for (const reduced of [false, true]) {
      clearResources(); animate.mockClear(); window.localStorage.clear();
      vi.stubGlobal("matchMedia", () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} }));
      let answer = fans([fanRow(1, { nickname: "가" }), fanRow(2, { nickname: "나" }), fanRow(3, { nickname: "다" })]);
      vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL) => Response.json(String(url).includes("kind=fans") ? answer : creators())));
      const view = render(<HomeRankingCard locale="ko" />);
      await screen.findByText("가");
      armReread(view);
      animate.mockClear(); // the entrance (own test below)
      answer = fans([fanRow(1, { nickname: "나", hearts: 28, score: 28 }), fanRow(2, { nickname: "가", hearts: 29, score: 29 }), fanRow(3, { nickname: "다" })]); // the places swap, the values stay
      clock += 11 * 60 * 1000;
      document.dispatchEvent(new Event("visibilitychange"));
      await waitFor(() => expect(view.container.querySelector("ol > li")!.textContent).toContain("나"));
      expect(animate.mock.calls.filter(call => JSON.stringify(call).includes("px)"))).toHaveLength(reduced ? 0 : 2);
      // A row that only changed place slides and shows its ▲▼; its numbers do not flash and no ring is drawn.
      expect(animate.mock.calls.filter(call => JSON.stringify(call).includes("rotate"))).toHaveLength(0);
      expect(animate.mock.calls.filter(call => JSON.stringify(call).includes("accent-line"))).toHaveLength(0);
      view.unmount();
    }
  } finally {
    rect.mockRestore();
    now.mockRestore();
    if (original) Object.defineProperty(HTMLElement.prototype, "offsetTop", original);
    delete (Element.prototype as Partial<Element>).animate;
  }
});

it("reads again every minute (60s plus jitter)", () => {
  expect(nextReadDelay(() => 0)).toBe(60000);
  expect(nextReadDelay(() => 0.999)).toBeLessThan(90000);
});

it("does not claim hidden ranks or draw login rows for short/empty answers", async () => {
  stub(fans([fanRow(1), fanRow(2)]), creators({ rows: [] }));
  render(<HomeRankingCard locale="ko" />);
  await screen.findByText("팬1");
  expect(screen.queryByRole("link", { name: "로그인하고 보기" })).toBeNull();
  expect(screen.queryByText(/6~10/)).toBeNull();
});

it("highlights only a changed score once for 480ms and skips reduced motion", async () => {
  const rect = visibleRows();
  auth.value = { ...auth.value, authenticated: true, user: { id: "viewer" } };
  const animate = vi.fn((_frames: Keyframe[], _duration: number) => ({ cancel() {} }));
  Element.prototype.animate = animate as unknown as typeof Element.prototype.animate;
  const now = vi.spyOn(Date, "now");
  let clock = Date.parse("2026-11-08T03:00:00Z"); now.mockImplementation(() => clock);
  const flashes = () => animate.mock.calls.filter(([, duration]) => duration === 480);
  try {
    for (const reduced of [false, true]) {
      clearResources(); animate.mockClear(); window.localStorage.clear();
      vi.stubGlobal("matchMedia", () => ({ matches: reduced, addEventListener() {}, removeEventListener() {} }));
      let answer = fans([fanRow(1, { nickname: "가" }), fanRow(2, { nickname: "나" })]);
      vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL) => Response.json(String(url).includes("kind=fans") ? answer : creators())));
      const view = render(<HomeRankingCard locale="ko" />);
      await screen.findByText("가");
      armReread(view);
      expect(flashes()).toHaveLength(0); // the first look flashes nothing
      expect(view.container.querySelector("[data-flash]")).toBeNull();
      animate.mockClear();
      answer = fans([fanRow(1, { nickname: "가" }), fanRow(2, { nickname: "나", hearts: 99, score: 99 })]);
      clock += 11 * 60 * 1000;
      document.dispatchEvent(new Event("visibilitychange"));
      await waitFor(() => expect(view.container.querySelectorAll("li[data-row='fan-rank']")[1]?.querySelector("[data-metric]")?.getAttribute("aria-label")).toContain("99"));
      expect(flashes()).toHaveLength(reduced ? 0 : 1);
      if (!reduced) {
        expect(flashes()[0]?.[0]).toEqual([{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 0 }]);
        expect(animate.mock.contexts[animate.mock.calls.indexOf(flashes()[0]!)]).toBe(view.container.querySelectorAll("li[data-row='fan-rank'] [data-score-highlight]")[1]);
      }
      view.unmount();
    }
  } finally {
    rect.mockRestore();
    now.mockRestore();
    delete (Element.prototype as Partial<Element>).animate;
  }
});

it("제보 197331: on the today list another fan's stamp cell is a dash, like the row's hidden number (12/03 196844); my own row shows mine", async () => {
  const answers = { all: fans([fanRow(1, { nickname: "가" }), fanRow(2, { nickname: "나", isMe: true })]), day: fans([fanRow(1, { nickname: "가", score: 5 }), fanRow(2, { nickname: "나", isMe: true, score: 3 })]) };
  vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL) => Response.json(String(url).includes("kind=fans") ? (String(url).includes("period=day") ? answers.day : answers.all) : creators())));
  const { container } = render(<HomeRankingCard locale="ko" />);
  await screen.findByText("가");
  fireEvent.click(screen.getAllByRole("button", { name: "오늘" }).find((b) => b.closest("nav"))!);
  await waitFor(() => expect(container.querySelector("[data-column='fans'] [data-me] img[data-unit='stamps']")).not.toBeNull());
  const stampCell = (row: Element) => { fireEvent.click(row.querySelector("button")!); return row.querySelectorAll("[data-rank-panel] dd")[3]!.textContent; };
  const rows = container.querySelectorAll("[data-column='fans'] [data-row='fan-rank']");
  expect(stampCell(rows[0]!)).toBe("—");
  expect(stampCell(rows[1]!)).toBe("3");
});

it("a period change is not a value change: no flash (and no move) when the tabs switch to an answer the cache already holds", async () => {
  auth.value = { ...auth.value, authenticated: true, user: { id: "viewer" } };
  const animate = vi.fn(() => ({ cancel() {} }) as unknown as Animation);
  Element.prototype.animate = animate;
  try {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    const answers = { all: fans([fanRow(1, { nickname: "가" }), fanRow(2, { nickname: "나" })]), day: fans([fanRow(1, { nickname: "가", hearts: 2, score: 2 }), fanRow(2, { nickname: "나", hearts: 1, score: 1 })]) };
    vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL) => Response.json(String(url).includes("kind=fans") ? (String(url).includes("period=day") ? answers.day : answers.all) : creators())));
    render(<HomeRankingCard locale="ko" />);
    await screen.findByText("가");
    const visit = async (names: string[]) => { for (const name of names) {
      fireEvent.click(screen.getAllByRole("button", { name }).find((b) => b.closest("nav"))!);
      await waitFor(() => expect(screen.getAllByText("가").length).toBeGreaterThan(0));
    } };
    await visit(["오늘", "누적"]); // the first look at each period is its own first visit
    animate.mockClear();
    await visit(["오늘", "누적", "오늘", "누적"]);
    expect(animate).not.toHaveBeenCalled();
  } finally {
    delete (Element.prototype as Partial<Element>).animate;
  }
});

it("first look: rows come in top first (90ms apart), a period switch does not replay it, and nothing rings — not even after the shared places (1,2,2,2) became 1,2,3,4", async () => {
  const rect = visibleRows();
  const animate = vi.fn(() => ({ cancel() {} }) as unknown as Animation);
  Element.prototype.animate = animate;
  const calls = (part: string) => animate.mock.calls.filter(call => JSON.stringify(call).includes(part));
  const rings = () => calls("accent-line").length;
  try {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    // The memory a visitor kept from before 11/13 04:34 (v2, shared places): it must not read as movement.
    window.localStorage.setItem("kyaa:rank-seen2:fans:points:all", JSON.stringify({ v: { "n:가": 50, "n:나": 20, "n:다": 20, "n:라": 20 }, r: { "n:가": 1, "n:나": 2, "n:다": 2, "n:라": 2 } }));
    const body = fans([fanRow(1, { nickname: "가", points: 50 }), fanRow(2, { nickname: "나", points: 20 }), fanRow(3, { nickname: "다", points: 20 }), fanRow(4, { nickname: "라", points: 20 })]);
    vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL) => Response.json(String(url).includes("kind=fans") ? body : { ...creators(), rows: [] })));
    const { container } = render(<HomeRankingCard locale="ko" />);
    await screen.findByText("가");
    expect(rings()).toBe(0);
    expect(container.querySelector("li[data-row='fan-rank'] [data-delta-cell]")).toBeNull();
    const entrance = calls("translateY(8px)").map(call => (call as unknown as [unknown, { delay?: number; duration: number }])[1]);
    expect(entrance.map(timing => timing.delay)).toEqual([0, 90, 180, 270]);
    expect(entrance.every(timing => timing.duration === 200)).toBe(true);
    animate.mockClear();
    for (const name of ["오늘", "누적"]) {
      fireEvent.click(screen.getAllByRole("button", { name }).find((b) => b.closest("nav"))!);
      await waitFor(() => expect(screen.getAllByText("가").length).toBeGreaterThan(0));
    }
    expect(calls("translateY(8px)")).toHaveLength(0);
    expect(rings()).toBe(0);
  } finally {
    rect.mockRestore();
    delete (Element.prototype as Partial<Element>).animate;
  }
});

it("reduced motion: the rows are drawn at once, no entrance", async () => {
  const animate = vi.fn(() => ({ cancel() {} }) as unknown as Animation);
  Element.prototype.animate = animate;
  try {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    stub(fans([fanRow(1, { nickname: "가" }), fanRow(2, { nickname: "나" })]));
    render(<HomeRankingCard locale="ko" />);
    await screen.findByText("가");
    expect(animate).not.toHaveBeenCalled();
  } finally {
    delete (Element.prototype as Partial<Element>).animate;
  }
});

it("shows stamps as the stamp asset and likes as the outlined star (never a heart), never the letter P or the word", async () => {
  stub(fans([fanRow(1, { nickname: "가", score: 7480 })]), creators({ rows: [creatorRow(1, { slug: "elina", name: "엘리나", likes: 105 })] }));
  const { container } = render(<HomeRankingCard locale="ko" />);
  await screen.findByText("가");
  const main = (kind: string) => container.querySelector(`li[data-row='${kind}-rank'] [data-metric]`) as HTMLElement;
  expect(main("fan").querySelector("img[data-unit='stamps']")).toHaveAttribute("src", expect.stringContaining("/images/stamps/stamp-count-v2.svg"));
  expect(main("fan")).toHaveAttribute("aria-label", "스탬프 7,480개");
  expect(main("fan").textContent).toBe("7,480");
  expect(main("creator").querySelector("[data-unit='likes'][data-icon='star']")).not.toBeNull();
  expect(main("creator").querySelector("[data-icon='thumbs-up'], img")).toBeNull();
  expect(main("creator").textContent).toBe("105");
});

it("a zero value is told in the muted colour, a real count is not", async () => {
  stub(fans([fanRow(1, { nickname: "가", points: 3 })]), creators({ rows: [creatorRow(1, { slug: "a", name: "에이", likes: 2 }), creatorRow(2, { slug: "b", name: "비", likes: 0 })] }));
  const { container } = render(<HomeRankingCard locale="ko" />);
  await screen.findByText("에이");
  const zero = [...container.querySelectorAll("li[data-row='creator-rank'] [data-metric]")].map((node) => node.hasAttribute("data-zero"));
  expect(zero).toEqual([false, true]);
});

it("shows ▲▼ for a row that moved since the visitor last looked, and nothing for a row they had not seen", async () => {
  window.localStorage.setItem("kyaa:rank-seen3:fans:stamps:all", JSON.stringify({ v: { "n:가": 50, "n:나": 40 }, r: { "n:가": 2, "n:나": 1 } }));
  const answer = fans([fanRow(1, { nickname: "가", score: 50 }), fanRow(2, { nickname: "나", score: 40 }), fanRow(3, { nickname: "다", score: 30 })]);
  vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL) => Response.json(String(url).includes("kind=fans") ? answer : { ...creators(), rows: [] })));
  const { container } = render(<HomeRankingCard locale="ko" />);
  await screen.findByText("가");
  const mark = (name: string) => container.querySelector(`li[data-row='fan-rank']:has([title='${name}']) [data-delta-cell]`);
  expect(mark("가")?.getAttribute("aria-label")).toBe("1계단 올라감");
  expect(mark("나")?.getAttribute("aria-label")).toBe("1계단 내려감");
  expect(mark("다")).toBeNull();
});

it("the opened fan row shows the grade (badge and name), and a row without a grade keeps its place", async () => {
  stub(fans([fanRow(1, { tier: "Gold" }), fanRow(2, { tier: null })]));
  const { container } = render(<HomeRankingCard locale="ko" />);
  await screen.findAllByText("팬1");
  const rows = container.querySelectorAll("[data-row='fan-rank']");
  fireEvent.click(rows[0]!.querySelector("button")!);
  const panel = rows[0]!.querySelector("[data-rank-panel]")!;
  expect(panel.textContent).toContain("등급");
  expect(panel.textContent).toContain("골드");
  expect(panel.querySelector("img")).not.toBeNull();
  fireEvent.click(rows[1]!.querySelector("button")!);
  expect(rows[1]!.querySelector("[data-rank-panel]")!.textContent).toContain("등급—");
});

it("a value that changes on a later read rolls (no invented increase); the first answer shows at once", async () => {
  const animate = vi.fn(() => ({ cancel() {} }) as unknown as Animation);
  Element.prototype.animate = animate;
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  try {
    clearResources();
    let answer = fans([fanRow(1, { nickname: "가", score: 120 })]);
    vi.stubGlobal("fetch", vi.fn(async (url: RequestInfo | URL) => Response.json(String(url).includes("kind=fans") ? answer : creators())));
    const view = render(<HomeRankingCard locale="ko" />);
    await screen.findByText("가");
    armReread(view);
    expect(animate.mock.calls.filter(call => JSON.stringify(call).includes("%)"))).toHaveLength(0);
    answer = fans([fanRow(1, { nickname: "가", score: 123 })]);
    const base = Date.now();
    const now = vi.spyOn(Date, "now");
    now.mockImplementation(() => base + 11 * 60 * 1000);
    document.dispatchEvent(new Event("visibilitychange"));
    await waitFor(() => expect(view.container.querySelector("[data-row='fan-rank'] [data-metric] [role='img']")?.getAttribute("aria-label")).toBe("123"));
    expect(animate.mock.calls.filter(call => JSON.stringify(call).includes("%)")).length).toBeGreaterThan(0);
    now.mockRestore();
  } finally { delete (Element.prototype as Partial<Element>).animate; }
});
