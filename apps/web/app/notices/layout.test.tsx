import { readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ path: "/notices/x", locale: "ko", found: new Set<string>(), fail: false, asked: [] as string[] }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-byus-pathname": state.path, "x-byus-locale": state.locale }) }));
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
  permanentRedirect: (url: string) => { throw new Error(`NEXT_PERMANENT_REDIRECT ${url}`); },
}));
vi.mock("@/server/home-notice/public-notice-lookup", () => ({
  loadPublishedHomeNotice: async (slug: string) => {
    state.asked.push(slug);
    if (state.fail) throw new Error("connection terminated");
    return state.found.has(slug) ? { slug } : null;
  },
}));
import { MISSIONBOOK_NOTICE_SLUG } from "@/features/home/domain/missionbook-likes";
import { WAVE_VOLUNTEER_NOTICE_SLUG } from "@/features/wave-volunteer/domain";
import NoticesLayout from "./layout";

const open = (path: string) => { state.path = path; return NoticesLayout({ children: "page" }); };
beforeEach(() => { Object.assign(state, { path: "/notices", locale: "ko", found: new Set(["welcome"]), fail: false, asked: [] }); });

describe("/notices layout, above the loading boundary", () => {
  it("answers 404 for a notice address that names no published notice", async () => {
    await expect(open("/notices/no-such-zz9")).rejects.toThrow("NEXT_NOT_FOUND");
  });
  it("lets a published notice and the list through", async () => {
    expect(await open("/notices/welcome")).toBe("page");
    expect(await open("/notices")).toBe("page");
    expect(state.asked).toEqual(["welcome"]);
  });
  it("sends the old mission-book notice address to the guide before anything is sent, in the reader's language", async () => {
    await expect(open(`/notices/${MISSIONBOOK_NOTICE_SLUG}`)).rejects.toThrow("NEXT_PERMANENT_REDIRECT /guide/dukjil?locale=ko");
    state.locale = "en";
    await expect(open(`/notices/${MISSIONBOOK_NOTICE_SLUG}`)).rejects.toThrow("NEXT_PERMANENT_REDIRECT /guide/dukjil?locale=en");
    expect(state.asked).toEqual([]);
  });
  it("leaves the wave round-2 notice to the page, because its redirect depends on the view query the layout cannot see", async () => {
    expect(await open(`/notices/${WAVE_VOLUNTEER_NOTICE_SLUG}`)).toBe("page");
    expect(state.asked).toEqual([]);
  });
  it("leaves the answer to the page when the read fails, so an outage is not a 404", async () => {
    state.fail = true;
    expect(await open("/notices/welcome")).toBe("page");
  });
  it("never treats a fixed sub-page of /notices as a notice slug", async () => {
    const fixed = readdirSync(join(__dirname)).filter((name) => !name.startsWith("[") && !name.includes("."));
    expect(fixed).toEqual(["tier-guide"]);
    for (const name of fixed) expect(await open(`/notices/${name}`)).toBe("page");
    expect(state.asked).toEqual([]);
  });
});
