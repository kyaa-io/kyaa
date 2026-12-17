import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ rpc: vi.fn(), redirect: vi.fn((to: string) => { throw new Error(`NEXT_REDIRECT ${to}`); }) }));
vi.mock("next/navigation", () => ({ redirect: state.redirect, notFound: () => { throw new Error("NEXT_NOT_FOUND"); }, usePathname: () => "/notices", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/server/config/env", () => ({ loadServerEnv: () => ({ SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "service" }) }));
vi.mock("@/server/data/client", () => ({ createClient: () => ({ rpc: state.rpc }) }));
const picture = "https://assets.example/cms-assets/public-image-assets/a.webp";
vi.mock("@/server/notice/link-card", async original => {
  const actual = await original<typeof import("@/server/notice/link-card")>();
  // Only the network read stands in; the page's own cache and attach step are real.
  return { ...actual, createViewLinkCards: () => actual.createViewLinkCards(async href => ({ href, title: "기사 제목", siteName: "한국경제", image: picture })) };
});
import HomeNoticeDetailPage from "./page";

const open = (slug: string, locale: string) => HomeNoticeDetailPage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({ locale }) });
/** The `notice` prop the page hands to the screen. */
function findNotice(element: unknown): { publishedAt: string; body: { content: unknown[] } } {
  const props = (element as { props?: { notice?: ReturnType<typeof findNotice>; children?: unknown } }).props;
  if (props?.notice) return props.notice;
  for (const child of [props?.children].flat()) if (child && typeof child === "object") return findNotice(child);
  throw new Error("no notice screen");
}
beforeEach(() => { state.rpc.mockReset(); state.redirect.mockClear(); });

describe("/notices/[slug]", () => {
  it("sends the mission book notice row to the mission book page, which carries its share and comments", async () => {
    await expect(open("dukjil-missionbook", "en")).rejects.toThrow("NEXT_REDIRECT /guide/dukjil?locale=en");
    expect(state.rpc).not.toHaveBeenCalled();
  });
  it("shows an article card on a notice saved without one, with the same publish date and no write", async () => {
    const article = "https://news.example/article/1";
    const notice = { id: "3f1d2c4b-5a6e-4f70-8b91-0c2d3e4f5a6b", slug: "wave-article", category: "guide", title: "기사 안내", pinned: false, publishedAt: "2026-10-29T03:00:00+00:00",
      body: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: article }] }] } };
    state.rpc.mockImplementation(async (name: string) => name === "read_public_home_notice" ? { data: notice, error: null }
      : name === "read_public_home_notices" ? { data: { items: [], hasMore: false }, error: null } : { data: {}, error: null });
    const page = await open("wave-article", "ko");
    const screen = findNotice(page);
    expect(screen.publishedAt).toBe(notice.publishedAt);
    expect(screen.body.content).toEqual([{ type: "paragraph", attrs: { linkCard: { href: article, title: "기사 제목", siteName: "한국경제", image: picture } }, content: [{ type: "text", text: article }] }]);
    expect(state.rpc.mock.calls.map(call => call[0]).every(name => String(name).startsWith("read_"))).toBe(true);
  });
  it("shows a news notice's publisher line as the article card, and leaves the same line of another notice as written", async () => {
    const article = "https://news.example/article/2";
    const line = { type: "paragraph", content: [{ type: "text", text: "한국경제 · 원문", marks: [{ type: "link", attrs: { href: article } }] }] };
    const notice = { id: "3f1d2c4b-5a6e-4f70-8b91-0c2d3e4f5a6c", slug: "news-article", category: "news", title: "기사 원제목", pinned: false, publishedAt: "2026-12-10T00:00:00+00:00", body: { type: "doc", content: [line] } };
    let category = "news";
    state.rpc.mockImplementation(async (name: string) => name === "read_public_home_notice" ? { data: { ...notice, category }, error: null }
      : name === "read_public_home_notices" ? { data: { items: [], hasMore: false }, error: null } : { data: {}, error: null });
    expect(findNotice(await open("news-article", "ko")).body.content).toEqual([{ ...line, attrs: { linkCard: { href: article, title: "기사 제목", siteName: "한국경제 · 원문", image: picture } } }]);
    category = "event";
    expect(findNotice(await open("news-article", "ko")).body.content).toEqual([line]);
    expect(state.rpc.mock.calls.map(call => call[0]).every(name => String(name).startsWith("read_"))).toBe(true);
  });
  it("reads every other notice as before", async () => {
    state.rpc.mockResolvedValue({ data: null, error: null });
    await expect(open("service-guide", "ko")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(state.redirect).not.toHaveBeenCalled();
    expect(state.rpc).toHaveBeenCalledWith("read_public_home_notice", { p_locale: "ko", p_slug: "service-guide" });
  });
});
