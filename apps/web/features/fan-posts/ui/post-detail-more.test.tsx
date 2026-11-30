import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MORE_ROWS, moreTitle, parseMore, PostDetailMore } from "./post-detail-more";

type State = { status: "ready"; data: { items: ReturnType<typeof post>[] } } | { status: "loading" } | { status: "error" };

const state = vi.hoisted(() => ({ urls: [] as string[], answer: (_url: string): State => ({ status: "loading" }), retry: vi.fn() }));
vi.mock("@/features/fanpage/ui/use-community-resource", () => ({ useCommunityResource: (url: string) => { state.urls.push(url); return { state: state.answer(url), pending: false, retry: state.retry }; } }));
vi.mock("@/components/banner-slot/banner-slot", () => ({ BannerSlot: ({ slot }: { slot: string }) => <div data-testid="banner" data-slot={slot} /> }));

const post = (id: string, extra: Record<string, unknown> = {}) => ({
  id, celebritySlug: "elina", body: `${id} 제목\n본문`, visibility: "public", revision: 1, author: { nickname: "팬", avatarUrl: "/images/avatars/star-pink.webp" },
  assets: [], video: null, createdAt: "2026-11-10T00:00:00Z", updatedAt: "2026-11-10T00:00:00Z", isOwner: false, likeCount: 3, liked: false, commentCount: 1, ...extra,
});
const ranked = (...ids: string[]) => () => ({ status: "ready" as const, data: { items: ids.map(id => post(id)) } });
const rowIds = () => screen.queryAllByRole("link").map(row => row.getAttribute("href")!.match(/community\/([^?]+)/)![1]);
const rail = (listedIds: readonly string[] | null = [], props: Partial<React.ComponentProps<typeof PostDetailMore>> = {}) => <PostDetailMore slug="elina" postId="current" locale="ko" listedIds={listedIds} {...props} />;
beforeEach(() => { state.urls = []; state.retry.mockReset(); });
afterEach(cleanup);

it("shows this week's popular posts under their own title, five rows with likes and comments, without the post being read", () => {
  state.answer = ranked("a", "current", "b", "c", "d", "e", "f");
  render(rail());
  expect(new Set(state.urls)).toEqual(new Set(["/api/celebrities/elina/popular-posts?period=week&locale=ko"]));
  expect(screen.getByText("이번 주의 인기글")).toBeTruthy();
  // 최신 글은 댓글 아래 게시판 목록이 맡는다.
  expect(screen.queryByRole("button", { name: "최신" })).toBeNull();
  const rows = screen.getAllByRole("link");
  expect(rows).toHaveLength(MORE_ROWS);
  expect(rows.map(row => row.textContent)).toEqual(["a", "b", "c", "d", "e"].map(id => `${id} 제목좋아요 3댓글 1`));
  expect(rows[0].getAttribute("href")).toMatch(/^\/c\/elina\/community\/a\?locale=ko&returnTo=%2Felina%3Ftab%3Dboard/);
  expect(screen.getByTestId("banner").dataset.slot).toBe("fanpage_second");
});

it("leaves out every post the board list is showing, so one post is not offered twice on the page", () => {
  state.answer = ranked("a", "listed-1", "b", "current", "listed-2", "c");
  const { rerender } = render(rail(["listed-1", "current", "listed-2"]));
  expect(rowIds()).toEqual(["a", "b", "c"]);
  rerender(rail(["a"]));
  expect(rowIds()).toEqual(["listed-1", "b", "listed-2", "c"]);
});

it("keeps five loading rows until the board list is known", () => {
  state.answer = ranked("a");
  const { container, rerender } = render(rail(null));
  expect(screen.queryByRole("link")).toBeNull();
  expect(container.querySelectorAll('ul[aria-busy="true"] li')).toHaveLength(MORE_ROWS);
  rerender(rail([]));
  expect(rowIds()).toEqual(["a"]);
});

it("keeps the side it was first placed on when a later board page covers every popular post", () => {
  state.answer = ranked("a");
  const { rerender } = render(rail([]));
  expect(screen.getByRole("complementary")).not.toHaveAttribute("data-inline");
  rerender(rail(["a"]));
  expect(screen.queryByText("이번 주의 인기글")).toBeNull();
  expect(screen.getByRole("complementary")).toHaveAttribute("data-empty");
  expect(screen.getByRole("complementary")).not.toHaveAttribute("data-inline");
});

it("shows the next group of ranked posts below the same heading", () => {
  state.answer = ranked(...Array.from({ length: 9 }, (_, index) => String(index)));
  render(<PostDetailMore slug="elina" postId="0" locale="ko" listedIds={[]} />);
  fireEvent.click(screen.getByRole("button", { name: "더 보기" }));
  expect(screen.getAllByRole("link").map(row => row.textContent?.[0])).toEqual(["6", "7", "8"]);
  expect(screen.queryByRole("button", { name: "더 보기" })).toBeNull();
});

it("renders only the available rows when the page has few other posts", () => {
  state.answer = ranked("a", "current");
  const { container } = render(rail());
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(container.querySelectorAll("li")).toHaveLength(1);
});

it("leaves a zero count out, and the whole count line when both are zero", () => {
  state.answer = () => ({ status: "ready", data: { items: [post("a", { likeCount: 2, commentCount: 0 }), post("b", { likeCount: 0, commentCount: 0 })] } });
  render(rail());
  expect(screen.getAllByRole("link").map(row => row.textContent)).toEqual(["a 제목좋아요 2", "b 제목"]);
});

it("draws no section, only the banner place, when no other popular post is left", () => {
  state.answer = ranked("current");
  render(rail());
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByRole("complementary")).toHaveAttribute("data-empty");
  expect(screen.getByRole("complementary")).toHaveAttribute("data-inline");
  expect(screen.queryByText("이번 주의 인기글")).toBeNull();
  expect(screen.getByTestId("banner")).toBeVisible();
});

it("offers a retry when the list cannot be read, and no banner on a brand page", () => {
  state.answer = () => ({ status: "error" });
  render(rail([], { slug: "brand", banner: false }));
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
  render(rail());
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

it("reads the ranking with the board post schema", () => {
  const id = "22222222-2222-4222-8222-222222222222";
  const fanPost = post(id);
  expect(parseMore({ items: [fanPost] })).toEqual({ items: [fanPost] });
  expect(moreTitle({ body: "첫 줄\n둘째 줄" })).toBe("첫 줄");
});
