import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PostCard } from "./post-card";
import type { FanPost } from "../domain/content";

// 크리에이터 표시 1단계(팬페이지 글 머리): 본인=표시 1·등급 0, 일반 팬=등급만, 등급 없는 작성자=둘 다 없음.
const context = vi.hoisted(() => ({
  auth: { ready: true, authenticated: true, user: { id: "me" }, getAccessToken: async () => "token" },
  session: { ready: true, ownerId: "me", generation: 1 },
}));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => context.auth }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => context.session }));
vi.mock("@/features/content-safety/ui/use-content-mutation", () => ({ useContentMutation: () => ({ busy: false, error: "", request: vi.fn() }) }));
vi.mock("@/features/content-safety/ui/content-actions", async importOriginal => ({ ...await importOriginal<typeof import("@/features/content-safety/ui/content-actions")>(), ContentActions: () => null }));
vi.mock("@/features/content-safety/ui/content-asset", () => ({ ContentAssetImage: () => null }));
vi.mock("@/features/content-safety/ui/authenticated-media", () => ({ AuthenticatedMedia: () => null }));
vi.mock("@base-ui/react/menu", () => ({ Menu: { Root: ({ children }: { children: React.ReactNode }) => children, Trigger: () => null, Portal: ({ children }: { children: React.ReactNode }) => children, Positioner: ({ children }: { children: React.ReactNode }) => children, Popup: ({ children }: { children: React.ReactNode }) => children, Item: ({ children }: { children: React.ReactNode }) => children } }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const tier = (root: ParentNode) => root.querySelectorAll("[data-author-tier]").length;
const mark = (root: ParentNode) => root.querySelectorAll("[data-fan-tag='artist']").length;

describe("fan page post header", () => {
  const post = (extra: Partial<FanPost>): FanPost => ({ id: "10000000-0000-4000-8000-000000000001", celebritySlug: "artist", body: "제목\n본문", visibility: "public", revision: 1, author: { nickname: "엘리나", avatarUrl: "/images/avatars/star-pink.webp", tier: "Gold" }, assets: [], createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z", isOwner: false, likeCount: 0, liked: false, commentCount: 0, ...extra });
  const open = (value: FanPost, detail: boolean) => { vi.stubGlobal("fetch", vi.fn(async () => Response.json({ open: [] }))); return render(detail ? <PostCard presentation="board" detail post={value} locale="ko" onChanged={vi.fn()} /> : <PostCard post={value} locale="ko" onChanged={vi.fn()} />); };
  it.each([[true], [false]])("creator shows the mark and no grade (board detail %s)", detail => {
    const { container } = open(post({ artist: true }), detail);
    expect([mark(container), tier(container)]).toEqual([1, 0]);
  });
  it.each([[true], [false]])("fan shows the grade and no mark (board detail %s)", detail => {
    const { container } = open(post({ artist: false }), detail);
    expect([mark(container), tier(container)]).toEqual([0, 1]);
  });
  it.each([[true], [false]])("a post without a grade shows neither (board detail %s)", detail => {
    const { container } = open(post({ author: { nickname: "익명", avatarUrl: "/images/avatars/star-pink.webp" } }), detail);
    expect([mark(container), tier(container)]).toEqual([0, 0]);
  });
});

