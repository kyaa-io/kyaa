// Load contract of the home (INCIDENT-HOME-OUTAGE-1202): on 12/02 06:10~06:28 a steady 2 home requests a second each read every
// public home list from the database and held production at 99% CPU. However many requests arrive, the database reads stay bounded.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../server/signup-event/entrant-count", () => ({ readEntrantCount: async () => 1520 }));

const db = vi.hoisted(() => ({ down: false, slowMs: 0, calls: { banners: 0, slots: 0, notices: 0, gallery: 0, shorts: 0 } }));
const read = <T,>(name: keyof typeof db.calls, value: T) => async () => {
  db.calls[name] += 1;
  if (db.slowMs) await new Promise(resolve => setTimeout(resolve, db.slowMs));
  if (db.down) throw new Error("canceling statement due to statement timeout");
  return value;
};
vi.mock("../server/config/env", () => ({ loadServerEnv: () => ({ SUPABASE_URL: "https://db.test", SUPABASE_SERVICE_ROLE_KEY: "secret" }) }));
vi.mock("../server/content/home-banner-repository", () => ({ createHomeBannerRepository: () => ({ list: read("banners", [{ id: "b1" }]), listSlots: read("slots", {}) }) }));
vi.mock("../server/home-notice/home-notice-repository", () => ({ createHomeNoticeRepository: () => ({ listPublished: read("notices", { items: [], nextCursor: null }), withThumbnails: async (_locale: string, items: unknown[]) => items }) }));
vi.mock("../server/home-gallery/home-gallery-repository", () => ({ createHomeGalleryRepository: () => ({ listPublishedPool: read("gallery", { items: [{ id: "p1" }], nextCursor: null }), listShorts: read("shorts", []) }) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => ({ get: () => null }) }));
vi.mock("../server/rankings/home-fan-seed", () => ({ hasSignInCookie: () => false, loadHomeFanSeed: async () => null }));

import HomePage from "./page";
import { clearHomePublicReads, HOME_PUBLIC_TTL_MS, HOME_PUBLIC_FAILURE_COOLDOWN_MS } from "../server/home/home-public-reads";

type Settled = { status: "fulfilled" | "rejected" };
async function renderHome(locale = "ko") {
  const page = await HomePage({ searchParams: Promise.resolve({ locale }) });
  const home = (page.props.children as { props: { queries?: Record<string, Promise<Settled>> } }[]).find(child => child.props.queries)!;
  return home.props.queries!;
}
// The gallery pool's own repository cache is covered by server/home-gallery/home-gallery-pool-cache.test.ts; here the repository is a stub.
const pageCached = ["banners", "slots", "notices", "shorts"] as const;
const totalCalls = () => pageCached.reduce((sum, name) => sum + db.calls[name], 0);

/** 5 home requests a second for 3 minutes, each waited for, the way the 12/02 crowd arrived. */
async function crowd(seconds = 180, perSecond = 5) {
  const answers: Record<string, Settled>[] = [];
  for (let i = 0; i < seconds * perSecond; i += 1) {
    const queries = await renderHome();
    await vi.advanceTimersByTimeAsync(1_000 / perSecond);
    answers.push(Object.fromEntries(await Promise.all(Object.entries(queries).map(async ([name, query]) => [name, await query] as const))));
  }
  return answers;
}

describe("home under a crowd (5 requests/s for 3 minutes)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 1, 21, 10));
    clearHomePublicReads();
    db.down = false; db.slowMs = 0;
    for (const key of Object.keys(db.calls) as (keyof typeof db.calls)[]) db.calls[key] = 0;
  });
  afterEach(() => { vi.useRealTimers(); });

  it("reads each public home list at most once per TTL, not once per request", async () => {
    const answers = await crowd();
    expect(answers).toHaveLength(900);
    const windows = Math.ceil(180_000 / HOME_PUBLIC_TTL_MS) + 1;
    for (const name of pageCached) expect(db.calls[name], name).toBeLessThanOrEqual(windows);
    // Before the fix: 900 requests x 4 lists = 3,600 database reads in these 3 minutes.
    expect(totalCalls()).toBeLessThanOrEqual(pageCached.length * windows);
    expect(answers.every(answer => Object.values(answer).every(result => result.status === "fulfilled"))).toBe(true);
  });

  it("keeps the last good lists on the page while the database fails, and asks it at most once per cooldown", async () => {
    await crowd(1);
    const before = totalCalls();
    db.down = true;
    vi.setSystemTime(Date.now() + HOME_PUBLIC_TTL_MS);
    const answers = await crowd(60);
    expect(answers.every(answer => Object.entries(answer).every(([name, result]) => name === "homeGallery" || result.status === "fulfilled"))).toBe(true);
    const perList = Math.ceil(60_000 / HOME_PUBLIC_FAILURE_COOLDOWN_MS) + 1;
    expect(totalCalls() - before).toBeLessThanOrEqual(pageCached.length * perList);
  });

  it("does not wait on a database that has slowed to 10 s when an older answer is there (answers with it within 5 s)", async () => {
    await crowd(1);
    db.slowMs = 10_000;
    vi.setSystemTime(Date.now() + HOME_PUBLIC_TTL_MS);
    const queries = await renderHome();
    let answered = false;
    void Promise.all(Object.entries(queries).filter(([name]) => name !== "homeGallery").map(([, query]) => query)).then(() => { answered = true; });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(answered).toBe(true);
  });
});

describe("home with a database that does not answer and nothing cached yet", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearHomePublicReads();
    db.down = false; db.slowMs = 60_000;
  });
  afterEach(() => { vi.useRealTimers(); db.slowMs = 0; });

  it("draws each section as failed after 5 s (the shared read timeout) instead of holding the page open", async () => {
    const queries = await renderHome("en");
    const results: Record<string, Settled> = {};
    // The gallery repository is a stub here; its own 5 s limit is covered by server/home-gallery/home-gallery-pool-cache.test.ts.
    for (const [name, query] of Object.entries(queries)) if (name !== "homeGallery") void query.then(result => { results[name] = result; });
    await vi.advanceTimersByTimeAsync(4_999);
    expect(Object.keys(results)).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(Object.values(results).map(result => result.status)).toEqual(["rejected", "rejected", "rejected", "rejected"]);
  });
});
