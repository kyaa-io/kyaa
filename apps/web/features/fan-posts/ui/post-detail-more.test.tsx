import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MORE_ROWS, moreTitle, parseMore, PostDetailMore } from "./post-detail-more";

type State = { status: "ready"; data: { items: ReturnType<typeof post>[]; nextCursor?: string } } | { status: "loading" } | { status: "error" };
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));

const state = vi.hoisted(() => ({ urls: [] as string[], answer: (_url: string): State => ({ status: "loading" }), pending: false, retry: vi.fn(), neighbors: { status: "ready", data: { newer: null, older: null } } as unknown }));
vi.mock("@/features/fanpage/ui/use-community-resource", () => ({ useCommunityResource: (url: string | null) => {
  if (url?.endsWith("/neighbors?locale=ko")) return { state: state.neighbors, pending: false, retry: vi.fn() };
  if (url === null) return { state: { status: "loading" }, pending: false, retry: vi.fn() };
  state.urls.push(url); return { state: state.answer(url), pending: state.pending, retry: state.retry };
} }));
vi.mock("@/components/banner-slot/banner-slot", () => ({ BannerSlot: ({ slot }: { slot: string }) => <div data-testid="banner" data-slot={slot} /> }));

const post = (id: string, extra: Record<string, unknown> = {}) => ({
  id, celebritySlug: "elina", body: `${id} 제목\n본문`, visibility: "public", revision: 1, author: { nickname: "팬", avatarUrl: "/images/avatars/star-pink.webp" },
  assets: [], video: null, createdAt: "2026-11-10T00:00:00Z", updatedAt: "2026-11-10T00:00:00Z", isOwner: false, likeCount: 3, liked: false, commentCount: 1, ...extra,
});
beforeEach(() => { window.history.replaceState(null, "", "/"); state.urls = []; state.pending = false; state.retry.mockReset(); state.neighbors = { status: "ready", data: { newer: null, older: null } }; });
const rowIds = () => screen.queryAllByRole("link").map(row => row.getAttribute("href")!.match(/community\/([^?]+)/)![1]);
afterEach(cleanup);

it("reads the week ranking of the same page, leaves out the post being read and shows five rows with likes and comments", () => {
  state.answer = () => ({ status: "ready", data: { items: ["a", "current", "b", "c", "d", "e", "f"].map(id => post(id)) } });
  render(<PostDetailMore slug="elina" postId="current" locale="ko" />);
  expect(state.urls[0]).toBe("/api/celebrities/elina/popular-posts?period=week&locale=ko");
  const rows = screen.getAllByRole("link");
  expect(rows).toHaveLength(MORE_ROWS);
  expect(rows.map(row => row.textContent)).toEqual(["a", "b", "c", "d", "e"].map(id => `${id} 제목좋아요 3댓글 1`));
  expect(rows[0].getAttribute("href")).toMatch(/^\/c\/elina\/community\/a\?locale=ko&returnTo=%2Felina%3Ftab%3Dboard/);
  expect(screen.getByTestId("banner").dataset.slot).toBe("fanpage_second");
});

it("switches to latest in the URL, shows five loading rows, and carries the tab in other-post links", () => {
  state.answer = url => url.includes("/posts?") ? { status: "loading" } : { status: "ready", data: { items: [post("a")] } };
  const view = <PostDetailMore slug="elina" postId="current" locale="ko" />;
  const { container, rerender } = render(view);
  fireEvent.click(screen.getByRole("button", { name: "최신" }));
  expect(window.location.search).toBe("?more=latest");
  rerender(<PostDetailMore {...view.props} />);
  expect(state.urls.at(-1)).toBe("/api/celebrities/elina/posts?locale=ko&limit=5&exclude=current");
  expect(container.querySelectorAll('ul[aria-busy="true"] li')).toHaveLength(MORE_ROWS);
  state.answer = () => ({ status: "ready", data: { items: [post("b")], nextCursor: "next" } });
  rerender(<PostDetailMore {...view.props} />);
  expect(screen.getByRole("link").getAttribute("href")).toContain("more=latest");
  fireEvent.click(screen.getByRole("button", { name: "더 보기" }));
  expect(state.urls.at(-1)).toContain("cursor=next");
});

it("shows the next group of ranked posts below the same heading", () => {
  state.answer = () => ({ status: "ready", data: { items: Array.from({ length: 9 }, (_, index) => post(String(index))) } });
  render(<PostDetailMore slug="elina" postId="0" locale="ko" />);
  fireEvent.click(screen.getByRole("button", { name: "더 보기" }));
  expect(screen.getAllByRole("link").map(row => row.textContent?.[0])).toEqual(["6", "7", "8"]);
  expect(screen.queryByRole("button", { name: "더 보기" })).toBeNull();
});

it("retains the second popular page while the first latest page is pending", () => {
  const popular: State = { status: "ready", data: { items: ["a", "b", "c", "d", "e", "f"].map(id => post(id)) } };
  state.answer = () => popular;
  const view = <PostDetailMore slug="elina" postId="current" locale="ko" />;
  const { rerender } = render(view);
  fireEvent.click(screen.getByRole("button", { name: "더 보기" }));
  const rowHrefs = () => screen.getAllByRole("link").map(row => row.getAttribute("href"));
  const popularPage = rowHrefs();
  expect(popularPage).toEqual([expect.stringContaining("/community/f?")]);

  state.pending = true;
  fireEvent.click(screen.getByRole("button", { name: "최신" }));
  rerender(<PostDetailMore {...view.props} />);
  expect(state.urls.at(-1)).toBe("/api/celebrities/elina/posts?locale=ko&limit=5&exclude=current");
  expect(screen.getByRole("region")).toHaveAttribute("aria-busy", "true");
  expect(rowHrefs()).toEqual(popularPage);

  state.pending = false;
  state.answer = () => ({ status: "ready", data: { items: ["g", "h", "i", "j", "k"].map(id => post(id)) } });
  rerender(<PostDetailMore {...view.props} />);
  expect(screen.getByRole("region")).not.toHaveAttribute("aria-busy");
  expect(rowHrefs()).toEqual(["g", "h", "i", "j", "k"].map(id => expect.stringMatching(new RegExp(`/community/${id}\\?.*&more=latest$`))));
});

it("renders only the available rows when the page has few other posts", () => {
  state.answer = () => ({ status: "ready", data: { items: [post("a"), post("current")] } });
  const { container } = render(<PostDetailMore slug="elina" postId="current" locale="ko" />);
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(container.querySelectorAll("li")).toHaveLength(1);
});

it("leaves a zero count out, and the whole count line when both are zero", () => {
  state.answer = () => ({ status: "ready", data: { items: [post("a", { likeCount: 2, commentCount: 0 }), post("b", { likeCount: 0, commentCount: 0 })] } });
  render(<PostDetailMore slug="elina" postId="current" locale="ko" />);
  expect(screen.getAllByRole("link").map(row => row.textContent)).toEqual(["a 제목좋아요 2", "b 제목"]);
});

it("hides recommendation controls when only the current post exists", () => {
  state.answer = () => ({ status: "ready", data: { items: [post("current")] } });
  render(<PostDetailMore slug="elina" postId="current" locale="ko" />);
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByRole("complementary")).toHaveAttribute("data-empty");
  expect(screen.queryByRole("button", { name: "최신" })).toBeNull();
  expect(screen.getByTestId("banner")).toBeTruthy();
});

it("offers a retry when the list cannot be read, and no banner on a brand page", () => {
  state.answer = () => ({ status: "error" });
  render(<PostDetailMore slug="brand" postId="current" locale="ko" banner={false} />);
  fireEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "다시 시도" }));
  expect(state.retry).toHaveBeenCalled();
  expect(screen.queryByTestId("banner")).toBeNull();
});

it("shows a thumbnail only for a public post with a photo or video and no stand-in otherwise", () => {
  const asset = { id: "bba239f6-6c6b-4a36-87bf-b325dfe5d4ca", width: 640, height: 480 };
  const video = { id: "cba239f6-6c6b-4a36-87bf-b325dfe5d4ca", width: 640, height: 480, durationSeconds: 5 };
  state.answer = () => ({ status: "ready", data: { items: [
    post("photo", { assets: [asset] }),
    post("members", { visibility: "members", artist: true, assets: [asset] }),
    post("video", { video }),
    post("text"),
  ] } });
  render(<PostDetailMore slug="elina" postId="current" locale="ko" />);
  const [photo, members, clip, text] = screen.getAllByRole("link");
  const sources = (row: HTMLElement) => [...row.querySelectorAll("img")].map(image => image.getAttribute("src"));
  expect(sources(photo)).toEqual([`/api/content-assets/${asset.id}?size=thumbnail`]);
  expect(sources(clip)).toEqual([`/api/fan-posts/media/${video.id}?variant=thumbnail#video`]);
  expect(clip.querySelector("[data-fan-post-play]")).not.toBeNull();
  expect(photo.querySelector("[data-fan-post-play]")).toBeNull();
  for (const row of [members, text]) expect(row.querySelector("img, .lucide-book-open, [data-fan-post-thumb]")).toBeNull();
  fireEvent.error(photo.querySelector("img")!);
  expect(photo.querySelector("[data-fan-post-thumb]")).toBeNull();
});

it("uses the board post schema for ranking and cursor pages", () => {
  const id = "22222222-2222-4222-8222-222222222222";
  const fanPost = post(id);
  expect(parseMore({ items: [fanPost] })).toMatchObject({ items: [fanPost], nextCursor: null });
  expect(parseMore({ items: [fanPost], nextCursor: "next" }).nextCursor).toBe("next");
  expect(moreTitle({ body: "첫 줄\n둘째 줄" })).toBe("첫 줄");
});

it("checks latest when the week ranking is empty and hides an empty recommendation section", () => {
  state.answer = () => ({ status: "ready", data: { items: [] } });
  render(<PostDetailMore slug="elina" postId="current" locale="ko" />);
  expect(state.urls.some(url => url.includes("/posts?"))).toBe(true);
  expect(screen.queryByText("이 페이지의 다른 글")).toBeNull();
  expect(screen.getByTestId("banner")).toBeVisible();
});

it("leaves out the previous and next posts in both tabs, so one post is not offered twice on the page", () => {
  state.neighbors = { status: "ready", data: { newer: post("newer"), older: post("older") } };
  state.answer = () => ({ status: "ready", data: { items: ["newer", "a", "older", "current", "b", "c", "d", "e", "f"].map(id => post(id)) } });
  const view = <PostDetailMore slug="elina" postId="current" locale="ko" />;
  const { rerender } = render(view);
  expect(rowIds()).toEqual(["a", "b", "c", "d", "e"]);
  fireEvent.click(screen.getByRole("button", { name: "최신" }));
  rerender(<PostDetailMore {...view.props} />);
  expect(state.urls.at(-1)).toBe("/api/celebrities/elina/posts?locale=ko&limit=5&exclude=current&exclude=newer&exclude=older");
  expect(rowIds()).toEqual(["a", "b", "c", "d", "e"]);
});

it("keeps the loading rows until the neighbours are known, and lists without that filter when they cannot be read", () => {
  state.neighbors = { status: "loading" };
  state.answer = () => ({ status: "ready", data: { items: [post("newer"), post("a")] } });
  const view = <PostDetailMore slug="elina" postId="current" locale="ko" />;
  const { container, rerender } = render(view);
  expect(screen.queryByRole("link")).toBeNull();
  expect(container.querySelectorAll('ul[aria-busy="true"] li')).toHaveLength(MORE_ROWS);
  state.neighbors = { status: "error", code: "UNAVAILABLE" };
  rerender(<PostDetailMore {...view.props} />);
  expect(rowIds()).toEqual(["newer", "a"]);
});

it("asks for the latest list only once the neighbours to leave out are known", () => {
  window.history.replaceState(null, "", "/?more=latest");
  state.neighbors = { status: "loading" };
  render(<PostDetailMore slug="elina" postId="current" locale="ko" />);
  expect(state.urls).toEqual([]);
});

it("keeps the tabs when a reader picks a popular list that holds only the neighbours", () => {
  state.neighbors = { status: "ready", data: { newer: post("newer"), older: null } };
  state.answer = url => ({ status: "ready", data: { items: url.includes("popular") ? [post("newer")] : [post("a")] } });
  window.history.replaceState(null, "", "/?more=latest");
  const view = <PostDetailMore slug="elina" postId="current" locale="ko" />;
  const { rerender } = render(view);
  fireEvent.click(screen.getByRole("button", { name: "인기" }));
  rerender(<PostDetailMore {...view.props} />);
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByRole("button", { name: "최신" })).toBeTruthy();
});
