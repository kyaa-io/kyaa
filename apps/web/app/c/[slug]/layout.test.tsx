import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ path: "/c/elina", locale: "ko", creators: new Set<string>(), raffles: [] as string[], brands: [] as string[] | null, channel: true, failCreator: false, failRaffles: false, creatorCalls: 0, posts: new Set<string>(), failPost: false, slowPost: false, postCalls: [] as string[] }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-byus-pathname": state.path, "x-byus-locale": state.locale }) }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  unstable_rethrow: (error: unknown) => { if (error instanceof Error && error.message === "NEXT_NOT_FOUND") throw error; },
}));
vi.mock("@/features/fanpage/ui/wave-access-boundary", () => ({ WaveRouteBoundary: ({ children }: { children: unknown }) => children }));
vi.mock("@/server/seo/public-content", () => ({
  loadSeoCreator: async (slug: string) => {
    state.creatorCalls += 1;
    if (state.failCreator) throw new Error("connection terminated");
    return state.creators.has(slug) ? { slug, socialLinks: state.channel ? [{ platform: "chzzk", url: "https://chzzk.naver.com/0123456789abcdef0123456789abcdef" }] : [] } : null;
  },
  loadSeoRaffles: async () => {
    if (state.failRaffles) throw new Error("connection terminated");
    return { raffles: state.raffles.map((benefitId) => ({ benefitId })) };
  },
}));
vi.mock("@/server/chzzk/read-post-once", () => ({
  readChzzkPostOnce: async (id: string) => {
    state.postCalls.push(id);
    if (state.failPost) throw new Error("CHZZK unavailable");
    if (state.slowPost) return new Promise(() => {});
    return state.posts.has(id) ? { id } : null;
  },
}));
vi.mock("./brands/load-brand-page", () => ({
  // The real one ends in notFound() for a creator without brands and keeps the commerce read for the page.
  loadBrandPage: async () => {
    if (state.brands && state.brands.length === 0) throw new Error("NEXT_NOT_FOUND");
    if (state.failCreator) throw new Error("connection terminated");
    return { commerce: state.brands ? { brands: state.brands.map((slug) => ({ slug })) } : null };
  },
}));
import CreatorLayout from "./layout";

const UUID = "00000000-0000-4000-8000-000000000000";
/** What the layout hands on: the page, inside the access boundary. */
const open = async (slug: string, path: string) => {
  state.path = path;
  const element = await CreatorLayout({ params: Promise.resolve({ slug }), children: "page" });
  return (element as { props: { children: unknown } }).props.children;
};
beforeEach(() => { Object.assign(state, { locale: "ko", creators: new Set(["elina"]), raffles: ["raffle-1"], brands: ["shop-a"], channel: true, failCreator: false, failRaffles: false, creatorCalls: 0, posts: new Set(["123456"]), failPost: false, slowPost: false, postCalls: [] }); });

describe("/c/[slug] layout, above the loading boundary", () => {
  it.each(["/c/no-such-zz9", "/c/no-such-zz9/raffles", `/c/no-such-zz9/raffles/${UUID}`, `/c/no-such-zz9/community/${UUID}`, "/c/no-such-zz9/notices/a",
    "/c/no-such-zz9/brands/a", "/c/no-such-zz9/lounge", "/c/no-such-zz9/updates/chzzk/123", "/c/no-such-zz9/verify", "/c/no-such-zz9/verify/result"])("answers 404 for %s, a creator that does not exist", async (path) => {
    await expect(open("no-such-zz9", path)).rejects.toThrow("NEXT_NOT_FOUND");
  });
  it("answers 404 for a handle that cannot be a creator (reserved word, capital letters, punctuation)", async () => {
    for (const slug of ["login", "BAD", "a_b"]) await expect(open(slug, `/c/${slug}`)).rejects.toThrow("NEXT_NOT_FOUND");
  });
  it("lets an existing creator's pages through", async () => {
    for (const path of ["/c/elina", "/c/elina/raffles", "/c/elina/verify", "/c/elina/raffles/raffle-1", `/c/elina/community/${UUID}`, "/c/elina/updates/chzzk/123456"]) expect(await open("elina", path)).toBe("page");
  });
  it("answers 404 for a raffle the creator does not have, a post id that is not an id and an update id that is not a number", async () => {
    await expect(open("elina", "/c/elina/raffles/other")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("elina", "/c/elina/community/not-a-post")).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(open("elina", "/c/elina/updates/chzzk/abc")).rejects.toThrow("NEXT_NOT_FOUND");
  });
  it("answers 404 for an update address of a creator with no CHZZK channel", async () => {
    state.channel = false;
    await expect(open("elina", "/c/elina/updates/chzzk/123")).rejects.toThrow("NEXT_NOT_FOUND");
  });
  it("answers 404 for a CHZZK post the creator's channel does not have, and lets an existing post through", async () => {
    await expect(open("elina", "/c/elina/updates/chzzk/999999999")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await open("elina", "/c/elina/updates/chzzk/123456")).toBe("page");
    expect(state.postCalls).toEqual(["999999999", "123456"]);
  });
  it("leaves a CHZZK post to the page when CHZZK cannot be reached, so an outage is not a 404", async () => {
    state.failPost = true;
    expect(await open("elina", "/c/elina/updates/chzzk/999999999")).toBe("page");
  });
  it("stops waiting for a slow CHZZK after 1.5 seconds and leaves the answer to the page, so CHZZK's delay is not the first byte's", async () => {
    vi.useFakeTimers();
    try {
      state.slowPost = true;
      const opened = open("elina", "/c/elina/updates/chzzk/999999999");
      let settled = false;
      void opened.then(() => { settled = true; });
      await vi.advanceTimersByTimeAsync(1_499);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(2);
      expect(await opened).toBe("page");
    } finally { vi.useRealTimers(); }
  });
  it("does not read a CHZZK post for the pages that never look one up", async () => {
    expect(await open("elina", "/c/elina/updates/chzzk")).toBe("page");
    expect(await open("elina", "/c/elina/raffles/raffle-1")).toBe("page");
    state.creators.add("kyaa-wave-fanpage");
    expect(await open("kyaa-wave-fanpage", "/c/kyaa-wave-fanpage/updates/chzzk/999999999")).toBe("page");
    expect(state.postCalls).toEqual([]);
  });
  it("answers 404 for brand pages of a creator without brands and for a brand the creator does not have", async () => {
    expect(await open("elina", "/c/elina/brands")).toBe("page");
    expect(await open("elina", "/c/elina/brands/shop-a")).toBe("page");
    await expect(open("elina", "/c/elina/brands/other")).rejects.toThrow("NEXT_NOT_FOUND");
    state.brands = [];
    await expect(open("elina", "/c/elina/brands")).rejects.toThrow("NEXT_NOT_FOUND");
  });
  it("leaves the brand answer to the page when the commerce read gives nothing", async () => {
    state.brands = null;
    expect(await open("elina", "/c/elina/brands/other")).toBe("page");
  });
  it("leaves the answer to the page when a read fails, so an outage is not a 404", async () => {
    state.failCreator = true;
    expect(await open("elina", "/c/elina/raffles/raffle-1")).toBe("page");
    state.failCreator = false; state.failRaffles = true;
    expect(await open("elina", "/c/elina/raffles/raffle-1")).toBe("page");
  });
});
