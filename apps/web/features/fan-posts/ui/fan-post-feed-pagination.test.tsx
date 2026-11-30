import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FanPostFeed } from "./fan-post-feed";

const resource = vi.hoisted(() => ({ state: { status: "ready", data: { items: [], nextCursor: null, unavailableSources: [] } } as { status: string; data: { items: never[]; nextCursor: string | null; unavailableSources: never[]; total?: number } }, retry: vi.fn(), refreshFailed: false, pending: false, urls: [] as string[] }));
vi.mock("@/features/fanpage/ui/use-community-resource", () => ({ useCommunityResource: (url: string | null) => { if (url) resource.urls.push(url); return resource; } }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: true, authenticated: false }) }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => ({ ready: true, generation: 0 }) }));
afterEach(cleanup);

const page = (total: number, nextCursor: string | null = null) => ({ status: "ready", data: { items: [], nextCursor, unavailableSources: [] as never[], total } });
const numbers = (container: HTMLElement) => [...container.querySelectorAll("[data-fan-pagination] button")].map(button => button.textContent);
const read = () => new URL(resource.urls.at(-1)!, "http://localhost").searchParams;

it("hides compact page numbers on an empty first page but keeps them on an empty later page", () => {
  resource.state = page(0);
  const view = render(<FanPostFeed slug="artist" locale="ko" compact />);
  expect(view.container.querySelector("[data-fan-pagination]")).toBeNull();
  resource.state = page(40, "c2");
  view.rerender(<FanPostFeed slug="artist" locale="ko" compact />);
  expect(numbers(view.container)).toEqual(["1", "2"]);
  fireEvent.click(screen.getByRole("button", { name: "2" }));
  resource.state = page(0);
  view.rerender(<FanPostFeed slug="artist" locale="ko" compact />);
  expect(view.container.querySelector("[data-fan-pagination] button[aria-current='page']")).toHaveTextContent("2");
  expect(screen.getByRole("button", { name: "1" })).toBeInTheDocument();
});

it("keeps the same ten numbers while moving inside a block and opens the next block with 다음", () => {
  resource.state = page(245, "c2");
  const view = render(<FanPostFeed slug="artist" locale="ko" source="fans" compact />);
  const block = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "다음"];
  expect(numbers(view.container)).toEqual(block);
  expect(read().get("offset")).toBe("0");
  fireEvent.click(screen.getByRole("button", { name: "2" }));
  expect(numbers(view.container)).toEqual(block);
  expect(read().get("offset")).toBe("20");
  expect(read().has("cursor")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "다음" }));
  // 245개 ÷ 20 = 13쪽: 둘째 묶음은 11~13이고 다음 묶음이 없다.
  expect(numbers(view.container)).toEqual(["이전", "11", "12", "13"]);
  expect(read().get("offset")).toBe("200");
  fireEvent.click(screen.getByRole("button", { name: "이전" }));
  expect(view.container.querySelector("[data-fan-pagination] button[aria-current='page']")).toHaveTextContent("10");
});

it("counts the notices of the first 전체 page when it numbers the later fan pages", () => {
  resource.state = page(27, "c2");
  const pinned = [1, 2].map(n => ({ id: `p${n}`, title: `고정 ${n}`, author: "kyaa", date: "2026-11-01T00:00:00Z", href: `/n/${n}` }));
  const view = render(<FanPostFeed slug="artist" locale="ko" source="all" compact pinnedNotices={pinned} />);
  // 첫 쪽은 고정 공지 2개 + 팬 글 8개, 남은 19개가 두 쪽.
  expect(numbers(view.container)).toEqual(["1", "2", "3"]);
  const fans = () => resource.urls.map(url => new URL(url, "http://localhost").searchParams).filter(query => query.get("source") === "fans").at(-1)!;
  expect([fans().get("limit"), fans().get("offset")]).toEqual(["8", "0"]);
  fireEvent.click(screen.getByRole("button", { name: "3" }));
  expect([fans().get("limit"), fans().get("offset")]).toEqual(["10", "18"]);
  expect(view.container.querySelector("[data-notice]")).toBeNull();
});

it("keeps older/newer links, without numbers, where CHZZK posts are mixed in", () => {
  resource.state = page(0, "c2");
  resource.state.data.total = undefined;
  const view = render(<FanPostFeed slug="artist" locale="ko" source="official" compact />);
  expect(view.container.querySelector("[data-fan-pagination]")).toBeNull();
  expect(resource.urls.at(-1)).not.toContain("offset=");
});
