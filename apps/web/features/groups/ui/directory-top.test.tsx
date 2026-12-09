import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { HomeBanner } from "@/features/home/domain/home-banner";

import { AdRewardReleaseProvider } from "@/features/home/ui/ad-reward-release";
import { resetAdRewardReads } from "@/features/home/ui/ad-reward";

const request = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ authenticated: false, joined: [] as unknown[], joinedFails: false, joinedLoading: false, posts: [] as unknown[], weekPosts: null as unknown[] | null, monthPosts: null as unknown[] | null, postsFail: false, postsLoading: false, urls: [] as string[] }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: true, authenticated: state.authenticated, user: null, getAccessToken: async () => "t" }) }));
vi.mock("./use-group-resource", () => ({
  useGroupRequest: () => ({ ready: true, authenticated: state.authenticated, ownerKey: "o", request }),
  useGroupResource: (url: string | null) => url === null ? { ready: true, authenticated: state.authenticated, loading: false, error: false, data: null }
    : { ready: true, authenticated: state.authenticated, loading: state.joinedLoading, error: state.joinedFails, data: state.joinedLoading ? null : { items: state.joined, nextCursor: null } },
}));
vi.mock("@/features/fanpage/ui/use-community-resource", () => ({
  useCommunityResource: (url: string | null) => { if (url) state.urls.push(url); return url === null ? { state: { status: "loading" }, retry: vi.fn() }
    : state.postsFail ? { state: { status: "error" }, retry: vi.fn() }
    : state.postsLoading ? { state: { status: "loading" }, retry: vi.fn() }
    : { state: { status: "ready", data: { hasMore: false, items: url.includes("period=week") && state.weekPosts ? state.weekPosts : url.includes("period=month") && state.monthPosts ? state.monthPosts : state.posts } }, retry: vi.fn() }; },
}));
import { HotPosts, MyArtists, ThinCarousel } from "./directory-top";

const page = (n: number) => ({ id: `e9600000-0000-4000-8000-00000000000${n}`, kind: "fan", name: `아티스트${n}`, description: "", imageUrl: null, slug: `artist-${n}`, memberCount: n, status: "published", question: null, anonymous: false, celebrityId: null });
const post = (n: number) => ({ source: "fan", id: `a9600000-0000-4000-8000-00000000000${n % 10}`, pageRef: `artist-${n}`, pageName: `아티스트${n}`, title: `글 ${n}`, nickname: "팬", createdAt: "2026-11-09T00:00:00Z", likeCount: 20 - n, commentCount: n, viewCount: null, asset: null });
const asset = (w: number, h: number) => ({ id: "22222222-2222-4222-8222-222222222222", url: "/a.webp", width: w, height: h, mimeType: "image/webp", revision: 1 });
const banner = (strip: boolean, id = "11111111-1111-4111-8111-111111111111"): HomeBanner => ({ id, kind: "announcement", celebrityId: null, title: "배너 제목", description: "", ctaLabel: "보기", href: "/events", alt: "배너",
  desktopImage: strip ? asset(2720, 240) : asset(1200, 600), mobileImage: strip ? asset(716, 180) : asset(600, 500) });

beforeEach(() => { state.authenticated = false; state.joined = []; state.joinedFails = false; state.joinedLoading = false; state.posts = []; state.weekPosts = null; state.monthPosts = null; state.postsFail = false; state.postsLoading = false; });
afterEach(cleanup);

it("my artists: a titled card with one row holding the add circle and no other labels; a guest gets the login button on the same row", () => {
  const { container } = render(<MyArtists locale="ko" loginPath="/pages/groups" />);
  expect(screen.getByRole("heading", { level: 2, name: "내 아티스트" })).toBeInTheDocument();
  expect(screen.getByRole("region", { name: "내 아티스트" })).not.toHaveAttribute("data-fan-surface-card");
  expect(container.textContent).toBe("내 아티스트로그인");
  expect(container.textContent).not.toContain("모임 찾기");
  expect(screen.getByRole("region", { name: "내 아티스트" })).toContainElement(screen.getByRole("link", { name: "로그인" }));
  expect(screen.getByRole("link", { name: "모임 찾기" }).getAttribute("href")).toBe("#directory-explore");
  expect(container.querySelectorAll("li")).toHaveLength(1);
  expect(screen.getByRole("link", { name: "로그인" }).getAttribute("href")).toContain("/login");
});

it("my artists: joined pages follow the add circle as named picture links; a signed-in viewer has no login button", () => {
  state.authenticated = true; state.joined = [page(1), page(2)];
  const first = render(<MyArtists locale="ko" loginPath="/pages/groups" />);
  const items = [...first.container.querySelectorAll("li")];
  expect(items.map((li) => li.textContent)).toEqual(["", "", ""]);
  expect(items.slice(1).map((li) => li.querySelector("a")?.getAttribute("aria-label"))).toEqual(["아티스트1", "아티스트2"]);
  expect(screen.queryByRole("link", { name: "로그인" })).toBeNull();
  expect(screen.getByRole("link", { name: "아티스트1" }).getAttribute("href")).toContain(page(1).id);
  first.unmount();
  state.joined = [];
  const second = render(<MyArtists locale="ko" loginPath="/pages/groups" />);
  expect(second.container.querySelectorAll("li")).toHaveLength(1);
});

it("drags the artist rail with a mouse and swipes banners without following their links", () => {
  class TestPointerEvent extends MouseEvent {
    pointerType: string; pointerId: number;
    constructor(type: string, init: PointerEventInit) { super(type, init); this.pointerType = init.pointerType ?? ""; this.pointerId = init.pointerId ?? 1; }
  }
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  try {
    state.authenticated = true; state.joined = [page(1), page(2)];
    const artists = render(<MyArtists locale="ko" loginPath="/pages/groups" />);
    const rail = artists.container.querySelector("ul")!;
    fireEvent.pointerDown(rail, { pointerType: "mouse", button: 0, clientX: 100 });
    fireEvent.pointerMove(rail, { pointerType: "mouse", clientX: 50 });
    fireEvent.pointerUp(rail, { pointerType: "mouse", clientX: 50 });
    expect(rail.scrollLeft).toBe(50);
    artists.unmount();
    render(<ThinCarousel locale="ko" banners={[banner(false), banner(false, "22222222-2222-4222-8222-222222222222")]} />);
    const link = screen.getByRole("link", { name: /배너 제목/ });
    fireEvent.pointerDown(link, { pointerType: "touch", button: 0, clientX: 100 });
    fireEvent.pointerMove(link, { pointerType: "touch", clientX: 40 });
    fireEvent.pointerUp(link, { pointerType: "touch", clientX: 40 });
    expect(screen.getByText("2/2")).toBeInTheDocument();
    expect(fireEvent.click(link, { detail: 1 })).toBe(false);
  } finally { vi.unstubAllGlobals(); }
});

it("hot posts: five rows from ten answers, next shows the second five and previous goes back", () => {
  state.posts = Array.from({ length: 10 }, (_, i) => post(i + 1));
  const { container } = render(<HotPosts locale="ko" />);
  const rows = () => container.querySelectorAll("ul > li");
  expect(rows()).toHaveLength(5);
  expect(screen.getByRole("link", { name: "글 1" })).toBeInTheDocument();
  expect(screen.getByLabelText("좋아요 19")).toHaveTextContent("19");
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(rows()).toHaveLength(5);
  expect(screen.getByText("글 6")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "이전" }));
  expect(rows()).toHaveLength(5);
});

it("hot sort requests the selected ordering from the server", async () => {
  state.urls = [];
  state.posts = [{ ...post(1), viewCount: 7 }];
  const first = render(<HotPosts locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: /좋아요순/ }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "댓글순" }));
  expect(state.urls.at(-1)).toContain("sort=comments");
  first.unmount();
  render(<HotPosts locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: /좋아요순/ }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "조회수순" }));
  expect(state.urls.at(-1)).toContain("sort=views");
});

it("hot sort offers 최신순 after 조회수순, requests sort=latest and keeps 좋아요순 as the default", async () => {
  state.urls = [];
  state.posts = [post(1)];
  render(<HotPosts locale="ko" />);
  expect(state.urls.at(-1)).toContain("sort=likes");
  fireEvent.click(screen.getByRole("button", { name: /좋아요순/ }));
  const labels = (await screen.findAllByRole("menuitemradio")).map((item) => item.textContent);
  expect(labels).toEqual(["좋아요순", "댓글순", "조회수순", "최신순"]);
  fireEvent.click(screen.getByRole("menuitemradio", { name: "최신순" }));
  expect(state.urls.at(-1)).toContain("sort=latest");
  expect(screen.getByRole("button", { name: /최신순/ })).toBeInTheDocument();
});

it("hot period starts on today and requests seven days and month from the server", async () => {
  state.posts = [post(1)];
  state.urls = [];
  render(<HotPosts locale="ko" />);
  expect(state.urls.at(-1)).toContain("period=today");
  fireEvent.click(screen.getByRole("button", { name: /기간: 오늘/ }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "7일" }));
  expect(state.urls.at(-1)).toContain("period=week");
  fireEvent.click(screen.getByRole("button", { name: /기간: 7일/ }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "한 달" }));
  expect(state.urls.at(-1)).toContain("period=month");
});

it("hot posts: a row without a photo or video keeps no picture cell, even when the page has an image", () => {
  state.posts = [{ ...post(1), pageImageUrl: "https://x/p1.webp" }, { ...post(2), thumbnailUrl: "/api/fan-posts/media/v?variant=thumbnail" }];
  const { container } = render(<HotPosts locale="ko" />);
  const rows = container.querySelectorAll("ul > li[data-row=hot-post]");
  expect(rows[0]!.querySelector("img, [data-fan-post-thumb]")).toBeNull();
  expect(rows[1]!.querySelector("[data-fan-post-thumb] img")).toHaveAttribute("src", "/api/fan-posts/media/v?variant=thumbnail");
});

it("hot posts: six answers show only six real rows when opened, without filler", () => {
  state.posts = Array.from({ length: 6 }, (_, i) => post(i + 1));
  const { container } = render(<HotPosts locale="ko" />);
  expect(container.querySelectorAll("ul > li")).toHaveLength(5);
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  expect(container.querySelectorAll("ul > li")).toHaveLength(1);
  expect(container.querySelectorAll("ul > li[data-row=hot-post]")).toHaveLength(1);
  expect(container.querySelector("[data-row=hot-placeholder]")).toBeNull();
});

it("hot posts: with no post today the section shows the seven-day list and says 7일 instead of disappearing", () => {
  state.posts = []; state.weekPosts = [post(1), post(2)]; state.urls = [];
  const view = render(<HotPosts locale="ko" />);
  expect(state.urls.some((url) => url.includes("period=today"))).toBe(true);
  expect(state.urls.at(-1)).toContain("period=week");
  expect(view.container.querySelectorAll("[data-row=hot-post]")).toHaveLength(2);
  expect(screen.getByRole("button", { name: /기간: 7일/ })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /기간: 오늘/ })).toBeNull();
});

it("hot posts: with nothing today or this week the section widens to 30 days and the chip says 한 달", () => {
  state.posts = []; state.weekPosts = []; state.monthPosts = [post(1)]; state.urls = [];
  const view = render(<HotPosts locale="ko" />);
  expect(state.urls.filter((url) => url.includes("period="))).toEqual(expect.arrayContaining([expect.stringContaining("period=today"), expect.stringContaining("period=week"), expect.stringContaining("period=month")]));
  expect(view.container.querySelectorAll("[data-row=hot-post]")).toHaveLength(1);
  expect(screen.getByRole("button", { name: /기간: 한 달/ })).toBeInTheDocument();
});

it("hot posts: a period the reader picked is never widened, even when it is empty", async () => {
  state.posts = []; state.weekPosts = []; state.monthPosts = [post(1)]; state.urls = [];
  render(<HotPosts locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: /기간: 한 달/ }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "오늘" }));
  expect(screen.getByRole("button", { name: /기간: 오늘/ })).toBeInTheDocument();
  expect(document.querySelector("[data-row=hot-empty]")).not.toBeNull();
  expect(document.querySelector("[data-row=hot-post]")).toBeNull();
});

it("hot posts: with posts today the seven-day list is not requested and the chip says 오늘", () => {
  state.posts = [post(1)]; state.urls = [];
  render(<HotPosts locale="ko" />);
  expect(state.urls.some((url) => url.includes("period=week"))).toBe(false);
  expect(screen.getByRole("button", { name: /기간: 오늘/ })).toBeInTheDocument();
});

it("hot posts: two answers show two rows, zero answers show one empty state, and expand is off", () => {
  state.posts = [post(1), post(2)];
  const first = render(<HotPosts locale="ko" />);
  expect(first.container.querySelectorAll("ul > li")).toHaveLength(2);
  expect(first.container.querySelectorAll("ul > li[aria-hidden='true']")).toHaveLength(0);
  expect(screen.getByRole("button", { name: "다음" })).toBeDisabled();
  first.unmount();
  state.posts = [];
  const second = render(<HotPosts locale="ko" />);
  expect(second.container).toBeEmptyDOMElement();
});

it("hot posts: loading keeps five rows and an error says so with a retry", () => {
  state.postsLoading = true;
  const loading = render(<HotPosts locale="ko" />);
  expect(loading.container.querySelectorAll("ul > li")).toHaveLength(5);
  loading.unmount();
  state.postsLoading = false; state.postsFail = true;
  render(<HotPosts locale="ko" />);
  expect(screen.getByText("게시글을 불러오지 못했어요")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
});

it("thin banner: a strip picture fills the band and is one link; another picture keeps the white band with a thumbnail and the title", () => {
  const strip = render(<ThinCarousel banners={[banner(true)]} locale="ko" />);
  expect(strip.container.querySelector("section")).toHaveAttribute("data-fill", "true");
  expect(screen.getByRole("link", { name: "배너 제목" }).getAttribute("href")).toBe("/events?locale=ko");
  expect(screen.queryByRole("button", { name: "다음 배너" })).toBeNull();
  strip.unmount();
  const thumb = render(<ThinCarousel banners={[banner(false)]} locale="ko" />);
  expect(thumb.container.querySelector("section")).not.toHaveAttribute("data-fill");
  expect(within(screen.getByRole("link")).getByText("배너 제목")).toBeInTheDocument();
});

it("thin banner: draws nothing without banners, and two banners move with the arrows and wrap around", () => {
  const none = render(<ThinCarousel banners={[]} locale="ko" />);
  expect(none.container.firstChild).toBeNull();
  none.unmount();
  render(<ThinCarousel banners={[banner(true), banner(false, "33333333-3333-4333-8333-333333333333")]} locale="ko" />);
  expect(screen.getByText("1/2")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "다음 배너" }));
  expect(screen.getByText("2/2")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "다음 배너" }));
  expect(screen.getByText("1/2")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "이전 배너" }));
  expect(screen.getByText("2/2")).toBeInTheDocument();
});

it("my artists shows the default artwork for a joined group without an image", () => {
  state.authenticated = true; state.joined = [{ ...page(1), kind: "hobby", slug: null }];
  render(<MyArtists locale="ko" loginPath="/pages/groups" />);
  expect(within(screen.getByRole("link", { name: "아티스트1" })).getByRole("presentation")).toHaveAttribute("src", "/images/avatars/star-pink.webp");
});

it("mobile Hot posts paginate five at a time", () => {
  const original = window.matchMedia;
  Object.defineProperty(window, "matchMedia", {configurable:true,value:vi.fn().mockReturnValue({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()})});
  try {
    state.posts = Array.from({length:10}, (_,i)=>post(i));
    render(<HotPosts locale="ko" />);
    expect(screen.getByText('글 0')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'다음'}));
    expect(screen.queryByText('글 0')).toBeNull();
    expect(screen.getByText('글 5')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'이전'}));
    expect(screen.getByText('글 0')).toBeInTheDocument();
  } finally { Object.defineProperty(window,"matchMedia",{configurable:true,value:original}); }
});

it("mobile Hot last page shows two real rows from seven, without filler", () => {
  const original = window.matchMedia;
  Object.defineProperty(window, "matchMedia", {configurable:true,value:vi.fn().mockReturnValue({matches:true,addEventListener:vi.fn(),removeEventListener:vi.fn()})});
  try {
    state.posts = Array.from({length:7}, (_,i)=>post(i));
    const view = render(<HotPosts locale="ko" />);
    fireEvent.click(screen.getByRole("button", {name:"다음"}));
    expect(view.container.querySelectorAll("[data-row=hot-post]")).toHaveLength(2);
    expect(view.container.querySelector("[data-row=hot-placeholder]")).toBeNull();
  } finally { Object.defineProperty(window, "matchMedia", {configurable:true,value:original}); }
});

it("keeps loading skeletons separate from the settled empty rail", () => { state.authenticated = true; state.joinedLoading = true; const view = render(<MyArtists locale="ko" loginPath="/pages/groups"/>); expect(view.container.querySelectorAll("[data-row=artist-loading]").length).toBeGreaterThan(0); expect(view.container.querySelectorAll("[data-row=artist-ghost]")).toHaveLength(0); });

it.each([true, false])("claims a sponsored directory banner only after click (strip=%s)", async (strip) => {
  resetAdRewardReads();
  state.authenticated = true;
  request.mockReset().mockResolvedValueOnce({
    kstDate: "2026-12-10", points: 5, dailyLimit: 10, remaining: 10, claimed: [],
  }).mockResolvedValueOnce({ points: 5, replayed: false, capped: false, reason: null });
  const ad = { ...banner(strip), category: "ad" as const };
  render(<AdRewardReleaseProvider enabled><ThinCarousel locale="ko" banners={[ad]} /></AdRewardReleaseProvider>);
  const link = screen.getByRole("link");
  expect(await within(link).findByRole("status")).toHaveAttribute("data-ad-reward", "points");
  expect(request.mock.calls).toEqual([["/api/me/dukjil/ad-reward"]]);
  link.addEventListener("click", event => event.preventDefault(), { once: true });
  fireEvent.click(link);
  expect(request).toHaveBeenLastCalledWith("/api/me/dukjil/ad-reward", {
    method: "POST", body: JSON.stringify({ bannerId: ad.id }), keepalive: true,
  });
  await waitFor(() => expect(within(link).getByRole("status")).toHaveAttribute("data-ad-reward", "received"));
});

it("keeps strip artwork sizing off the reward coin", async () => {
  const ad = { ...banner(true), category: "ad" as const };
  render(<AdRewardReleaseProvider enabled><ThinCarousel locale="ko" banners={[ad]} /></AdRewardReleaseProvider>);
  const coin = (await screen.findByRole("status")).querySelector("img")!;
  const link = screen.getByRole("link");
  link.classList.add("thinFull");
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(readFileSync("features/groups/ui/directory-top.module.css", "utf8"));
  const fillRules = Array.from(sheet.cssRules).filter((rule): rule is CSSStyleRule =>
    rule instanceof CSSStyleRule && rule.style.width === "100%" && rule.style.height === "100%");
  expect(fillRules.some(rule => link.querySelector("picture img")!.matches(rule.selectorText))).toBe(true);
  expect(fillRules.some(rule => coin.matches(rule.selectorText))).toBe(false);
});
