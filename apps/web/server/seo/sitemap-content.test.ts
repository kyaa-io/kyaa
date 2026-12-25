import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { from, rpc, notices } = vi.hoisted(() => ({ from: vi.fn(), rpc: vi.fn(), notices: { items: [] as unknown[] } }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ from, rpc: (name: string, ...args: unknown[]) => name === "read_public_home_notices" ? Promise.resolve({ data: { items: notices.items, hasMore: false }, error: null }) : rpc(name, ...args) }) }));
vi.mock("../media/public-image-reader", () => ({ createPublicImageRoleReader: () => ({ readCelebrityPhotoSetsBySlug: async () => ({}), readLivePhotoSetsBySlug: async () => ({}) }) }));
import { loadPublicationContent, loadSitemapContent } from "./sitemap-content";

afterEach(() => vi.unstubAllEnvs());
beforeEach(() => {
  vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "test-only");
  from.mockReset();
  rpc.mockReset().mockImplementation(async (fn: string) => fn === "list_unlisted_creator_slugs" ? { data: [], error: null } : { data: { raffles: [] }, error: null });
});

it("paginates even below the requested page size and filters archived parents and exact translations", async () => {
  const reads: { relation: string; columns: string; filters: Record<string, unknown>; ranges: number[][] }[] = [];
  from.mockImplementation((relation: string) => {
    const read = { relation, columns: "", filters: {} as Record<string, unknown>, ranges: [] as number[][] };
    reads.push(read);
    const query = {
      select(columns: string) { read.columns = columns; return query; },
      eq(key: string, value: unknown) { read.filters[key] = value; return query; },
      is(key: string, value: unknown) { read.filters[key] = value; return query; },
      order() { return query; },
      async range(start: number, end: number) {
        read.ranges.push([start, end]);
        return { data: relation === "published_celebrities" ? [{ slug: `inactive-${start}` }] : [], count: relation === "published_celebrities" ? 2 : 0, error: null };
      },
    }; return query;
  });
  expect(await loadSitemapContent()).toEqual([]);
  expect(reads.filter(read => read.relation === "published_celebrities").map(read => read.ranges[0][0])).toEqual([0, 0, 1, 1]);
  expect(reads.find(read => read.relation === "celebrities")?.filters).toMatchObject({ status: "published", archived_at: null });
  for (const read of reads.filter(read => read.relation === "live_events")) {
    expect(read.columns).not.toMatch(/viewer|reservation_id|recipient|fan_count/);
    expect(read.filters).toMatchObject({ publication_status: "published", archived_at: null, "celebrities.status": "published", "celebrities.archived_at": null, "brands.status": "published", "brands.archived_at": null });
    const locale = read.filters["live_event_localizations.locale"];
    expect(read.filters["celebrities.celebrity_localizations.locale"]).toBe(locale);
    expect(read.filters["brands.brand_localizations.locale"]).toBe(locale);
  }
  for (const read of reads.filter(read => read.relation === "benefits")) {
    expect(read.filters).toMatchObject({ publication_status: "published", archived_at: null, "celebrities.status": "published", "celebrities.archived_at": null });
    expect(["ko", "en"]).toContain(read.filters["benefit_localizations.locale"]);
  }
});

it("fails closed instead of returning partial content", async () => {
  const query = { select: () => query, eq: () => query, is: () => query, order: () => query, range: async () => ({ data: null, error: { message: "unavailable" } }) };
  from.mockReturnValue(query);
  await expect(loadSitemapContent()).rejects.toThrow("Sitemap creator query failed");
});

it("rejects a truncated read rather than interpreting it as removals", async () => {
  const query = { select: () => query, eq: () => query, is: () => query, order: () => query, range: async () => ({ data: [], count: 1, error: null }) };
  from.mockReturnValue(query);
  await expect(loadSitemapContent()).rejects.toThrow("query incomplete");
});

it("leaves creators with an unlisted fan page out of discovery and fails closed when that read fails", async () => {
  const rows: Record<string, unknown[]> = { celebrities: [{ slug: "kara" }, { slug: "testpage" }], published_celebrities: [] };
  from.mockImplementation((relation: string) => {
    let locale = "ko";
    const query = {
      select() { return query; }, is() { return query; }, order() { return query; },
      eq(key: string, value: string) { if (key === "locale") locale = value; return query; },
      async range() {
        const data = relation === "published_celebrities" ? ["kara", "testpage"].map(slug => ({ slug, locale })) : rows[relation] ?? [];
        return { data, count: data.length, error: null };
      },
    }; return query;
  });
  rpc.mockImplementation(async (fn: string) => fn === "list_unlisted_creator_slugs" ? { data: ["testpage"], error: null } : { data: { raffles: [] }, error: null });
  const paths = (await loadSitemapContent()).map(page => page.path);
  expect(paths.some(path => path.includes("kara"))).toBe(true);
  expect(paths.some(path => path.includes("testpage"))).toBe(false);
  rpc.mockImplementation(async () => ({ data: null, error: { message: "denied" } }));
  await expect(loadSitemapContent()).rejects.toThrow("Unlisted creator query failed");
});

it("offers only LIVE pages with an event or a replay, and no release notes or the check-in creator", async () => {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-11-22T00:00:00+09:00"));
  const recurring = { live_type: "recurring", brand_id: null, celebrities: { slug: "ifew" }, ends_at: null, replay_published: false, replay_url: null };
  const branded = { live_type: "general", brand_id: "b1", brands: { slug: "brand", status: "published", archived_at: null }, celebrities: { slug: "ifew" }, ends_at: null, replay_published: false, replay_url: null };
  const rows: Record<string, unknown[]> = {
    celebrities: [{ slug: "kyaa-wave-fanpage" }],
    published_celebrities: [{ slug: "kyaa-wave-fanpage" }],
    live_events: [
      { ...recurring, slug: "regular-live-ended", starts_at: "2026-11-18T22:00:00+00:00" },
      { ...recurring, slug: "regular-live-upcoming", starts_at: "2026-11-22T22:00:00+00:00" },
      { ...recurring, slug: "regular-live-replay", starts_at: "2026-11-18T22:00:00+00:00", replay_published: true, replay_url: "https://youtu.be/x" },
      { ...branded, slug: "brand-live-ended", starts_at: "2026-11-18T22:00:00+00:00" },
      { ...branded, slug: "brand-live-upcoming", starts_at: "2026-11-25T22:00:00+00:00" },
    ],
  };
  from.mockImplementation((relation: string) => {
    const data = rows[relation] ?? [];
    const query = { select: () => query, eq: () => query, is: () => query, order: () => query, range: async () => ({ data, count: data.length, error: null }) };
    return query;
  });
  const notice = { id: "11111111-1111-4111-8111-111111111111", pinned: false, publishedAt: "2026-11-11T00:00:00Z", title: "t" };
  notices.items = [
    { ...notice, slug: "guide-start-kyaa", category: "guide" },
    { ...notice, id: "22222222-2222-4222-8222-222222222222", slug: "update-board-video-limit", category: "update" },
  ];
  try {
    const paths = new Set((await loadSitemapContent()).map(page => page.path));
    expect([...paths].sort()).toEqual(["/live/brand-live-upcoming", "/live/regular-live-replay", "/notices/guide-start-kyaa"]);
  } finally {
    notices.items = [];
    vi.restoreAllMocks();
  }
});

it("reads each fan page's own change time as the later of the creator and its language text", async () => {
  const celebrity = { slug: "kara", updated_at: "2026-12-10T00:00:00+00:00", celebrity_localizations: [{ locale: "ko", updated_at: "2026-12-12T00:00:00+00:00" }, { locale: "en", updated_at: "2026-12-01T00:00:00+00:00" }] };
  const rows: Record<string, unknown[]> = { celebrities: [celebrity], published_celebrities: [{ slug: "kara", name: "Kara" }] };
  from.mockImplementation((relation: string) => {
    let locale = "ko";
    const query = {
      select: () => query, is: () => query, order: () => query,
      eq(key: string, value: string) { if (key === "locale") locale = value; return query; },
      async range() {
        const data = relation === "published_celebrities" ? [{ slug: "kara", locale }] : rows[relation] ?? [];
        return { data, count: data.length, error: null };
      },
    }; return query;
  });
  const pages = await loadSitemapContent();
  expect(pages.filter(page => page.path === "/kara").map(page => [page.locale, page.lastModified]).sort()).toEqual([["en", "2026-12-10T00:00:00.000Z"], ["ko", "2026-12-12T00:00:00.000Z"]]);
});

it("offers a gift list and a gift page only while a gift is still open for entry", async () => {
  vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-24T00:00:00+09:00"));
  const gift = (n: number, status: string, closes: string) => ({
    id: `00000000-0000-4000-8000-00000000000${n}`, benefitId: `10000000-0000-4000-8000-00000000000${n}`, title: `g${n}`, summary: `g${n}`,
    imageUrl: null, winnerQuantity: 1, status, entryOpensAt: "2026-09-01T00:00:00Z", entryClosesAt: closes,
    fulfillmentMethod: "digital", perFanTicketLimit: null,
  });
  const gifts: Record<string, unknown[]> = {
    ended: [gift(1, "closed", "2026-10-07T09:00:00Z"), gift(2, "open", "2026-11-01T00:00:00Z")],
    mixed: [gift(3, "closed", "2026-10-07T09:00:00Z"), gift(4, "open", "2027-01-31T00:00:00Z")],
  };
  const rows: Record<string, unknown[]> = {
    celebrities: [{ slug: "ended" }, { slug: "mixed" }],
    published_celebrities: [{ slug: "ended" }, { slug: "mixed" }],
    benefits: [1, 2, 3, 4].map(n => ({ id: `10000000-0000-4000-8000-00000000000${n}`, benefit_localizations: [] })),
  };
  from.mockImplementation((relation: string) => {
    let locale = "ko";
    const query = {
      select: () => query, is: () => query, order: () => query,
      eq(key: string, value: string) { if (key === "locale") locale = value; return query; },
      async range() {
        const data = (relation === "published_celebrities" ? rows[relation]!.map(row => ({ ...row as object, locale })) : rows[relation] ?? []);
        return { data, count: data.length, error: null };
      },
    }; return query;
  });
  rpc.mockImplementation(async (fn: string, args: { p_celebrity_slug?: string }) =>
    fn === "list_unlisted_creator_slugs" ? { data: [], error: null } : { data: { raffles: gifts[args.p_celebrity_slug!] ?? [] }, error: null });
  try {
    const pages = await loadSitemapContent();
    const paths = pages.filter(page => page.locale === "ko").map(page => page.path).sort();
    expect(paths).toEqual([
      "/c/mixed/raffles", "/c/mixed/raffles/10000000-0000-4000-8000-000000000004", "/ended", "/mixed",
    ]);
  } finally {
    vi.restoreAllMocks();
  }
});
