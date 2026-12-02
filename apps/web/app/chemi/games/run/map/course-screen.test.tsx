import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ANDONG_COURSE } from "@/features/chemi/games/content-course";
import { FPS } from "@/features/chemi/games/engine";
import { runRound } from "@/features/chemi/games/run";
import { play } from "@/features/chemi/games/run-bot";
import { GUEST_KEY } from "./course-data";

const auth = vi.hoisted(() => ({ value: { ready: true, authenticated: false, user: null as null | { id: string }, login: vi.fn(), getAccessToken: async () => "t" } }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => auth.value }));
vi.mock("../render", async (load) => ({ ...await load<typeof import("../render")>(), loadArt: () => new Promise(() => {}) }));
vi.mock("../sound", () => ({ createSound: () => ({ set() {}, music() {}, play() {}, unlock() {}, close() {}, visibility() {}, watch: () => () => {}, blocked: () => false }) }));
vi.mock("../use-sound-blocked", () => ({ useSoundBlocked: () => false }));
vi.mock("@/features/chemi/ui/chemi-sound-button", () => ({ ChemiSoundButton: () => null }));
import { CourseScreen } from "./course-screen";
import { spoken } from "@/components/fan-ui/spoken-text";

const open = { course: "andong", rewardOpen: true, reward: true, mileage: 100, rewardEndsAt: new Date(Date.now() + 5 * 86_400_000).toISOString() };
const calls: { action: string; body: Record<string, unknown> }[] = [];
function api(lobby?: object) {
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ action: body.action, body });
    const answer = body.action === "open" ? open : body.action === "ranking" ? { ranking: [] }
      : body.action === "lobby" ? lobby
        : body.action === "start" ? { playId: "a57e30ef-79dd-490b-87ba-5fe49e5e9712", seed: 1125, issuedAt: new Date().toISOString(), status: "issued" } : {};
    return Response.json(answer);
  }));
}
beforeEach(() => { calls.length = 0; localStorage.clear(); auth.value = { ...auth.value, authenticated: false, user: null }; });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("shows the map intro to a guest: free runs, the reward window and five places that link into the video", async () => {
  api();
  render(<CourseScreen locale="ko" />);
  expect(await screen.findByRole("heading", { level: 1, name: "안동 편" })).toBeInTheDocument();
  expect(await screen.findByText(spoken("첫 완주하면 도장과 +100 마일리지 · D-5"))).toBeInTheDocument();
  expect(screen.getByText("오늘 무료 3판")).toBeInTheDocument();
  const links = screen.getAllByRole("link", { name: /\d:\d\d/ });
  expect(links.map((link) => link.getAttribute("href"))).toEqual(ANDONG_COURSE.sections.map((section) => `https://www.youtube.com/watch?v=JHh74aQCwaQ&t=${section.sourceSeconds}s`));
  expect(screen.getByRole("button", { name: "달리기 시작" })).toBeEnabled();
});

it("drops the mileage from the reward line when the switch is off", async () => {
  api();
  vi.mocked(fetch).mockImplementation(async (_url, init) => {
    const body = JSON.parse(String((init as RequestInit).body));
    return Response.json(body.action === "open" ? { ...open, reward: false } : { ranking: [] });
  });
  render(<CourseScreen locale="ko" />);
  expect(await screen.findByText("첫 완주하면 도장 · D-5")).toBeInTheDocument();
  expect(screen.queryByText(/마일리지/)).toBeNull();
});

it("shows place names in the viewer's language beside the video's Korean original", async () => {
  api();
  render(<CourseScreen locale="en" />);
  expect(await screen.findByText("Hahoe Village")).toBeInTheDocument();
  expect(screen.getByText("하회마을")).toBeInTheDocument();
});

it("continues a stored guest run after sign-in by sending its presses with the start request", async () => {
  const sim = runRound(0, ANDONG_COURSE);
  const stop = ANDONG_COURSE.sections[1].endTick;
  const { inputs } = play(0, stop, sim);
  localStorage.setItem(GUEST_KEY, JSON.stringify({ inputs, ticks: stop, score: sim.state.score, elapsed: 61000, at: Date.now() }));
  auth.value = { ...auth.value, authenticated: true, user: { id: "u1" } };
  api({ sound: false, freeRemaining: 3, extraCost: 10, points: 0, rewardOpen: true, stamp: null, open });
  render(<CourseScreen locale="ko" />);
  await waitFor(() => expect(calls.some((call) => call.action === "start")).toBe(true));
  const start = calls.find((call) => call.action === "start")!.body;
  expect(start).toMatchObject({ course: "andong", extra: false, prefix: { ticks: stop, score: sim.state.score, elapsed: 61000 } });
  expect(localStorage.getItem(GUEST_KEY)).toBeNull();
  await act(async () => {});
});

it("ignores a stored guest run older than 30 minutes", async () => {
  localStorage.setItem(GUEST_KEY, JSON.stringify({ inputs: [], ticks: 3600, score: 0, elapsed: 61000, at: Date.now() - 31 * 60_000 }));
  auth.value = { ...auth.value, authenticated: true, user: { id: "u1" } };
  api({ sound: false, freeRemaining: 3, extraCost: 10, points: 0, rewardOpen: true, stamp: null, open });
  render(<CourseScreen locale="ko" />);
  expect(await screen.findByRole("button", { name: "달리기 시작" })).toBeInTheDocument();
  expect(calls.some((call) => call.action === "start")).toBe(false);
  expect(localStorage.getItem(GUEST_KEY)).toBeNull();
  void FPS;
});

it("offers no paid run once the three extra runs of the day are used (previous terms)", async () => {
  auth.value = { ...auth.value, authenticated: true, user: { id: "u1" } };
  api({ sound: false, freeRemaining: 0, extraRemaining: 0, extraCost: 0, points: 100, rewardOpen: false, stamp: null, open });
  render(<CourseScreen locale="ko" />);
  expect(await screen.findByText("오늘 추가 판 3번을 모두 썼어요")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /마일리지|달리기 시작/ })).toBeNull();
});
