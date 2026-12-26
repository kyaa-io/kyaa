import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ path: "/events", found: new Set<string>(), fail: false, asked: [] as string[] }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-byus-pathname": state.path }) }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));
vi.mock("@/server/popup-stamp/public-tour", () => ({
  readPopupStampTour: async (slug: string) => {
    state.asked.push(slug);
    if (state.fail) throw new Error("connection terminated");
    return state.found.has(slug) ? { slug } : null;
  },
}));
import EventsLayout from "./layout";

const open = (path: string) => { state.path = path; return EventsLayout({ children: "page" }); };
beforeEach(() => { Object.assign(state, { path: "/events", found: new Set(["seongsu-popup"]), fail: false, asked: [] }); });

describe("/events layout, above the loading boundary", () => {
  it("answers 404 for a pop-up stamp tour that does not exist", async () => {
    await expect(open("/events/popup/no-such-zz9")).rejects.toThrow("NEXT_NOT_FOUND");
  });
  it("lets a real tour, the event list and the other fixed pages through without reading a tour", async () => {
    expect(await open("/events/popup/seongsu-popup")).toBe("page");
    expect(await open("/events")).toBe("page");
    expect(state.asked).toEqual(["seongsu-popup"]);
  });
  it("answers 404 for the donation vote while it is switched off, as its page does", async () => {
    vi.stubEnv("DONATION_VOTE_ENABLED", "false");
    await expect(open("/events/donation-vote")).rejects.toThrow("NEXT_NOT_FOUND");
    vi.stubEnv("DONATION_VOTE_ENABLED", "true");
    expect(await open("/events/donation-vote")).toBe("page");
    vi.unstubAllEnvs();
  });
  it("leaves the answer to the page when the read fails, so an outage is not a 404", async () => {
    state.fail = true;
    expect(await open("/events/popup/seongsu-popup")).toBe("page");
  });
});
