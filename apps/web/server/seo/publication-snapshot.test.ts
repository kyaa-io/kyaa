import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { from, rpc, imageReads, notices } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), imageReads: vi.fn().mockResolvedValue({}), notices: { items: [] as unknown[] } }));
// The unlisted-creator read is covered in sitemap-content.test.ts; here it answers "none" so rpc stays the raffle read.
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from, rpc: (name: string, ...args: unknown[]) => name === "list_unlisted_creator_slugs" ? Promise.resolve({ data: [], error: null }) : name === "read_public_home_notices" ? Promise.resolve({ data: { items: notices.items, hasMore: false }, error: null }) : rpc(name, ...args) }) }));
vi.mock("../media/public-image-reader", () => ({ createPublicImageRoleReader: () => ({ readCelebrityPhotoSetsBySlug: imageReads, readLivePhotoSetsBySlug: imageReads }) }));
import { loadSearchPublicationSnapshot } from "./publication-snapshot";
import { loadSitemapContent, loadPublicationContent } from "./sitemap-content";
import { buildSitemap } from "@/seo/sitemap";

let body = "Public delivery instructions";
let removed = false;
let failed = false;
let hiddenCreator = false;
let draftCampaign = false;
let draftBenefit = false;
let liveRows: Record<string, unknown>[] = [];
const id = "11111111-1111-4111-8111-111111111111";
const queries: { relation: string; columns: string; filters: Record<string, unknown>; start?: number }[] = [];
afterEach(() => vi.unstubAllEnvs());
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only");
  body = "Public delivery instructions"; removed = false; failed = false; hiddenCreator = false; draftCampaign = false; draftBenefit = false; liveRows = []; queries.length = 0; notices.items = [];
  rpc.mockImplementation(async () => ({ data: { raffles: [{ id: "22222222-2222-4222-8222-222222222222", benefitId: id, title: "Gift", summary: "Gift summary", imageUrl: null, winnerQuantity: 1, status: "preparing", entryOpensAt: "2026-10-01T00:00:00Z", entryClosesAt: "2099-01-01T00:00:00Z", fulfillmentMethod: "digital", perFanTicketLimit: null }] }, error: null }));
  from.mockImplementation((relation: string) => {
    const read = { relation, columns: "", filters: {} as Record<string, unknown>, start: 0 };
    queries.push(read);
    const query = {
      select(columns: string) { read.columns = columns; return query; },
      eq(key: string, value: unknown) { read.filters[key] = value; return query; },
      is(key: string, value: unknown) { read.filters[key] = value; return query; },
      order() { return query; },
      async range(start: number) {
        read.start = start;
        if (failed && relation === "benefits") return { data: null, error: { message: "offline" } };
        if (start > 0) return { data: [], error: null };
        const locale = read.filters.locale;
        const data: Record<string, unknown[]> = {
          celebrities: hiddenCreator ? [] : [{ id: "creator", slug: "artist" }],
          published_celebrities: [{ slug: "artist", locale, name: "Artist", summary: "Public creator", image_url: "image.jpg" }],
          live_events: liveRows,
          benefits: removed || draftBenefit || draftCampaign || read.filters["benefit_localizations.locale"] === "en" ? [] : [{ id, slug: "gift", celebrity_id: "creator", publication_status: "published", benefit_localizations: [{ locale: "ko", title: "Gift", summary: "Gift summary", delivery_label: body }] }],
          benefit_draw_publications: [], live_status_overrides: [], live_event_previews: [], raffle_fulfillment_policies: [],
        };
        return { data: data[relation] ?? [], count: (data[relation] ?? []).length, error: null };
      },
    }; return query;
  });
});

it("shares the complete sitemap URL set and requires a localized public benefit for details", async () => {
  const content = await loadSitemapContent();
  expect(content).toContainEqual({ path: "/c/artist/raffles", locale: "en" });
  expect(content).toContainEqual({ path: `/c/artist/raffles/${id}`, locale: "ko" });
  expect(content).not.toContainEqual({ path: `/c/artist/raffles/${id}`, locale: "en" });
  const snapshot = await loadSearchPublicationSnapshot();
  expect(Object.keys(snapshot).sort()).toEqual(buildSitemap(content, "/celebrities").map(page => page.url).sort());
  expect(Object.values(snapshot).every(value => /^[a-f0-9]{64}$/.test(value))).toBe(true);
});

it("tracks public body edits and removals, excluding time and private state", async () => {
  const before = await loadSearchPublicationSnapshot();
  body = "Updated public instructions";
  const after = await loadSearchPublicationSnapshot();
  const url = `https://kyaa.io/c/artist/raffles/${id}?locale=ko`;
  expect(after[url]).not.toBe(before[url]);
  expect(await loadSearchPublicationSnapshot()).toEqual(after);
  removed = true;
  expect((await loadSearchPublicationSnapshot())[url]).toBeUndefined();
  expect(queries.every(read => !/\*|fan_count|recipient|app_user|secret|delivery_value/.test(read.columns))).toBe(true);
});

it("rejects the whole snapshot on a failed later query", async () => {
  failed = true;
  await expect(loadSearchPublicationSnapshot()).rejects.toThrow();
});

it("omits archived/hidden creators even when an old discovery view row remains", async () => {
  hiddenCreator = true;
  const snapshot = await loadSearchPublicationSnapshot();
  expect(Object.keys(snapshot).some(url => /artist/.test(url))).toBe(false);
});

it.each(["campaign", "benefit"])("keeps a teaser catalog but excludes draft %s detail", async (kind) => {
  draftCampaign = kind === "campaign";
  draftBenefit = kind === "benefit";
  const snapshot = await loadSearchPublicationSnapshot();
  expect(snapshot["https://kyaa.io/c/artist/raffles?locale=ko"]).toBeDefined();
  expect(snapshot[`https://kyaa.io/c/artist/raffles/${id}?locale=ko`]).toBeUndefined();
});

it("preserves the RPC's slug fallback in a translated catalog without inventing a detail translation", async () => {
  rpc.mockImplementation(async (_name: string, args: { p_locale: string }) => ({ data: { raffles: [{ id: "22222222-2222-4222-8222-222222222222", benefitId: id, title: args.p_locale === "en" ? "gift-slug" : "선물", summary: "Public summary", imageUrl: null, winnerQuantity: 1, status: "preparing", entryOpensAt: null, entryClosesAt: null, fulfillmentMethod: "digital", perFanTicketLimit: null }] }, error: null }));
  const pages = await loadPublicationContent();
  expect(pages.find(page => page.path === "/c/artist/raffles" && page.locale === "en")?.content).toMatchObject({ raffles: [{ title: "gift-slug" }] });
  expect(pages.some(page => page.path.endsWith(id) && page.locale === "en")).toBe(false);
});

it("excludes rehearsal and missing public brand parents while retaining a brandless recurring LIVE with a replay", async () => {
  const celebrity = { slug: "artist", status: "published", archived_at: null };
  liveRows = [
    { id: "rehearsal", slug: "artist-rehearsal", live_type: "recurring", brand_id: null, brands: null, celebrities: celebrity },
    { id: "hidden", slug: "hidden-brand-event", live_type: "general", brand_id: "brand", brands: null, celebrities: celebrity },
    { id: "recurring", slug: "recurring-event", live_type: "recurring", brand_id: null, brands: null, celebrities: celebrity, replay_published: true, replay_url: "https://youtu.be/x" },
  ];
  const snapshot = await loadSearchPublicationSnapshot();
  expect(Object.keys(snapshot).some(url => /rehearsal|hidden-brand-event/.test(url))).toBe(false);
  expect(snapshot["https://kyaa.io/live/recurring-event?locale=ko"]).toBeDefined();
});

it("tracks static copy by deployment version and stable public directory changes", async () => {
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "first-deployment");
  const before = await loadSearchPublicationSnapshot();
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "second-deployment");
  const after = await loadSearchPublicationSnapshot();
  expect(after["https://kyaa.io/guide?locale=ko"]).not.toBe(before["https://kyaa.io/guide?locale=ko"]);
  expect(after["https://kyaa.io/artist?locale=ko"]).toBe(before["https://kyaa.io/artist?locale=ko"]);
  body = "Changed delivery instructions";
  expect((await loadSearchPublicationSnapshot())["https://kyaa.io/?locale=ko"]).not.toBe(after["https://kyaa.io/?locale=ko"]);
});

it("rejects public RPC failure and invalid public payloads", async () => {
  rpc.mockResolvedValue({ data: null, error: { message: "offline" } });
  await expect(loadSearchPublicationSnapshot()).rejects.toThrow("Sitemap raffle query failed");
  rpc.mockResolvedValue({ data: { raffles: [{ private: "invalid" }] }, error: null });
  await expect(loadSearchPublicationSnapshot()).rejects.toThrow();
});

it("does not change hashes when only RPC clock-derived status changes", async () => {
  const before = await loadSearchPublicationSnapshot();
  const implementation = rpc.getMockImplementation()!;
  rpc.mockImplementation(async (...args: unknown[]) => {
    const result = await implementation(...args);
    result.data.raffles[0].status = "open";
    return result;
  });
  expect(await loadSearchPublicationSnapshot()).toEqual(before);
});

it("drops the gift list and gift page once the gift is closed, keeping the creator page's hash", async () => {
  const before = await loadSearchPublicationSnapshot();
  expect(Object.keys(before).some(url => url.includes("/raffles"))).toBe(true);
  const implementation = rpc.getMockImplementation()!;
  rpc.mockImplementation(async (...args: unknown[]) => {
    const result = await implementation(...args);
    result.data.raffles[0].status = "closed";
    return result;
  });
  const after = await loadSearchPublicationSnapshot();
  expect(Object.keys(after).some(url => url.includes("/raffles"))).toBe(false);
  const creatorPage = "https://kyaa.io/artist?locale=ko";
  expect(after[creatorPage]).toBe(before[creatorPage]);
});

it("tracks LIVE schedule and parent text changes in the event and creator projection", async () => {
  const celebrity = { slug: "artist", status: "published", archived_at: null, celebrity_localizations: [{ locale: "ko", name: "Artist" }] };
  liveRows = [{ id: "recurring", slug: "recurring-event", live_type: "recurring", brand_id: null, brands: null, celebrities: celebrity, starts_at: "2099-10-01T00:00:00Z", replay_published: true, replay_url: "https://youtu.be/x" }];
  const before = await loadSearchPublicationSnapshot();
  liveRows[0].starts_at = "2099-10-02T00:00:00Z";
  const schedule = await loadSearchPublicationSnapshot();
  expect(schedule["https://kyaa.io/live/recurring-event?locale=ko"]).not.toBe(before["https://kyaa.io/live/recurring-event?locale=ko"]);
  expect(schedule["https://kyaa.io/artist?locale=ko"]).not.toBe(before["https://kyaa.io/artist?locale=ko"]);
  celebrity.celebrity_localizations[0].name = "Updated artist";
  expect((await loadSearchPublicationSnapshot())["https://kyaa.io/live/recurring-event?locale=ko"]).not.toBe(schedule["https://kyaa.io/live/recurring-event?locale=ko"]);
});

it("leaves out screens with no content of their own: regular LIVE without a replay, empty gift lists and the check-in-only event page", async () => {
  const celebrity = { slug: "artist", status: "published", archived_at: null };
  liveRows = [
    { id: "past", slug: "regular-past", live_type: "recurring", brand_id: null, brands: null, celebrities: celebrity, starts_at: "2026-10-01T00:00:00Z", ends_at: null, replay_published: false, replay_url: null },
    { id: "replay", slug: "regular-replay", live_type: "recurring", brand_id: null, brands: null, celebrities: celebrity, starts_at: "2026-10-01T00:00:00Z", ends_at: null, replay_published: true, replay_url: "https://youtu.be/x" },
    { id: "next", slug: "regular-next", live_type: "recurring", brand_id: null, brands: null, celebrities: celebrity, starts_at: "2099-10-01T00:00:00Z", ends_at: null, replay_published: false, replay_url: null },
    { id: "wave", slug: "wave-live", live_type: "recurring", brand_id: null, brands: null, celebrities: { ...celebrity, slug: "kyaa-wave-fanpage" }, starts_at: "2099-10-01T00:00:00Z", ends_at: null, replay_published: false, replay_url: null },
  ];
  rpc.mockImplementation(async () => ({ data: { raffles: [] }, error: null }));
  const paths = (await loadSitemapContent()).filter(page => page.locale === "ko").map(page => page.path);
  expect(paths).toEqual(["/artist", "/live/regular-replay"]);
});

it("lists published site notices, except the one that opens the X event page", async () => {
  const notice = { id: "33333333-3333-4333-8333-333333333333", category: "guide", pinned: false, publishedAt: "2026-11-11T00:00:00Z" };
  notices.items = [{ ...notice, slug: "guide-start-kyaa", title: "kyaa 이용 가이드" }, { ...notice, id: "44444444-4444-4444-8444-444444444444", slug: "dukjil-missionbook", title: "덕질미션북" }];
  const content = await loadSitemapContent();
  expect(content).toContainEqual({ path: "/notices/guide-start-kyaa", locale: "ko" });
  expect(content.some(page => page.path.includes("dukjil-missionbook"))).toBe(false);
  expect(Object.keys(await loadSearchPublicationSnapshot())).toContain("https://kyaa.io/notices/guide-start-kyaa?locale=en");
});

it("dates gift, LIVE and notice pages by their own change time, and a change time alone never changes a page's fingerprint", async () => {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-11-22T00:00:00+09:00"));
  const noticeId = "44444444-4444-4444-8444-444444444444";
  notices.items = [{ id: noticeId, slug: "guide-start-kyaa", category: "guide", pinned: false, publishedAt: "2026-11-11T00:00:00Z", title: "t" }];
  let benefitModified = "2026-12-02T03:04:05+00:00";
  const baseRpc = rpc.getMockImplementation()!;
  const fromBase = from.getMockImplementation()!;
  from.mockImplementation((relation: string) => {
    const query = fromBase(relation);
    const range = query.range;
    query.range = async (start: number) => {
      const result = await range(start);
      const rows = result.data as Record<string, unknown>[] | null;
      if (relation === "benefits") rows?.forEach(row => { row.updated_at = benefitModified; });
      if (relation === "celebrities") rows?.forEach(row => { row.updated_at = "2026-12-05T00:00:00+00:00"; });
      return result;
    };
    return query;
  });
  liveRows = [{ id: "live-1", slug: "launch-party", live_type: "general", brand_id: "b1", brands: { slug: "brand", status: "published", archived_at: null }, celebrities: { slug: "artist", status: "published", archived_at: null }, starts_at: "2026-11-25T22:00:00+00:00", ends_at: null, replay_published: false, replay_url: null, updated_at: "2026-12-03T00:00:00+00:00" }];
  rpc.mockImplementation(async (name: string, ...args: unknown[]) => name === "read_public_home_notice_modified" ? { data: [{ slug: "guide-start-kyaa", updatedAt: "2026-12-04T00:00:00+00:00" }], error: null } : baseRpc(name, ...args));
  try {
    const modified = Object.fromEntries((await loadSitemapContent()).filter(page => page.locale === "ko").map(page => [page.path, page.lastModified]));
    expect(modified).toMatchObject({
      "/artist": "2026-12-05T00:00:00.000Z",
      [`/c/artist/raffles/${id}`]: "2026-12-02T03:04:05.000Z",
      "/c/artist/raffles": "2026-12-02T03:04:05.000Z",
      "/live/launch-party": "2026-12-03T00:00:00.000Z",
      "/notices/guide-start-kyaa": "2026-12-04T00:00:00.000Z",
    });
    expect(JSON.stringify((await loadPublicationContent()).map(page => page.content))).not.toContain("updated_at");
    const before = await loadSearchPublicationSnapshot();
    benefitModified = "2026-12-09T00:00:00+00:00";
    expect(await loadSearchPublicationSnapshot()).toEqual(before);
  } finally { vi.restoreAllMocks(); }
});
