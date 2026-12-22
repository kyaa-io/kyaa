import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FanPostRow } from "@/components/fan-ui/fan-post-row";
import { AuthorIdentityMark } from "./group-artist-mark";
import { GroupMembers } from "./group-members";

// 크리에이터 표시 1단계: 본인 연결이 있는 계정은 등급 없이 크리에이터 표시 하나, 일반 팬은 등급만, 익명 글은 둘 다 없다.
const context = vi.hoisted(() => ({
  members: { data: undefined as Record<string, unknown> | undefined },
}));
vi.mock("@/features/group-social/profile-modal", () => ({ ProfileModal: () => null }));
vi.mock("./use-group-resource", () => ({ useGroupResource: () => ({ data: context.members.data, error: false, loading: false, authenticated: true, ownerKey: "owner:1", retry: vi.fn() }) }));
vi.mock("@/features/rankings/ui/use-ranking-resource", () => ({ useRankingResource: () => ({ state: { status: "loading" } }) }));
vi.mock("./group-page-context", () => ({ useOptionalGroupPage: () => ({ presence: { data: { artists: [{ profileId: "pf-artist" }] } } }) }));

afterEach(() => { cleanup(); context.members.data = undefined; });

const tier = (root: ParentNode) => root.querySelectorAll("[data-author-tier]").length;
const mark = (root: ParentNode) => root.querySelectorAll("[data-fan-tag='artist']").length;
const words = (root: ParentNode) => [...root.querySelectorAll("[data-fan-tag='artist']")].map(node => node.textContent);

describe("AuthorIdentityMark", () => {
  it("the creator gets the mark and no grade, a fan only the grade, an anonymous author neither", () => {
    const view = render(<><div data-case="creator"><AuthorIdentityMark artist tier="Gold" locale="ko" /></div><div data-case="fan"><AuthorIdentityMark artist={false} tier="Gold" locale="ko" /></div><div data-case="anonymous"><AuthorIdentityMark locale="ko" /></div></>);
    const at = (name: string) => view.container.querySelector(`[data-case=${name}]`)!;
    expect([mark(at("creator")), tier(at("creator"))]).toEqual([1, 0]);
    expect([mark(at("fan")), tier(at("fan"))]).toEqual([0, 1]);
    expect([mark(at("anonymous")), tier(at("anonymous"))]).toEqual([0, 0]);
  });
  it.each([["ko", "크리에이터"], ["en", "Creator"], ["ja", "クリエイター"], ["zh-Hans", "创作者"], ["zh-Hant", "創作者"], ["es", "Creador"], ["id", "Kreator"], ["vi", "Nhà sáng tạo"], ["th", "ครีเอเตอร์"], ["pt", "Criador"], ["fr", "Créateur"], ["ru", "Автор"]] as const)("says one word in %s", (locale, word) => {
    const view = render(<AuthorIdentityMark artist locale={locale} />);
    expect(words(view.container)).toEqual([word]);
  });
});

describe("board row (FanPostRow)", () => {
  const row = (props: Record<string, unknown>) => render(<FanPostRow href="/p/1" locale="ko" title="글" author="엘리나" authorTier="Gold" {...props} />);
  it("creator: mark only", () => { const { container } = row({ authorArtist: true }); expect([mark(container), tier(container)]).toEqual([1, 0]); expect(words(container)).toEqual(["크리에이터"]); });
  it("fan: grade only", () => { const { container } = row({}); expect([mark(container), tier(container)]).toEqual([0, 1]); });
  it("anonymous: neither", () => { const { container } = row({ author: "익명", authorTier: undefined }); expect([mark(container), tier(container)]).toEqual([0, 0]); });
});

describe("fan ranking list (GroupMembers)", () => {
  const row = (profileId: string, nickname: string, rank: number, tierName: string | null) => ({ profileId, nickname, avatarUrl: null, tier: tierName, stage: tierName ? "gold-2" : undefined, role: "member", rank, points: 3, favorite: null, stamps: 0 });
  it("the creator row has the mark and no grade; a fan row has the grade", async () => {
    context.members.data = { items: [row("pf-artist", "크리에이터 본인", 1, "Gold"), row("pf-fan", "일반 팬", 2, "Gold")], nextCursor: null };
    const { fireEvent } = await import("@testing-library/react");
    const view = render(<GroupMembers pageId="e9700000-0000-4000-8000-000000000001" locale="ko" member />);
    fireEvent.click(screen.getByRole("button", { name: "팬 랭킹" }));
    const [artistRow, fanRow] = screen.getAllByRole("listitem");
    expect([mark(artistRow!), tier(artistRow!)]).toEqual([1, 0]);
    expect([mark(fanRow!), tier(fanRow!)]).toEqual([0, 1]);
    expect(within(artistRow!).getByText("크리에이터")).toBeTruthy();
    expect(view.container.querySelectorAll("[data-role-badge='artist']")).toHaveLength(0);
  });
});
