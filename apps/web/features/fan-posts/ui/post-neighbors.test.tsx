import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
import { neighborLabels, PostNeighbors } from "./post-neighbors";

const state = vi.hoisted(() => ({ url: "", answer: { status: "loading" } as unknown, retry: vi.fn() }));
vi.mock("@/features/fanpage/ui/use-community-resource", () => ({ useCommunityResource: (url: string) => { state.url = url; return { state: state.answer, pending: false, retry: state.retry }; } }));

const post = (id: string) => ({
  id, celebritySlug: "elina", body: `${id} 제목\n본문`, visibility: "public" as const, revision: 1, author: { nickname: "팬", avatarUrl: "/images/avatars/star-pink.webp" },
  assets: [], video: null, createdAt: "2026-11-10T00:00:00Z", updatedAt: "2026-11-10T00:00:00Z", isOwner: false, likeCount: 3, liked: false, commentCount: 0,
});
const show = () => render(<PostNeighbors postId="now" slug="elina" locale="ko" boardHref="/elina?tab=board" />);
beforeEach(() => { state.retry.mockReset(); });
afterEach(cleanup);

it("lists the newer post as the previous one above the older next one, each linking back to the same board", () => {
  state.answer = { status: "ready", data: { newer: post("new"), older: post("old") } };
  show();
  expect(state.url).toBe("/api/posts/now/neighbors?locale=ko");
  expect(screen.getByRole("navigation", { name: "이전글·다음글" })).toBeTruthy();
  const rows = screen.getAllByRole("link");
  expect(rows.map(row => row.textContent)).toEqual(["이전글new 제목3", "다음글old 제목3"]);
  expect(rows[0]!.getAttribute("href")).toBe("/c/elina/community/new?locale=ko&returnTo=%2Felina%3Ftab%3Dboard");
  // A count of zero is left out; the like count keeps its spoken name.
  expect(rows[0]!.querySelectorAll("[aria-label]")).toHaveLength(1);
});

it("draws one row for the first or the last post and nothing for the only post", () => {
  state.answer = { status: "ready", data: { newer: null, older: post("old") } };
  const first = show();
  expect(first.container.querySelectorAll("li")).toHaveLength(1);
  expect(first.container.textContent).not.toContain("이전글");
  first.unmount();
  state.answer = { status: "ready", data: { newer: null, older: null } };
  expect(show().container.innerHTML).toBe("");
});

it("keeps two rows of height while loading and offers one retry on failure", () => {
  state.answer = { status: "loading" };
  const loading = show();
  expect(loading.container.querySelector('[aria-busy="true"]')!.children).toHaveLength(2);
  loading.unmount();
  state.answer = { status: "error" };
  show();
  fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
  expect(state.retry).toHaveBeenCalledTimes(1);
});

it("shows the same photo cell as the post list for the first photo or video, and no cell without one", () => {
  state.answer = { status: "ready", data: {
    newer: { ...post("new"), assets: [{ id: "first", width: 4, height: 3 }, { id: "second", width: 4, height: 3 }] },
    older: { ...post("old"), video: { id: "clip" } },
  } };
  const media = show();
  expect([...media.container.querySelectorAll("[data-fan-post-thumb] img")].map(image => image.getAttribute("src")))
    .toEqual(["/api/content-assets/first?size=thumbnail", "/api/fan-posts/media/clip?variant=thumbnail#video"]);
  expect(media.container.querySelector('[data-side="older"] [data-fan-post-play]')).not.toBeNull();
  expect(media.container.querySelector('[data-side="newer"] [data-fan-post-play]')).toBeNull();
  // A photo that cannot be read leaves no empty box behind.
  fireEvent.error(media.container.querySelector("[data-fan-post-thumb] img")!);
  expect(media.container.querySelector('[data-side="newer"] [data-fan-post-thumb]')).toBeNull();
  media.unmount();
  // An img request carries no login, so a members-only post stays text only, as in the list.
  state.answer = { status: "ready", data: { newer: { ...post("members"), visibility: "members", assets: [{ id: "locked", width: 4, height: 3 }] }, older: post("plain") } };
  expect(show().container.querySelector("[data-fan-post-thumb]")).toBeNull();
});

it("names the list and both directions in all 13 languages", () => {
  expect(APP_LOCALES).toHaveLength(13);
  for (const locale of APP_LOCALES) expect(neighborLabels[locale].every(label => label.trim().length > 0)).toBe(true);
});
