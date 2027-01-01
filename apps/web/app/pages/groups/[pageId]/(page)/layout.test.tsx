import type { ReactNode } from "react";
import { act, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { legacyVisualCreator } from "@/e2e/groups-local/legacy-visual-fixtures";
import { useGroupPage } from "@/features/groups/ui/group-page-context";
import { CreatorGroupHome } from "@/features/groups/ui/creator-group-home";
import type { GroupDetail } from "@/features/groups/domain/contracts";

const PAGE_ID = "f1630000-0000-4000-8000-000000000001";
const INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0";
const VISIT_KEY = "byus.creator-page.visit.v1";
const creator = legacyVisualCreator("ko");
const detail = {
  page: { id: PAGE_ID, kind: "fan", celebrityId: "10000000-0000-4000-8000-000000000009", slug: creator.slug, name: creator.name, description: "", memberCount: 3, question: null, imageUrl: null },
  membership: null, bookmarked: false,
} as unknown as GroupDetail;

// What the server reads for the first HTML, and what the browser reads after it.
const server = vi.hoisted(() => ({ cookies: [] as string[], detail: null as unknown, creator: (() => null) as () => unknown }));
const browser = vi.hoisted(() => ({ detail: undefined as unknown, creator: undefined as unknown, authenticated: false }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ has: (name: string) => server.cookies.includes(name) }),
  headers: async () => new Headers({ host: "kyaa.io", "user-agent": INSTAGRAM }),
}));
vi.mock("@/features/groups/domain/availability", () => ({ groupsEnabled: () => true }));
vi.mock("@/server/groups/public-detail", () => ({ loadPublicGroupDetail: async () => server.detail, loadPublicGroupPostsEmpty: async () => false, loadPublicGroupHasArtists: async () => false }));
vi.mock("@/server/seo/public-content", () => ({ loadSeoCreator: async () => server.creator() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("locale=ko"), usePathname: () => `/pages/groups/${PAGE_ID}`, useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/features/groups/ui/use-group-resource", async (importOriginal) => ({ ...await importOriginal<typeof import("@/features/groups/ui/use-group-resource")>(), useGroupRequest: () => ({ request: () => new Promise(() => {}), ready: true, authenticated: browser.authenticated, ownerKey: "guest" }), useGroupResource: () => ({ data: browser.detail, loading: !browser.detail, error: false, retry: vi.fn(), request: vi.fn(), ready: true, authenticated: browser.authenticated, ownerKey: "guest" }) }));
vi.mock("@/features/groups/ui/use-linked-fanpage", () => ({ useLinkedFanpage: (page: unknown) => ({ data: page ? browser.creator : undefined, error: false, retry: vi.fn() }) }));
vi.mock("@/features/groups/ui/use-chat-unread", () => ({ useChatUnread: () => 0 }));
vi.mock("@/features/groups/ui/use-group-preload", () => ({ usePreloadGroupResource: () => vi.fn() }));
vi.mock("@/features/groups/ui/use-group-presence", async (importOriginal) => ({ ...await importOriginal<typeof import("@/features/groups/ui/use-group-presence")>(), useOwnGroupPresence: () => ({ error: false, retry: vi.fn() }) }));
vi.mock("@/features/groups/ui/group-presence", () => ({ GroupVisitLine: () => null, GroupPresence: () => null }));
vi.mock("@/features/groups/ui/group-shell", () => ({ GroupShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/features/groups/ui/creator-group-home-aside", () => ({ CreatorGroupHomeAside: ({ shortcuts }: { shortcuts?: ReactNode }) => <aside>{shortcuts}</aside> }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: true, authenticated: browser.authenticated, user: undefined }) }));
vi.mock("@/components/fan-ui/use-owned-fan-resource", () => ({ useOwnedFanResource: () => ({ state: { status: "loading" }, retry: vi.fn() }) }));
vi.mock("@/features/content-safety/ui/use-automatic-translation", () => ({ TranslationControl: () => null, useAutomaticTranslation: ({ texts }: { texts: readonly string[] }) => ({ observeElement: () => {}, texts }) }));
vi.mock("@/features/media/ui/creator-media-panel", () => ({ CreatorMediaPanel: () => null }));
vi.mock("@/features/fanpage/ui/use-community-resource", () => ({ useCommunityResource: () => ({ state: { status: "loading" }, retry: vi.fn() }) }));
vi.mock("@/features/commerce/ui/creator-commerce-home", () => ({ CreatorCommerceHome: () => null, CreatorLiveSlot: () => null }));
vi.mock("@/features/reaction/ui/reaction-action", () => ({ ReactionAction: ({ variant, firstVisit }: { variant?: string; firstVisit?: boolean }) => variant === "header" ? <button data-testid="chip" /> : firstVisit ? <button data-testid="large-like" /> : null }));
import GroupPageLayout from "./layout";

/** The home of the page, drawn like GroupDetailScreen: only once the browser has the creator. */
const open = async () => GroupPageLayout({ params: Promise.resolve({ pageId: PAGE_ID }), children: <Home /> });
function Home() { return useGroupPage().celebrity ? <CreatorGroupHome celebrity={creator} locale="ko" channelId={null} /> : null; }

/** The first HTML as the failed (or successful) server reads left it, then the browser's own reads landing. */
async function visit() {
  browser.detail = undefined; browser.creator = undefined;
  const view = render(await open());
  const before = window.sessionStorage.getItem(VISIT_KEY);
  browser.detail = detail; browser.creator = creator;
  const landed = await open();
  await act(async () => { view.rerender(landed); });
  return before;
}

beforeEach(() => {
  Object.assign(server, { cookies: [], detail, creator: () => creator });
  browser.authenticated = false;
  window.localStorage.clear(); window.sessionStorage.clear();
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(INSTAGRAM);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {} }));
});

it.each([
  ["the public detail", () => { server.detail = null; }],
  ["the creator", () => { server.creator = () => { throw new Error("down"); }; }],
] as const)("shows the large like when the server could not read %s but the browser could", async (_name, fail) => {
  fail();
  // Nothing is decided while the page is unknown: a failed read is not a sign-in or a return visit.
  expect(await visit()).toBeNull();
  expect(screen.getAllByTestId("large-like")).toHaveLength(1);
  expect(screen.queryByTestId("chip")).toBeNull();
  expect(window.sessionStorage.getItem(VISIT_KEY)).toBe("first");
});

it("keeps a returning browser on the chip after the same failed read", async () => {
  server.detail = null;
  window.localStorage.setItem("byus.creator-page.seen.v1", "1");
  await visit();
  expect(screen.getByTestId("chip")).toBeInTheDocument();
  expect(screen.queryByTestId("large-like")).toBeNull();
  expect(window.sessionStorage.getItem(VISIT_KEY)).toBe("return");
});

it.each([[true], [false]])("keeps a browser with a sign-in cookie on the chip (server reads succeed: %s)", async (succeeds) => {
  server.cookies = ["privy-token"];
  if (!succeeds) server.detail = null;
  await visit();
  expect(screen.getByTestId("chip")).toBeInTheDocument();
  expect(screen.queryByTestId("large-like")).toBeNull();
  expect(window.sessionStorage.getItem(VISIT_KEY)).toBe("return");
});

it("shows the large like when every read succeeds", async () => {
  await visit();
  expect(screen.getAllByTestId("large-like")).toHaveLength(1);
  expect(screen.queryByTestId("chip")).toBeNull();
  expect(window.sessionStorage.getItem(VISIT_KEY)).toBe("first");
});
