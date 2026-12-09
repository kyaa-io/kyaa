import { act, cleanup, fireEvent, render as renderPlain, screen, waitFor } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HomeBanner } from "@/features/home/domain/home-banner";

const state = vi.hoisted(() => ({ authenticated: false, ready: true, today: undefined as unknown, post: vi.fn(), request: vi.fn() }));
vi.mock("@/features/groups/ui/use-group-resource", () => ({
  useGroupRequest: () => ({ request: state.request, authenticated: state.authenticated, ready: state.ready, ownerKey: "member:0" }),
}));
vi.mock("./ad-reward-motion", () => ({ showReward: vi.fn(() => Promise.resolve()) }));
import { ThinBanner } from "./home-thin-banner";
import { MOTION_CAP_MS, REDUCED_CAP_MS, resetAdRewardReads } from "./ad-reward";
import { showReward } from "./ad-reward-motion";
import { AdRewardReleaseProvider } from "./ad-reward-release";

const switchedOn = ({ children }: { children: ReactNode }) => <AdRewardReleaseProvider enabled>{children}</AdRewardReleaseProvider>;
const render = (ui: ReactElement) => renderPlain(ui, { wrapper: switchedOn });

const AD = "11111111-1111-4111-8111-111111111111";
const asset = { id: "22222222-2222-4222-8222-222222222222", url: "/a.webp", width: 716, height: 180, mimeType: "image/webp", revision: 1 };
const banner = (extra: Partial<HomeBanner> = {}): HomeBanner => ({ id: AD, kind: "announcement", celebrityId: null, title: "광고", description: "", ctaLabel: "보기", href: "https://shop.example/", alt: "광고 그림",
  desktopImage: asset, mobileImage: null, category: "ad", ...extra });
const today = (claimed: string[], remaining = 10) => ({ kstDate: "2026-11-26", points: 5, dailyLimit: 10, remaining, claimed });
const posts = () => state.request.mock.calls.filter(([, init]) => init?.method === "POST");
beforeEach(() => {
  state.authenticated = false; state.ready = true; state.today = undefined; state.post.mockReset(); state.request.mockReset(); resetAdRewardReads();
  state.request.mockImplementation((_url: string, init?: RequestInit) => init?.method === "POST" ? state.post() : Promise.resolve(state.today));
});
afterEach(cleanup);

it("shows a signed-out viewer the +5 pill and lets the link open without asking the server", () => {
  const { container } = render(<ThinBanner banner={banner()} locale="ko" />);
  expect(container.querySelector("[data-ad-reward=points]")).toHaveTextContent("+5");
  expect(screen.getByText("광고")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("link"));
  expect(state.request).not.toHaveBeenCalled();
});

it("pays a signed-in member's first click once and then shows the paid amount", async () => {
  state.authenticated = true; state.today = { ...today([]), points: 7 };
  state.post.mockResolvedValue({ points: 8, capped: false, reason: null, replayed: false });
  const { container } = render(<ThinBanner banner={banner()} locale="ko" />);
  await waitFor(() => expect(container.querySelector("[data-ad-reward=points]")).toHaveTextContent("광고 +7"));
  fireEvent.click(screen.getByRole("link"));
  fireEvent.click(screen.getByRole("link"));
  expect(posts()).toHaveLength(1);
  expect(state.request).toHaveBeenCalledWith("/api/me/dukjil/ad-reward", expect.objectContaining({ method: "POST", body: JSON.stringify({ bannerId: AD }), keepalive: true }));
  await waitFor(() => expect(container.querySelector("[data-ad-reward=received]")).toHaveTextContent("+8 받음"));
});

it("shows a previously paid banner even at the daily limit", async () => {
  state.authenticated = true; state.today = today([AD], 0);
  const first = render(<ThinBanner banner={banner()} locale="ko" />);
  await waitFor(() => expect(state.request).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(first.container.querySelector("[data-ad-reward=received]")).toHaveTextContent("+5 받음"));
  fireEvent.click(screen.getByRole("link"));
  expect(posts()).toHaveLength(0);
  first.unmount();
  resetAdRewardReads(); state.today = today([], 0);
  const { container } = render(<ThinBanner banner={banner()} locale="ko" />);
  await waitFor(() => expect(state.request).toHaveBeenCalledTimes(2));
  expect(container.querySelector("[data-ad-reward]")).toBeNull();
});

it("reads today once for every ad banner on the page", async () => {
  state.authenticated = true; state.today = today([]);
  const { container } = render(<><ThinBanner banner={banner()} locale="ko" /><ThinBanner banner={banner({ id: "33333333-3333-4333-8333-333333333333" })} locale="ko" size="mid" /></>);
  await waitFor(() => expect(container.querySelectorAll("[data-ad-reward=points]")).toHaveLength(2));
  expect(state.request).toHaveBeenCalledTimes(1);
});

it("keeps the link working when the reward call fails", async () => {
  state.authenticated = true; state.today = today([]);
  state.post.mockRejectedValue(new Error("DUKJIL_UNAVAILABLE"));
  const { container } = render(<ThinBanner banner={banner()} locale="ko" />);
  await waitFor(() => expect(container.querySelector("[data-ad-reward=points]")).toBeInTheDocument());
  const link = screen.getByRole("link");
  expect(fireEvent.click(link)).toBe(false);
  await waitFor(() => expect(posts()).toHaveLength(1));
  expect(container.querySelector("[data-ad-reward=points]")).toBeInTheDocument();
});

it("draws nothing on a banner that is neither an ad nor in the home_mid slot", () => {
  const { container } = render(<ThinBanner banner={banner({ category: "event", href: "/events" })} locale="ko" />);
  expect(container.querySelector("[data-ad-reward]")).toBeNull();
  const mid = render(<ThinBanner banner={banner({ category: "event", placement: "home_mid" })} locale="ko" size="mid" />);
  expect(mid.container.querySelector("[data-ad-reward=points]")).toBeInTheDocument();
});

it.each([false, true])("with the switch off shows no reward and calls nothing (signed in: %s)", async authenticated => {
  state.authenticated = authenticated; state.today = today([AD]);
  // No provider and enabled={false} are both off: the +5 pill, the received pill, the day read and the payment all stay away.
  for (const ui of [<ThinBanner key="none" banner={banner()} locale="ko" />, <AdRewardReleaseProvider key="off" enabled={false}><ThinBanner banner={banner()} locale="ko" /></AdRewardReleaseProvider>]) {
    const { container, unmount } = renderPlain(ui);
    await Promise.resolve();
    expect(container.querySelector("[data-ad-reward]")).toBeNull();
    expect(container).not.toHaveTextContent("+5");
    expect(screen.getByText("광고")).toBeInTheDocument();
    expect(fireEvent.click(screen.getByRole("link"))).toBe(true);
    unmount();
  }
  expect(state.request).not.toHaveBeenCalled();
});

it("leaves a modified eligible click to the browser", async () => {
  state.authenticated = true;
  state.today = today([]);
  state.post.mockResolvedValue({ points: 0, capped: true, reason: null, replayed: false });
  const { container } = render(<ThinBanner banner={banner()} locale="ko" />);
  await waitFor(() => expect(container.querySelector("[data-ad-reward=points]")).toBeTruthy());
  expect(fireEvent.click(screen.getByRole("link"), { ctrlKey: true })).toBe(true);
  expect(posts()).toHaveLength(1);
});

describe("leaving for the ad after a paid click", () => {
  const assign = vi.fn();
  const realLocation = window.location;
  const reducedMotion = (matches: boolean) => Object.defineProperty(window, "matchMedia", { configurable: true, value: () => ({ matches }) });
  beforeEach(() => {
    assign.mockReset(); vi.mocked(showReward).mockReset(); vi.mocked(showReward).mockResolvedValue(undefined);
    Object.defineProperty(window, "location", { configurable: true, value: { assign, origin: "http://localhost" } });
    state.authenticated = true; state.today = today([]);
    reducedMotion(false);
  });
  afterEach(() => { Object.defineProperty(window, "location", { configurable: true, value: realLocation }); reducedMotion(false); });
  const open = async () => {
    const view = render(<ThinBanner banner={banner()} locale="ko" />);
    await waitFor(() => expect(view.container.querySelector("[data-ad-reward=points]")).toBeInTheDocument());
    return view;
  };

  it("plays the coins from the pressed spot and then goes to the ad in the same tab", async () => {
    state.post.mockResolvedValue({ points: 5, capped: false, reason: null, replayed: false });
    await open();
    expect(fireEvent.click(screen.getByRole("link"), { clientX: 120, clientY: 80 })).toBe(false);
    expect(assign).not.toHaveBeenCalled();
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://shop.example/"));
    expect(showReward).toHaveBeenCalledWith({ x: 120, y: 80 }, screen.getByRole("link"), expect.any(Function));
    expect(assign).toHaveBeenCalledTimes(1);
    expect(posts()).toHaveLength(1);
  });

  it("starts the coins at the card centre when the link is pressed from the keyboard", async () => {
    state.post.mockResolvedValue({ points: 5, capped: false, reason: null, replayed: false });
    await open();
    fireEvent.click(screen.getByRole("link"), { clientX: 0, clientY: 0 });
    await waitFor(() => expect(assign).toHaveBeenCalled());
    expect(showReward).toHaveBeenCalledWith(null, screen.getByRole("link"), expect.any(Function));
  });

  it("ignores a second click while the first is still on its way", async () => {
    let finish: () => void = () => undefined;
    vi.mocked(showReward).mockReturnValue(new Promise<void>(resolve => { finish = resolve; }));
    state.post.mockResolvedValue({ points: 5, capped: false, reason: null, replayed: false });
    await open();
    fireEvent.click(screen.getByRole("link"));
    await waitFor(() => expect(showReward).toHaveBeenCalled());
    expect(fireEvent.click(screen.getByRole("link"))).toBe(false);
    expect(posts()).toHaveLength(1);
    expect(assign).not.toHaveBeenCalled();
    finish();
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
  });

  it("keeps the offer on the badge while the coins fly and shows it received when the first coin lands", async () => {
    let land: () => void = () => undefined;
    let finish: () => void = () => undefined;
    vi.mocked(showReward).mockImplementation((_origin, _anchor, onArrive) => new Promise<void>(resolve => { land = onArrive!; finish = resolve; }));
    state.post.mockResolvedValue({ points: 5, capped: false, reason: null, replayed: false });
    const { container } = await open();
    fireEvent.click(screen.getByRole("link"));
    await waitFor(() => expect(showReward).toHaveBeenCalled());
    expect(container.querySelector("[data-ad-reward=points]")).toBeInTheDocument();
    act(() => land());
    await waitFor(() => expect(container.querySelector("[data-ad-reward=received]")).toHaveTextContent("+5 받음"));
    finish();
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
  });

  it("goes to the ad without the coins when the motion takes longer than the cap", async () => {
    vi.mocked(showReward).mockReturnValue(new Promise<void>(() => undefined));
    state.post.mockResolvedValue({ points: 5, capped: false, reason: null, replayed: false });
    await open();
    const clicked = performance.now();
    fireEvent.click(screen.getByRole("link"));
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1), { timeout: MOTION_CAP_MS + 1500 });
    expect(performance.now() - clicked).toBeGreaterThanOrEqual(MOTION_CAP_MS - 50);
  });

  it.each([{ capped: true, replayed: false }, { capped: false, replayed: true }])("skips the coins and leaves at once when the server says %j", async flags => {
    state.post.mockResolvedValue({ points: 5, reason: null, ...flags });
    await open();
    fireEvent.click(screen.getByRole("link"));
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(showReward).not.toHaveBeenCalled();
  });

  it("with reduced motion shows no coins, keeps the badge change for a moment and then leaves", async () => {
    reducedMotion(true);
    state.post.mockResolvedValue({ points: 5, capped: false, reason: null, replayed: false });
    const { container } = await open();
    const clicked = performance.now();
    fireEvent.click(screen.getByRole("link"));
    await waitFor(() => expect(container.querySelector("[data-ad-reward=received]")).toHaveTextContent("+5 받음"));
    expect(assign).not.toHaveBeenCalled();
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1), { timeout: REDUCED_CAP_MS + 1000 });
    expect(performance.now() - clicked).toBeLessThan(MOTION_CAP_MS);
    expect(showReward).not.toHaveBeenCalled();
  });

  it("with reduced motion leaves by the cap when the server is slow", async () => {
    reducedMotion(true);
    state.post.mockReturnValue(new Promise(() => undefined));
    await open();
    const clicked = performance.now();
    fireEvent.click(screen.getByRole("link"));
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1), { timeout: 1500 });
    expect(performance.now() - clicked).toBeGreaterThanOrEqual(REDUCED_CAP_MS - 50);
    expect(performance.now() - clicked).toBeLessThan(MOTION_CAP_MS);
  });

  it("never holds the link for a signed-out viewer, an ad already paid or the daily limit", async () => {
    state.authenticated = false;
    const out = render(<ThinBanner banner={banner()} locale="ko" />);
    expect(fireEvent.click(screen.getByRole("link"))).toBe(true);
    out.unmount();
    state.authenticated = true; resetAdRewardReads(); state.today = today([AD]);
    const paid = render(<ThinBanner banner={banner()} locale="ko" />);
    await waitFor(() => expect(paid.container.querySelector("[data-ad-reward=received]")).toBeInTheDocument());
    expect(fireEvent.click(screen.getByRole("link"))).toBe(true);
    paid.unmount();
    expect(posts()).toHaveLength(0);
    resetAdRewardReads(); state.today = today([], 0);
    state.post.mockResolvedValue({ points: 0, capped: true, reason: null, replayed: false });
    const limit = render(<ThinBanner banner={banner()} locale="ko" />);
    await waitFor(() => expect(state.request).toHaveBeenCalled());
    expect(fireEvent.click(screen.getByRole("link"))).toBe(true);
    limit.unmount();
    expect(showReward).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });
});
