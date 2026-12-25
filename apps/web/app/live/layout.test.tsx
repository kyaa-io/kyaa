import { readdirSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ path: "/live/x", locale: "ko", found: new Set<string>(), fail: false, asked: [] as string[] }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-byus-pathname": state.path, "x-byus-locale": state.locale }) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));
vi.mock("@/server/seo/public-content", () => ({
  loadSeoLive: async (slug: string) => {
    state.asked.push(slug);
    if (state.fail) throw new Error("Public LIVE is not configured");
    return state.found.has(slug) ? { live: { slug } } : null;
  },
}));
import LiveLayout from "./layout";

const open = (path: string) => { state.path = path; return LiveLayout({ children: "page" }); };
beforeEach(() => { Object.assign(state, { path: "/live", locale: "ko", found: new Set(["elina-byus-live"]), fail: false, asked: [] }); });

describe("/live layout, above the loading boundary", () => {
  it.each(["/live/no-such-zz9", "/live/no-such-zz9/suggestions", "/live/no-such-zz9/missions", "/live/no-such-zz9/survey"])("answers 404 for %s, a LIVE that does not exist", async (path) => {
    await expect(open(path)).rejects.toThrow("NEXT_NOT_FOUND");
  });
  it.each(["/live/elina-byus-live", "/live/elina-byus-live/suggestions", "/live/elina-byus-live/survey"])("lets %s, a published LIVE, through", async (path) => {
    expect(await open(path)).toBe("page");
  });
  it("lets the list through without a read", async () => {
    expect(await open("/live")).toBe("page");
    expect(state.asked).toEqual([]);
  });
  it("answers 404 for a schedule id that is not an id, and lets a real-looking id through to the page", async () => {
    await expect(open("/live/calendar/schedules/no-such-zz9")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(await open("/live/calendar/schedules/00000000-0000-4000-8000-000000000000")).toBe("page");
    expect(await open("/live/calendar")).toBe("page");
    expect(state.asked).toEqual([]);
  });
  it("leaves the answer to the page when the read fails, so an outage is not a 404", async () => {
    state.fail = true;
    expect(await open("/live/elina-byus-live")).toBe("page");
  });
  it("never treats a fixed sub-page of /live as a LIVE slug", () => {
    const fixed = readdirSync(__dirname, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith("[")).map((entry) => entry.name);
    expect(fixed).toEqual(["calendar"]);
  });
});
