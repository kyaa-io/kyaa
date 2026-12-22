import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FanPostDetail } from "./fan-post-detail";

// 크리에이터 표시 1단계(팬페이지 댓글): 본인 댓글=표시 1·등급 0, 일반 팬=등급만, 등급 없는 댓글=둘 다 없음.
const getAccessToken = async () => "token";
vi.mock("@/features/auth/client/auth-fallback", () => ({ usePrivy: () => ({ ready: true, authenticated: true, user: { id: "viewer" }, getAccessToken }) }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => ({ ready: true, ownerId: "viewer", generation: 0 }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

const postId = "10000000-0000-4000-8000-000000000001";
const post = { id: postId, celebritySlug: "artist", body: "A fan story", visibility: "public", revision: 1, author: { nickname: "Writer", avatarUrl: "/images/avatars/star-pink.webp" }, assets: [], createdAt: "2026-10-18T00:00:00Z", updatedAt: "2026-10-18T00:00:00Z", isOwner: false, likeCount: 0, liked: false, commentCount: 3 };
const comment = (n: number, nickname: string, extra: Record<string, unknown>) => ({ id: `20000000-0000-4000-8000-00000000000${n}`, postId, parentId: null, body: `답글 내용 ${n}`, revision: 1, author: { nickname, avatarUrl: "/images/avatars/star-pink.webp", ...(extra.tier ? { tier: extra.tier } : {}) }, createdAt: "2026-10-18T01:00:00Z", isOwner: false, artist: extra.artist, reactions: [] });
beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    if (input === "/api/content-translations" || input === "/api/display-translations") return Response.json({ error: { code: "TRANSLATION_UNAVAILABLE" } }, { status: 503 });
    if (input.includes("/comments?")) return Response.json({ items: [comment(1, "본인", { artist: true, tier: "Gold" }), comment(2, "일반팬", { artist: false, tier: "Gold" }), comment(3, "등급없음", {})], nextCursor: null });
    if (input.startsWith("/api/posts/")) return Response.json({ post });
    return Response.json({ items: [], nextCursor: null, unavailableSources: [] });
  }));
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("the creator's comment shows the mark and no grade, a fan's only the grade, an ungraded one neither", async () => {
  render(<FanPostDetail postId={postId} locale="ko" />);
  const row = async (text: string) => (await screen.findByText(text)).closest("li")!;
  const counts = (li: Element) => [li.querySelectorAll("[data-fan-tag='artist']").length, li.querySelectorAll("[data-author-tier]").length];
  expect(counts(await row("답글 내용 1"))).toEqual([1, 0]);
  expect(counts(await row("답글 내용 2"))).toEqual([0, 1]);
  expect(counts(await row("답글 내용 3"))).toEqual([0, 0]);
});
