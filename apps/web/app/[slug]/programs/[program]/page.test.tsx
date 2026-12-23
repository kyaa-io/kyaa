import { beforeEach, describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ creator: { roles: ["brand"] } as { roles: string[] } | null, load: vi.fn() }));
vi.mock("@/server/seo/public-content", () => ({ loadSeoCreator: (...args: unknown[]) => { state.load(...args); return state.creator; } }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not-found"); } }));
vi.mock("@/features/fanpage/ui/wave-programs", () => ({ WaveProgramPage: () => null }));
const notices = vi.hoisted(() => ({ found: null as unknown, find: vi.fn() }));
vi.mock("@/server/home-notice/home-notice-dependencies", () => ({ createPublicHomeNoticeRepository: () => ({ findPublished: async (...args: unknown[]) => { notices.find(...args); return notices.found; } }) }));
import ProgramPage from "./page";
const page = (slug = "kyaa-wave-fanpage", program = "live-insight", locale = "ja") => ProgramPage({ params: Promise.resolve({ slug, program }), searchParams: Promise.resolve({ locale }) });
describe("Wave program routing", () => {
  beforeEach(() => { state.creator = { roles: ["brand"] }; state.load.mockClear(); notices.found = null; notices.find.mockClear(); });
  it.each([["other-brand", "live-insight"], ["kyaa-wave-fanpage", "unknown"]])("rejects unsupported route %s/%s", async (slug, program) => {
    await expect(page(slug, program)).rejects.toThrow("not-found"); expect(state.load).not.toHaveBeenCalled();
  });
  it("requires a published brand", async () => { state.creator = null; await expect(page()).rejects.toThrow("not-found"); state.creator = { roles: ["artist"] }; await expect(page()).rejects.toThrow("not-found"); });
  it("opens a round 1 program to its participants only, keeping program and locale", async () => {
    const result = await page(); expect(result.type.name).toBe("WaveAccessBoundary"); expect(result.props).toMatchObject({ locale: "ja", stay: true });
    expect(result.props.children.props).toEqual({ locale: "ja", program: "live-insight", notice: null });
  });
  it("stays out of search and link previews", async () => { const { metadata } = await import("./page"); expect(metadata.robots).toEqual({ index: false, follow: false }); });
  it("gives LIVE Insight the 나영석 PD video notice as its 안내 row, and other programs none", async () => {
    notices.found = { slug: "kyaa-wave-na-pd-video-1117", title: "나영석 PD님이 직접 전하는 팬덤과 콘텐츠의 비밀은? 👀", publishedAt: "2026-11-26T00:00:00+09:00", likeCount: 14, commentCount: 22, body: { type: "doc", content: [] } };
    const result = await page("kyaa-wave-fanpage", "live-insight", "ko");
    expect(notices.find).toHaveBeenCalledWith("ko", "kyaa-wave-na-pd-video-1117");
    expect(result.props.children.props.notice).toEqual({ slug: "kyaa-wave-na-pd-video-1117", title: "나영석 PD님이 직접 전하는 팬덤과 콘텐츠의 비밀은? 👀", publishedAt: "2026-11-26T00:00:00+09:00", likeCount: 14, commentCount: 22, thumbnail: null });
    notices.find.mockClear();
    expect((await page("kyaa-wave-fanpage", "wave-quiz", "ko")).props.children.props.notice).toBeNull();
    expect(notices.find).not.toHaveBeenCalled();
  });
});
