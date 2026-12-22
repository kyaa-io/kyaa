import { readFileSync } from "node:fs";
import { join } from "node:path";
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PostBoardList, POST_BOARD_ROWS } from "./post-board-list";

type Answer = { status: "ready"; data: unknown } | { status: "loading" } | { status: "error" };
const state = vi.hoisted(() => ({ urls: [] as string[], position: { status: "loading" } as unknown, feed: (_url: string) => ({ status: "loading" }) as unknown, retry: vi.fn() }));
vi.mock("@/features/fanpage/ui/use-community-resource", () => ({ useCommunityResource: (url: string | null) => {
  if (url === null) return { state: { status: "loading" }, pending: false, retry: vi.fn() };
  state.urls.push(url);
  return { state: (url.includes("/board-position") ? state.position : state.feed(url)) as Answer, pending: false, retry: state.retry };
} }));
vi.mock("@/features/group-social/profile-window", () => ({ ProfileAuthor: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

const id = (n: number) => `11210000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const item = (n: number) => ({
  kind: "fan_post", id: id(n), celebritySlug: "elina", body: `${n}번 글\n본문`, visibility: "public", revision: 1, author: { nickname: "팬", avatarUrl: "/images/avatars/star-pink.webp" },
  assets: [], video: null, createdAt: "2026-11-10T00:00:00Z", updatedAt: "2026-11-10T00:00:00Z", isOwner: false, likeCount: 0, liked: false, commentCount: 0,
});
const listPage = (from: number, total?: number) => ({ status: "ready", data: { items: Array.from({ length: POST_BOARD_ROWS }, (_, index) => item(from + index)), nextCursor: "next", unavailableSources: [], ...(total === undefined ? {} : { total }) } });
const offsetOf = (url: string) => Number(new URL(url, "https://kyaa.test").searchParams.get("offset"));
const feedUrls = () => state.urls.filter(url => url.includes("/feed?"));
const onListed = vi.fn();
const view = (postId = id(13)) => <PostBoardList slug="elina" postId={postId} locale="ko" creatorName="엘리나" onListed={onListed} />;
beforeEach(() => { state.urls = []; state.position = { status: "ready", data: { before: 12 } }; state.feed = url => listPage(offsetOf(url) + 1, 95); state.retry.mockReset(); onListed.mockReset(); });
afterEach(cleanup);

it("opens the fan board at the numbered page that holds the post and marks only that row", () => {
  const { container } = render(view());
  expect(state.urls[0]).toBe(`/api/posts/${id(13)}/board-position?locale=ko`);
  expect(feedUrls()[0]).toBe("/api/celebrities/elina/feed?locale=ko&source=fans&limit=10&offset=10");
  expect(screen.getByRole("heading", { name: "자유게시판" })).toBeTruthy();
  expect(screen.getByRole("link", { name: /전체 보기/ })).toHaveAttribute("href", expect.stringContaining("source=fans"));
  const current = container.querySelectorAll('[aria-current="page"]');
  expect([...current].map(node => node.textContent)).toEqual(["13번 글", "2"]);
  expect(container.querySelectorAll("[data-fan-post-row]")).toHaveLength(POST_BOARD_ROWS);
  expect(container.querySelectorAll("[data-fan-post-row][data-current]")).toHaveLength(1);
  expect(onListed).toHaveBeenLastCalledWith(Array.from({ length: 10 }, (_, index) => id(11 + index)));
});

it("keeps the list card rows 16px inside the card, as on the fan board (the row owns it)", () => {
  const css = (file: string) => readFileSync(join(__dirname, file), "utf8");
  expect(css("../../../components/fan-ui/fan-post-row.module.css")).toMatch(/\[data-fan-surface-card\]\[data-appearance="list"\] \.row \{ padding-inline: var\(--space-4\); \}/);
  expect(css("post-board-list.module.css")).not.toMatch(/padding-inline/);
});

it("moves between numbered pages inside a fixed block", () => {
  render(view());
  const pager = () => screen.getByRole("navigation", { name: "자유게시판" });
  expect(within(pager()).getAllByRole("button").map(button => button.textContent)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
  fireEvent.click(within(pager()).getByRole("button", { name: "3" }));
  expect(feedUrls().at(-1)).toContain("offset=20");
  expect(within(pager()).getByRole("button", { name: "3" })).toHaveAttribute("aria-current", "page");
});

it("asks for no list until the post's place is known, then falls back to the first page when it cannot be read", () => {
  state.position = { status: "loading" };
  const { rerender } = render(view());
  expect(feedUrls()).toEqual([]);
  expect(onListed).toHaveBeenLastCalledWith(null);
  state.position = { status: "error" };
  rerender(view());
  expect(feedUrls().at(-1)).toContain("offset=0");
});

it("offers one retry when the list cannot be read and tells the rail that nothing is listed", () => {
  state.feed = () => ({ status: "error" });
  render(view());
  fireEvent.click(within(screen.getByRole("status")).getByRole("button", { name: "다시 시도" }));
  expect(state.retry).toHaveBeenCalledTimes(1);
  expect(onListed).toHaveBeenLastCalledWith([]);
});

it("counts the pages it can know when the answer carries no total", () => {
  state.position = { status: "ready", data: { before: 0 } };
  state.feed = () => listPage(1);
  render(view(id(1)));
  expect(within(screen.getByRole("navigation", { name: "자유게시판" })).getAllByRole("button").map(button => button.textContent)).toEqual(["1", "2"]);
});

it("draws nothing for a board with no readable rows", () => {
  state.position = { status: "error" };
  state.feed = () => ({ status: "ready", data: { items: [], nextCursor: null, unavailableSources: [], total: 0 } });
  expect(render(view()).container.innerHTML).toBe("");
});
