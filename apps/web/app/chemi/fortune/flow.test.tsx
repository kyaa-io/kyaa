import { renderToString } from "react-dom/server";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { showFanToast } from "@/components/fan-ui/fan-toast";
import { FortuneFlow } from "./flow";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import en from "@/features/chemi/i18n/locales/en/chemi.json";
import { todayKst } from "./reading";
import ko from "@/features/chemi/i18n/locales/ko/chemi.json";

const { session, login, getAccessToken } = vi.hoisted(() => ({
  session: { authenticated: true },
  login: vi.fn(),
  getAccessToken: vi.fn(async () => "session"),
}));
vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({
    ready: true,
    authenticated: session.authenticated,
    login,
    user: { id: "member" },
    getAccessToken,
  }),
}));
vi.mock("@/components/fan-ui/fan-toast", () => ({ showFanToast: vi.fn() }));
vi.mock("@/components/fan-ui/reward-celebration", () => ({
  celebrateReward: vi.fn(),
}));

const reading = {
  readingId: "reading",
  kstDate: todayKst(),
  styled: null,
  replayed: false,
  reward: { points: 3 },
  result: {
    locked: false,
    chart: { pillars: { year: { heavenlyStem: "병", earthlyBranch: "오" }, month: { heavenlyStem: "경", earthlyBranch: "자" }, day: { heavenlyStem: "을", earthlyBranch: "유" }, hour: null }, timeKnown: false, termBoundary: false, locked: [], lockReason: null, solarTerm: null },
    score: 82,
    grade: { name: "좋은 날" },
    fields: { fandom: 91, people: 88, money: 71, rest: 80, work: 85, love: 78 },
    periods: { morning: 84, afternoon: 72, night: 88 },
    evidence: {
      dayPillar: "을미",
      yearPillar: "병오",
      relation: "무관",
      stage: "쇠",
      spirit: "화개살",
      tenGod: "식신",
      useful: "목",
      timeBasis: "시주 포함",
    },
    luck: {
      color: "초록",
      number: 3,
      direction: "동",
      item: "나무 연필",
      luckyHour: { start: 9, end: 11 },
      restHour: null,
    },
  },
};

beforeEach(() => window.history.replaceState(null, "", "/chemi/fortune"));
afterEach(() => {
  session.authenticated = true;
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

it("asks guests to log in instead of requesting a reading", async () => {
  session.authenticated = false;
  const request = vi.fn(async () => Response.json({ participation: null }));
  vi.stubGlobal("fetch", request);
  render(<FortuneFlow locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "로그인 후 계속" }));
  expect(await screen.findByText("운세를 보려면 로그인해 주세요.")).toBeVisible();
  expect(request.mock.calls.flat()).not.toContain("/api/chemi/readings");
});

it("saves the reading once and opens the interactive natal chart", async () => {
  const request = vi.fn(async (path: string) =>
    path === "/api/chemi/readings"
      ? Response.json(reading)
      : Response.json({ participation: { period: "today", count: 128 } }),
  );
  vi.stubGlobal("fetch", request);
  render(<FortuneFlow locale="ko" />);
  expect(await screen.findByText("오늘 128명이 봤어요")).toBeVisible();
  const entryCount = window.history.length;
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  expect(await screen.findByText("내 만세력과 오늘", {}, { timeout: 3000 })).toBeVisible();
  expect(window.location.search).toContain("step=result");
  expect(window.location.search).toContain("r=reading");
  expect(request.mock.calls.filter(([path]) => path === "/api/chemi/readings")).toHaveLength(1);
  expect(window.history.length).toBe(entryCount);
  fireEvent.click(screen.getByRole("button", { name: "을 (乙) · 일간" }));
  expect(await screen.findByRole("dialog", { name: "을 (乙) · 일간" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "닫기" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});

it("opens the birth sheet when the profile has no birth yet", async () => {
  const request = vi.fn(async (path: string) =>
    path === "/api/chemi/readings"
      ? Response.json({ error: { code: "CHEMI_BIRTH_REQUIRED" } }, { status: 409 })
      : Response.json({ participation: null }),
  );
  vi.stubGlobal("fetch", request);
  render(<FortuneFlow locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  await waitFor(() => expect(screen.getByRole("dialog", { name: "생일 정보" })).toBeVisible());
  expect(screen.getByRole("button", { name: "다음" })).toBeDisabled();
});

const stored = (patch: object = {}) => ({
  ...reading,
  content: "fortune",
  kind: "daily",
  kstDate: todayKst(),
  ...patch,
});

function restoreFetch(detail: () => Response) {
  return vi.fn(async (path: string) =>
    path.startsWith("/api/chemi/readings/")
      ? detail()
      : Response.json({ participation: null }),
  );
}

it("opens the result straight from a restored talk address without history entries", async () => {
  window.history.replaceState(null, "", "/chemi/fortune?step=talk-2&c=changha&r=reading");
  vi.stubGlobal("fetch", restoreFetch(() => Response.json(stored())));
  const go = vi.spyOn(window.history, "go");
  render(<FortuneFlow locale="ko" />);
  expect(await screen.findByText("내 만세력과 오늘")).toBeVisible();
  await waitFor(() => expect(window.location.search).toContain("step=result"));
  expect(go).not.toHaveBeenCalled();
  go.mockRestore();
});

it("sends a restored reading from another day or another content back to the entrance", async () => {
  for (const patch of [{ kstDate: "2020-01-01" }, { content: "saju" }, { kind: "first" }]) {
    window.history.replaceState(null, "", "/chemi/fortune?step=talk-1&c=changha&r=reading");
    vi.stubGlobal("fetch", restoreFetch(() => Response.json(stored(patch))));
    const { unmount } = render(<FortuneFlow locale="ko" />);
    await waitFor(() => expect(showFanToast).toHaveBeenCalled());
    expect(window.location.search).not.toContain("step=");
    expect(screen.getByRole("button", { name: "응, 봐 줘" })).toBeVisible();
    unmount();
    vi.clearAllMocks();
  }
});

it("sends a restored reading without result fields back to the entrance", async () => {
  window.history.replaceState(null, "", "/chemi/fortune?step=talk-1&c=changha&r=reading");
  vi.stubGlobal("fetch", restoreFetch(() => Response.json(stored({ result: { locked: false, score: 1 } }))));
  render(<FortuneFlow locale="ko" />);
  await waitFor(() => expect(showFanToast).toHaveBeenCalled());
  expect(window.location.search).not.toContain("step=");
});

it.each([
  { stage: ["쇠"] },
  { spirit: ["화개살"] },
])("returns to the entrance when a stored reading has invalid evidence %j", async (patch) => {
  window.history.replaceState(null, "", "/chemi/fortune?step=talk-1&c=changha&r=reading");
  const result = { ...reading.result, evidence: { ...reading.result.evidence, ...patch } };
  vi.stubGlobal("fetch", restoreFetch(() => Response.json(stored({ result }))));
  render(<FortuneFlow locale="ko" />);
  await waitFor(() => expect(showFanToast).toHaveBeenCalledWith({
    title: "오늘의 운세 결과가 아니라 처음 화면으로 돌아왔어요.",
  }));
  expect(await screen.findByRole("button", { name: "응, 봐 줘" })).toBeVisible();
  expect(window.location.search).not.toContain("step=");
});

it("tells an expired login apart from a service refusal", async () => {
  const request = (status: number, code: string) =>
    vi.fn(async (path: string) =>
      path === "/api/chemi/readings"
        ? Response.json({ error: { code } }, { status })
        : Response.json({ participation: null }),
    );
  vi.stubGlobal("fetch", request(401, "UNAUTHORIZED"));
  const first = render(<FortuneFlow locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  expect(await screen.findByText("로그인이 만료됐어요.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "로그인" }));
  expect(login).toHaveBeenCalled();
  first.unmount();

  vi.stubGlobal("fetch", request(503, "CHEMI_UNAVAILABLE"));
  render(<FortuneFlow locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  expect(await screen.findByText("운세를 불러오지 못했어요.")).toBeVisible();
  expect(screen.getByRole("button", { name: "다시 시도" })).toBeVisible();
});

it("ignores a calculation that finishes after the member went back", async () => {
  let finish: (response: Response) => void = () => {};
  const request = vi.fn((path: string) =>
    path === "/api/chemi/readings"
      ? new Promise<Response>((resolve) => (finish = resolve))
      : Promise.resolve(Response.json({ participation: null })),
  );
  vi.stubGlobal("fetch", request);
  render(<FortuneFlow locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  await waitFor(() => expect(window.location.search).toContain("step=calc"));
  window.history.replaceState(null, "", "/chemi/fortune?c=changha");
  window.dispatchEvent(new PopStateEvent("popstate"));
  finish(Response.json(reading));
  await new Promise((resolve) => setTimeout(resolve, 1500));
  expect(window.location.search).not.toContain("step=");
  expect(screen.getByRole("button", { name: "응, 봐 줘" })).toBeVisible();
});

const failWith = (status: number, code: string) =>
  vi.fn(async (path: string) =>
    path === "/api/chemi/readings"
      ? Response.json({ error: { code } }, { status })
      : Response.json({ participation: null }),
  );

it("does not ask a closed account to log in again", async () => {
  vi.stubGlobal("fetch", failWith(403, "CHEMI_ACCOUNT_CLOSED"));
  render(<FortuneFlow locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  expect(await screen.findByText("운세를 불러오지 못했어요.")).toBeVisible();
  expect(screen.queryByText("로그인이 만료됐어요.")).toBeNull();
});

it("still treats a forbidden login token as an expired login", async () => {
  vi.stubGlobal("fetch", failWith(403, "VERIFIED_EMAIL_REQUIRED"));
  render(<FortuneFlow locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  expect(await screen.findByText("로그인이 만료됐어요.")).toBeVisible();
});

it("shows a failure instead of crashing when a new reading has no lucky data", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) =>
      path === "/api/chemi/readings"
        ? Response.json({ ...reading, result: { ...reading.result, luck: null } })
        : Response.json({ participation: null }),
    ),
  );
  render(<FortuneFlow locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  expect(await screen.findByText("운세를 불러오지 못했어요.")).toBeVisible();
  expect(screen.getByRole("button", { name: "다시 시도" })).toBeVisible();
});

it("rejects a new reading whose display or detail field has the wrong type", async () => {
  const wrong = [
    { luck: { ...reading.result.luck, color: { name: "초록" } } },
    { luck: { ...reading.result.luck, number: "3" } },
    { luck: { ...reading.result.luck, restHour: { start: "a", end: 1 } } },
    { evidence: { ...reading.result.evidence, yearPillar: { cycle: 1 } } },
    { evidence: { ...reading.result.evidence, useful: undefined } },
    { evidence: { ...reading.result.evidence, stage: ["쇠"] } },
    { evidence: { ...reading.result.evidence, spirit: ["화개살"] } },
    { evidence: { ...reading.result.evidence, spirit: { toString: "화개살" } } },
  ];
  for (const patch of wrong) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string) =>
        path === "/api/chemi/readings"
          ? Response.json({ ...reading, result: { ...reading.result, ...patch } })
          : Response.json({ participation: null }),
      ),
    );
    const { unmount } = render(<FortuneFlow locale="ko" />);
    fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
    expect(await screen.findByText("운세를 불러오지 못했어요.")).toBeVisible();
    unmount();
    window.history.replaceState(null, "", "/chemi/fortune");
  }
});

it("rejects a reading whose headline or reward fields are not text and numbers", async () => {
  for (const patch of [{ styled: { headline: { a: 1 } } }, { reward: { exp: { a: 1 } } }]) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string) =>
        path === "/api/chemi/readings"
          ? Response.json({ ...reading, ...patch })
          : Response.json({ participation: null }),
      ),
    );
    const { unmount } = render(<FortuneFlow locale="ko" />);
    fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
    expect(await screen.findByText("운세를 불러오지 못했어요.")).toBeVisible();
    unmount();
    window.history.replaceState(null, "", "/chemi/fortune");
  }
});

it("sends a restored reading without lucky data back to the entrance", async () => {
  window.history.replaceState(null, "", "/chemi/fortune?step=talk-4&c=changha&r=reading");
  vi.stubGlobal(
    "fetch",
    restoreFetch(() => Response.json(stored({ result: { ...reading.result, luck: null } }))),
  );
  render(<FortuneFlow locale="ko" />);
  await waitFor(() => expect(showFanToast).toHaveBeenCalled());
  expect(window.location.search).not.toContain("step=");
  expect(screen.getByRole("button", { name: "응, 봐 줘" })).toBeVisible();
});

it("shows the saved date of a new reading, not the time it was drawn", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) =>
      path === "/api/chemi/readings"
        ? Response.json({ ...reading, kstDate: "2030-01-02" })
        : Response.json({ participation: null }),
    ),
  );
  render(<FortuneFlow locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  expect(await screen.findByText(/^2030\.01\.02/, {}, { timeout: 3000 })).toBeVisible();
});

it("rejects a new reading that has no saved date", async () => {
  const { kstDate: _omit, ...undated } = reading;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) =>
      path === "/api/chemi/readings"
        ? Response.json(undated)
        : Response.json({ participation: null }),
    ),
  );
  render(<FortuneFlow locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  expect(await screen.findByText("운세를 불러오지 못했어요.")).toBeVisible();
});

it("resumes the calculation when the member goes back and then forward during it", async () => {
  const request = vi.fn(async (path: string) =>
    path === "/api/chemi/readings"
      ? Response.json(reading)
      : Response.json({ participation: null }),
  );
  vi.stubGlobal("fetch", request);
  render(<FortuneFlow locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  await waitFor(() => expect(window.location.search).toContain("step=calc"));
  window.history.replaceState(null, "", "/chemi/fortune?c=changha");
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.history.replaceState({ fortuneDepth: 1 }, "", "/chemi/fortune?step=calc&c=changha");
  window.dispatchEvent(new PopStateEvent("popstate"));
  expect(await screen.findByText("내 만세력과 오늘", {}, { timeout: 4000 })).toBeVisible();
  expect(window.location.search).toContain("step=result");
  expect(request.mock.calls.filter(([path]) => path === "/api/chemi/readings").length).toBeGreaterThanOrEqual(2);
});

it("does not turn a new calculation for another character into the earlier result when going back and forward", async () => {
  let second: (response: Response) => void = () => {};
  let calls = 0;
  const request = vi.fn((path: string) => {
    if (path !== "/api/chemi/readings") return Promise.resolve(Response.json({ participation: null }));
    calls += 1;
    return calls === 1
      ? Promise.resolve(Response.json(reading))
      : new Promise<Response>((resolve) => (second = resolve));
  });
  vi.stubGlobal("fetch", request);
  window.history.replaceState(null, "", "/chemi/fortune?c=changha");
  render(<FortuneFlow locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  expect(await screen.findByText("내 만세력과 오늘", {}, { timeout: 3000 })).toBeVisible();
  // 다른 최애로 바꿔 새 계산을 시작한다. 응답은 아직 오지 않았다.
  window.history.replaceState(null, "", "/chemi/fortune?c=changha");
  window.dispatchEvent(new PopStateEvent("popstate"));
  fireEvent.click(await screen.findByRole("button", { name: "엘리나" }));
  const other = new URLSearchParams(window.location.search).get("c");
  expect(other).not.toBe("changha");
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  await waitFor(() => expect(window.location.search).toContain("step=calc"));
  const calcUrl = window.location.search;
  // 응답 전에 뒤로 갔다가 앞으로 간다.
  window.history.replaceState(null, "", `/chemi/fortune?c=${other}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.history.replaceState({ fortuneDepth: 1 }, "", `/chemi/fortune${calcUrl}`);
  window.dispatchEvent(new PopStateEvent("popstate"));
  await waitFor(() => expect(calls).toBe(3));
  expect(window.location.search).not.toContain("r=reading&step=talk");
  expect(new URLSearchParams(window.location.search).get("c")).toBe(other);
  second(Response.json({ ...reading, readingId: "other-reading" }));
  await waitFor(() => expect(window.location.search).toContain("r=other-reading"), { timeout: 4000 });
});

it("shows a loading shape, not the entrance, while a restored address loads", async () => {
  window.history.replaceState(null, "", "/chemi/fortune?step=talk-2&c=changha&r=reading");
  let finish: (response: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn((path: string) =>
      path.startsWith("/api/chemi/readings/")
        ? new Promise<Response>((resolve) => (finish = resolve))
        : Promise.resolve(Response.json({ participation: null })),
    ),
  );
  render(<FortuneFlow locale="ko" restoring />);
  expect(screen.queryByRole("button", { name: "응, 봐 줘" })).toBeNull();
  await waitFor(() => expect(finish).not.toBe(undefined));
  await waitFor(() => finish(Response.json(stored())));
  expect(await screen.findByText("내 만세력과 오늘")).toBeVisible();
  expect(screen.queryByRole("button", { name: "응, 봐 줘" })).toBeNull();
});

it("calls the signed-in fan by nickname in the first line (DF-FORT-008)", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) =>
      path === "/api/me/profile"
        ? Response.json({ profile: { nickname: "별빛토끼" } })
        : Response.json({ participation: null }),
    ),
  );
  render(<FortuneFlow locale="ko" />);
  expect(await screen.findByText("별빛토끼, 구름 위까지 올라왔네? 오늘 운세 내가 봐 줄게, 기대해.")).toBeVisible();
});

it("keeps the shared first line when the fan has no nickname", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (path: string) =>
      path === "/api/me/profile" ? Response.json({ profile: { nickname: null } }) : Response.json({ participation: null }),
    ),
  );
  render(<FortuneFlow locale="ko" />);
  expect(await screen.findByText("구름 위까지 올라왔네? 오늘 운세 내가 봐 줄게, 기대해.")).toBeVisible();
});

it("writes the result body in the chosen favorite's voice (DF-FORT-001)", async () => {
  const body = async (character: string) => {
    window.history.replaceState(null, "", `/chemi/fortune?step=result&c=${character}&r=reading`);
    vi.stubGlobal("fetch", restoreFetch(() => Response.json(stored())));
    const { unmount, container } = render(<FortuneFlow locale="ko" />);
    await screen.findByText("오늘의 흐름", {}, { timeout: 3000 });
    const flow = [...container.querySelectorAll("section")].find((node) => node.textContent?.startsWith("오늘의 흐름"));
    const text = flow?.querySelector("p")?.textContent ?? "";
    unmount();
    return text;
  };
  const lines = [await body("changha"), await body("elina"), await body("yuna"), await body("dosa")];
  expect(new Set(lines).size).toBe(4);
  expect(lines[3]).toContain("이오.");
  for (const line of lines) expect(line).not.toMatch(/일진|일간|식신/);
});

const introFiles = [["changha", "changha-photo-to-character-v1"], ["elina", "elina-photo-to-character-v2"], ["yuna", "yuna-photo-to-character-v2"]];
/** 입장 화면의 변신 영상 시험용 환경. reduce 는 동작 줄이기, wide 는 1440 같은 넓은 화면. */
function stubIntroEnvironment(options: { reduce?: boolean; wide?: boolean; autoplay?: boolean } = {}) {
  sessionStorage.clear();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private callback: IntersectionObserverCallback) {}
    observe() { this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
    disconnect() {}
    unobserve() {}
  });
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduce") ? Boolean(options.reduce) : query.includes("min-width") ? Boolean(options.wide) : false,
    addEventListener() {},
    removeEventListener() {},
  }));
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue("maybe");
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    if (options.autoplay !== false) queueMicrotask(() => this.dispatchEvent(new Event("playing")));
    return Promise.resolve();
  });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ participation: null })));
}
const introCard = (view: ReturnType<typeof render>) => view.container.querySelector("[data-fortune-flow] section")!.parentElement!;

it("lays each creator's photo-to-character video, shipped as an MP4 and WebM pair, over the entrance art", async () => {
  // SceneVideo 는 보일 때만 주소를 싣는다.
  stubIntroEnvironment({ autoplay: false });
  for (const [character, file] of introFiles) {
    window.history.replaceState(null, "", `/chemi/fortune?c=${character}`);
    const view = render(<FortuneFlow locale="ko" />);
    const base = `/public-assets/cms-assets/chemi/video/${file}`;
    await waitFor(() => expect(view.container.querySelector("video[data-once]")?.getAttribute("src")).toBe(`${base}.mp4`));
    for (const ext of [".mp4", ".webm"]) expect(existsSync(join(__dirname, "../../../public", base + ext)), base + ext).toBe(true);
    view.unmount();
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("shows the entrance line at once under reduced motion and on a wide screen, for every creator", async () => {
  for (const options of [{ reduce: true }, { wide: true }]) {
    stubIntroEnvironment(options);
    for (const [character] of introFiles) {
      window.history.replaceState(null, "", `/chemi/fortune?c=${character}`);
      const view = render(<FortuneFlow locale="ko" />);
      await waitFor(() => expect(introCard(view)).not.toHaveAttribute("data-intro-hold"));
      expect(view.container.querySelector("video[data-playing]")).toBeNull();
      view.unmount();
    }
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it("shows the entrance line when the video fails to load", async () => {
  stubIntroEnvironment();
  window.history.replaceState(null, "", "/chemi/fortune?c=changha");
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    queueMicrotask(() => this.dispatchEvent(new Event("error")));
    return Promise.resolve();
  });
  const view = render(<FortuneFlow locale="ko" />);
  await waitFor(() => expect(introCard(view)).not.toHaveAttribute("data-intro-hold"));
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("shows the entrance line at once when play() is refused, and never lets a late video cover the art afterwards", async () => {
  stubIntroEnvironment();
  window.history.replaceState(null, "", "/chemi/fortune?c=elina");
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.reject(new DOMException("blocked", "NotAllowedError")));
  const view = render(<FortuneFlow locale="ko" />);
  await waitFor(() => expect(introCard(view)).not.toHaveAttribute("data-intro-hold"));
  const video = view.container.querySelector("video[data-once]")!;
  fireEvent(video, new Event("playing"));
  expect(video).not.toHaveAttribute("data-playing");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("shows the entrance line after the start wait when the video is slow, and a late playing event does not bring the photo back", async () => {
  stubIntroEnvironment({ autoplay: false });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => new Promise(() => {}));
  vi.useFakeTimers({ shouldAdvanceTime: false });
  try {
    window.history.replaceState(null, "", "/chemi/fortune?c=yuna");
    const view = render(<FortuneFlow locale="ko" />);
    await act(async () => {});
    expect(introCard(view)).toHaveAttribute("data-intro-hold");
    await act(async () => { vi.advanceTimersByTime(2400); });
    expect(introCard(view)).toHaveAttribute("data-intro-hold");
    await act(async () => { vi.advanceTimersByTime(200); });
    expect(introCard(view)).not.toHaveAttribute("data-intro-hold");
    const video = view.container.querySelector("video[data-once]")!;
    await act(async () => { video.dispatchEvent(new Event("playing")); });
    expect(video).not.toHaveAttribute("data-playing");
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  }
});

it("keeps the entrance line hidden while the photo-to-character video plays, then shows it once the video ends", async () => {
  // 영상 앞 2초는 실제 사진이라 '구름에 올라왔다' 대사가 먼저 뜨면 어긋난다.
  stubIntroEnvironment();
  for (const [character] of introFiles) {
    window.history.replaceState(null, "", `/chemi/fortune?c=${character}`);
    const view = render(<FortuneFlow locale="ko" />);
    const video = await waitFor(() => {
      const found = view.container.querySelector("video[data-once][data-playing]");
      expect(found).not.toBeNull();
      return found!;
    });
    expect(introCard(view)).toHaveAttribute("data-intro-hold");
    expect(introCard(view).querySelector("section")).not.toBeNull();
    fireEvent(video, new Event("ended"));
    await waitFor(() => expect(introCard(view)).not.toHaveAttribute("data-intro-hold"));
    // 두 번째 방문: 영상을 건너뛰고 바로 보인다.
    view.unmount();
    const again = render(<FortuneFlow locale="ko" />);
    await waitFor(() => expect(introCard(again)).not.toHaveAttribute("data-intro-hold"));
    again.unmount();
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("renders the selected favorite before hydration", () => {
  const html = renderToString(<FortuneFlow locale="ko" initialCharacter="yuna" />);
  expect(html).toContain("fortune-yuna-v2.webp");
});

it("switches to another favorite from the result's avatar rail without a reload, and back returns to the result", async () => {
  // 결과 위 최애 줄은 같은 경로로 가는 링크라, 흐름이 주소를 처음 한 번만 읽으면 화면이 그대로 남았다(DOGFOOD-CHEMI-DEV-1227PM #1).
  window.history.replaceState(null, "", "/chemi/fortune?c=changha");
  const request = vi.fn(async (path: string) =>
    path === "/api/chemi/readings"
      ? Response.json(reading)
      : Response.json({ participation: null }),
  );
  vi.stubGlobal("fetch", request);
  render(<FortuneFlow locale="ko" initialCharacter="changha" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  expect(await screen.findByText("내 만세력과 오늘", {}, { timeout: 3000 })).toBeVisible();
  const entryCount = window.history.length;
  fireEvent.click(screen.getByRole("link", { name: "엘리나" }));
  await waitFor(() => expect(document.querySelector("[data-fortune-flow='enter']")).not.toBeNull());
  expect(screen.queryByText("내 만세력과 오늘")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "엘리나" })).toHaveAttribute("aria-pressed", "true");
  const params = new URLSearchParams(window.location.search);
  expect(params.get("c")).toBe("elina");
  expect(params.get("step")).toBeNull();
  expect(params.get("r")).toBeNull();
  expect(window.history.length).toBe(entryCount + 1);
  // 새 최애로 바꾸는 데 다시 받는 요청은 없다(그 최애의 운세는 '응, 봐 줘'로 받는다).
  expect(request.mock.calls.filter(([path]) => path === "/api/chemi/readings")).toHaveLength(1);

  window.history.replaceState(null, "", "/chemi/fortune?c=changha&step=result&r=reading");
  await act(async () => { window.dispatchEvent(new PopStateEvent("popstate")); });
  expect(await screen.findByText("내 만세력과 오늘")).toBeVisible();
});

it("restores the earlier favorite's saved result on back after the new favorite's result replaced it", async () => {
  window.history.replaceState(null, "", "/chemi/fortune?c=changha");
  const request = vi.fn(async (path: string) =>
    path === "/api/chemi/readings"
      ? Response.json(reading)
      : path.startsWith("/api/chemi/readings/")
        ? Response.json(stored())
        : Response.json({ participation: null }),
  );
  vi.stubGlobal("fetch", request);
  render(<FortuneFlow locale="ko" initialCharacter="changha" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  expect(await screen.findByText("내 만세력과 오늘", {}, { timeout: 3000 })).toBeVisible();
  fireEvent.click(screen.getByRole("link", { name: "엘리나" }));
  fireEvent.click(await screen.findByRole("button", { name: "응, 봐 줘" }));
  await waitFor(() => expect(new URLSearchParams(window.location.search).get("step")).toBe("result"), { timeout: 3000 });
  expect(await screen.findByText(/엘리나가 본 나의 오늘/)).toBeVisible();

  window.history.replaceState(null, "", "/chemi/fortune?c=changha&step=result&r=reading");
  await act(async () => { window.dispatchEvent(new PopStateEvent("popstate")); });
  expect(await screen.findByText(/창하가 본 나의 오늘/)).toBeVisible();
  expect(request.mock.calls.map(([path]) => path)).toContain("/api/chemi/readings/reading?c=changha");
  expect(new URLSearchParams(window.location.search).get("c")).toBe("changha");
});

it("ignores a late restore answer once forward was pressed again after back (SWITCH-RESTORE-RACE)", async () => {
  window.history.replaceState(null, "", "/chemi/fortune?c=changha");
  let answerLate: (response: Response) => void = () => {};
  const late = new Promise<Response>((resolve) => { answerLate = resolve; });
  const request = vi.fn(async (path: string) =>
    path === "/api/chemi/readings"
      ? Response.json(reading)
      : path.startsWith("/api/chemi/readings/")
        ? late
        : Response.json({ participation: null }),
  );
  vi.stubGlobal("fetch", request);
  render(<FortuneFlow locale="ko" initialCharacter="changha" />);
  fireEvent.click(screen.getByRole("button", { name: "응, 봐 줘" }));
  expect(await screen.findByText("내 만세력과 오늘", {}, { timeout: 3000 })).toBeVisible();
  fireEvent.click(screen.getByRole("link", { name: "엘리나" }));
  fireEvent.click(await screen.findByRole("button", { name: "응, 봐 줘" }));
  await waitFor(() => expect(new URLSearchParams(window.location.search).get("step")).toBe("result"), { timeout: 3000 });
  expect(await screen.findByText(/엘리나가 본 나의 오늘/)).toBeVisible();
  const elinaUrl = `${window.location.pathname}${window.location.search}`;

  // 뒤로: 창하의 저장된 결과를 불러오는 요청이 나가지만 아직 답이 없다.
  window.history.replaceState(null, "", "/chemi/fortune?c=changha&step=result&r=reading");
  await act(async () => { window.dispatchEvent(new PopStateEvent("popstate")); });
  await waitFor(() => expect(request.mock.calls.map(([path]) => path)).toContain("/api/chemi/readings/reading?c=changha"));
  // 앞으로: 답이 오기 전에 엘리나 결과로 돌아온다.
  window.history.replaceState(null, "", elinaUrl);
  await act(async () => { window.dispatchEvent(new PopStateEvent("popstate")); });
  expect(await screen.findByText(/엘리나가 본 나의 오늘/)).toBeVisible();

  // 늦게 온 창하의 답은 화면을 바꾸지 못한다.
  await act(async () => {
    answerLate(Response.json(stored({ result: { ...reading.result, score: 55 } })));
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
  expect(screen.getByText(/엘리나가 본 나의 오늘/)).toBeVisible();
  expect(screen.queryByText(/창하가 본 나의 오늘/)).not.toBeInTheDocument();
  expect(new URLSearchParams(window.location.search).get("c")).toBe("elina");
});
