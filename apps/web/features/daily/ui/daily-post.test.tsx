// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicItem } from "@/features/post-items/domain/post-items";
import type { DailyPost } from "../domain/daily";

vi.mock("@/features/content-safety/ui/use-automatic-translation", () => ({ useAutomaticTranslation: ({ texts }: { texts: readonly string[] }) => ({ observeElement: () => {}, showing: false, texts }) }));
vi.mock("@/features/groups/ui/use-group-resource", () => ({ useGroupRequest: () => ({ request: vi.fn(), ready: true, authenticated: false, ownerKey: null }) }));
vi.mock("./daily-heart", () => ({ DailyHeart: () => null }));
import { DailyPostItem } from "./daily-post";

afterEach(cleanup);
const item = { id: "00000000-0000-4000-8000-000000000001", category: "beauty", name: "원데이 루시네이트", brand: null, priceBand: null, linkUrl: null, comment: null, region: null, address: null, hours: null, accessNote: null, lat: null, lng: null, isAd: true, sortOrder: 0 } as PublicItem;
const post = { id: "00000000-0000-4000-8000-0000000000aa", slug: "post-1", celebritySlug: "elina", celebrityName: "엘리나", celebrityImage: null, text: "오늘의 기록", items: [item], likeCount: 0, viewerLiked: false, picture: { kind: "photo", src: "/a.webp", width: 1080, height: 1440 } } as unknown as DailyPost;

/** Every click that reached a link, whether or not it was the thing pressed. */
function draw() {
  const followed: string[] = [];
  render(<ul onClickCapture={event => { const link = (event.target as Element).closest("a"); if (link) { followed.push(link.getAttribute("href")!); event.preventDefault(); } }}>
    <DailyPostItem post={post} locale="ko" returnTo="/daily?locale=ko" category={null} />
  </ul>);
  return followed;
}

describe("DailyPostItem", () => {
  it("opens the item list from the tag on the picture without following the picture's link", () => {
    const followed = draw(), before = window.location.href;
    const tag = screen.getByRole("button", { name: "뷰티 1" });
    expect(tag.closest("a")).toBeNull();
    fireEvent.click(tag);
    expect(within(screen.getByRole("dialog")).getByText("원데이 루시네이트")).toBeInTheDocument();
    expect(followed).toEqual([]);
    expect(window.location.href).toBe(before);
  });
  it("opens the post from the item's name through the same link as the picture", () => {
    const followed = draw();
    const open = screen.getByRole("link", { name: "엘리나 · 오늘의 기록 · 광고 원데이 루시네이트" });
    expect(open).toContainElement(document.querySelector("[data-daily-lead]"));
    expect(open).toContainElement(document.querySelector("img[src='/a.webp']"));
    fireEvent.click(screen.getByText("원데이 루시네이트"));
    expect(followed).toEqual(["/c/elina/notices/post-1?locale=ko&returnTo=%2Fdaily%3Flocale%3Dko"]);
  });
});
