import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ShortsFeed } from "./shorts-feed";
import type { HomeShort } from "../domain/home-gallery";

const mocks = vi.hoisted(() => ({ wide: false, authenticated: true, items: [] as { id: string; body: string; createdAt: string; isOwner: boolean; author: { nickname: string } }[], urls: [] as (string | null)[] }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: true, authenticated: mocks.authenticated }) }));
vi.mock("@/features/content-safety/ui/use-content-mutation", () => ({ useContentMutation: () => ({ request: vi.fn(), busy: false, error: "" }) }));
vi.mock("@/features/fanpage/ui/use-community-resource", () => ({ useCommunityResource: (url: string | null) => { mocks.urls.push(url); return { retry: vi.fn(), state: !url ? { status: "loading" } : url.includes("/comments") ? { status: "ready", data: { items: mocks.items, nextCursor: null } } : { status: "ready", data: { reaction: null, likeCount: 3, dislikeCount: 0, commentCount: mocks.items.length } } }; } }));
vi.mock("./shorts-player", () => ({ ShortsPlayer: ({ item }: { item: HomeShort }) => <div title={item.title} /> }));

const items = ["videoAAAAAA", "videoBBBBBB"].map((videoId, i) => ({ id: `s${i}`, platform: "youtube", videoId, title: `영상 ${i}`, href: `https://www.youtube.com/watch?v=${videoId}`, creator: { slug: "a", name: "A" } })) as HomeShort[];
const width = (wide: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({ matches: wide && query === "(min-width: 64rem)", media: query, addEventListener() {}, removeEventListener() {} }));
beforeEach(() => { mocks.authenticated = true; mocks.items = [{ id: "c1", body: "첫 댓글", createdAt: "2026-11-27T00:00:00Z", isOwner: false, author: { nickname: "팬" } }]; mocks.urls = []; });
afterEach(() => vi.unstubAllGlobals());

it("draws the kyaa header: home wordmark, the shorts title and one close button", () => {
  width(false);
  const onClose = vi.fn();
  const { container } = render(<ShortsFeed items={items} locale="ko" onClose={onClose} />);
  const header = container.querySelector<HTMLElement>("[data-shorts-header]")!;
  expect(within(header).getByRole("link", { name: "kyaa 홈" })).toHaveAttribute("href", "/?locale=ko");
  expect(within(header).getByText("숏폼")).toBeInTheDocument();
  fireEvent.click(within(header).getByRole("button", { name: "닫기" }));
  expect(onClose).toHaveBeenCalledOnce();
});

it("keeps the comments open in a column from 1024px, without opening a dialog", () => {
  width(true);
  render(<ShortsFeed items={items} locale="ko" onClose={() => {}} />);
  const column = screen.getByRole("region", { name: "댓글" });
  expect(within(column).getByRole("heading", { name: "댓글 1" })).toBeInTheDocument();
  expect(within(column).getByText("첫 댓글")).toBeInTheDocument();
  expect(within(column).getByRole("textbox", { name: "댓글 쓰기" })).not.toHaveFocus();
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "댓글" }));
  expect(within(column).getByRole("textbox", { name: "댓글 쓰기" })).toHaveFocus();
});

it("leaves the video list where it is when arrow keys are pressed in the comment column", () => {
  width(true);
  const { container } = render(<ShortsFeed items={items} locale="ko" onClose={() => {}} />);
  const feed = container.querySelector<HTMLElement>("[tabindex='0']")!;
  Object.defineProperty(feed, "clientHeight", { value: 600 });
  fireEvent.keyDown(screen.getByRole("heading", { name: "댓글 1" }), { key: "ArrowDown" });
  expect(feed.scrollTop).toBe(0);
  fireEvent.keyDown(feed, { key: "ArrowDown" });
  expect(feed.scrollTop).toBe(600);
});

it("below 1024px reads no comments until asked, and the bottom bar opens the sheet ready to write", async () => {
  width(false);
  render(<ShortsFeed items={items} locale="ko" onClose={() => {}} />);
  expect(screen.queryByRole("region", { name: "댓글" })).toBeNull();
  expect(mocks.urls.some(url => url?.includes("/comments"))).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "댓글 쓰기" }));
  const sheet = screen.getByRole("dialog", { name: "댓글" });
  expect(within(sheet).getByText("첫 댓글")).toBeInTheDocument();
  await waitFor(() => expect(within(sheet).getByRole("textbox", { name: "댓글 쓰기" })).toHaveFocus());
});

it("shows the empty line and sends a signed-out reader to sign in from the column", () => {
  width(true);
  mocks.items = []; mocks.authenticated = false;
  render(<ShortsFeed items={items} locale="ko" onClose={() => {}} />);
  const column = screen.getByRole("region", { name: "댓글" });
  expect(within(column).getByText("아직 댓글 없음")).toBeInTheDocument();
  expect(within(column).queryByRole("textbox")).toBeNull();
  expect(within(column).getByRole("link", { name: "로그인하고 참여하기" }).getAttribute("href")).toContain("login");
});
