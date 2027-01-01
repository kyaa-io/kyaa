import { afterEach, describe, expect, it, vi } from "vitest";
import { dailyTabEnabled } from "@/features/daily/domain/availability";
import emptyRows from "@/server/__fixtures__/daily-rows-empty.json";
import rows from "@/server/__fixtures__/daily-rows.json";

vi.mock("server-only", () => ({}));
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/server/fan-posts/dependencies", () => ({ createContentDependencies: () => ({ rpc, authenticate: async () => null }) }));
import { GET } from "./route";

const get = (query = "") => GET(new Request(`http://localhost/api/daily${query}`));
afterEach(() => { vi.unstubAllEnvs(); rpc.mockReset(); });

/** The answer of `list_daily_posts` without p_total. */
const { total: _total, ...uncountedRows } = rows;

describe("GET /api/daily", () => {
  it("answers 404 and reads nothing while the tab is off", async () => {
    vi.stubEnv("KYAA_DAILY_TAB", "false");
    expect((await get()).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("reads as an anonymous visitor and answers the page without a total, which the database is not asked to count", async () => {
    vi.stubEnv("KYAA_DAILY_TAB", "true");
    rpc.mockResolvedValue(uncountedRows);
    const response = await get("?category=place&locale=en&creator=yuna");
    const page = await response.json();
    expect(page).toMatchObject({ posts: uncountedRows.items.map(({ id }) => ({ id })) });
    expect(page).not.toHaveProperty("total");
    expect(rpc).toHaveBeenCalledWith("list_daily_posts", { p_app_user_id: null, p_category: "place", p_before: null, p_before_id: null, p_limit: 10, p_locale: "en", p_creator: "yuna", p_cards: true, p_total: false });
  });

  it("does not ask for a count with a cursor, as the next page sends it", async () => {
    vi.stubEnv("KYAA_DAILY_TAB", "true");
    rpc.mockResolvedValue(uncountedRows);
    const { nextCursor } = await (await get()).json();
    expect(await (await get(`?cursor=${nextCursor}`)).json()).not.toHaveProperty("total");
    expect(rpc).toHaveBeenLastCalledWith("list_daily_posts", expect.objectContaining({ p_before_id: rows.items.at(-1)!.id, p_total: false }));
  });

  it("asks the database for the total when the reader asks", async () => {
    vi.stubEnv("KYAA_DAILY_TAB", "true");
    rpc.mockResolvedValue(emptyRows);
    expect(await (await get("?category=food&total=1")).json()).toMatchObject({ posts: [], total: 0 });
    expect(rpc).toHaveBeenCalledWith("list_daily_posts", expect.objectContaining({ p_cards: true, p_total: true }));
  });

  it("reads the posts, their covers and the total in one call, so a failed read never answers a total without its cards", async () => {
    vi.stubEnv("KYAA_DAILY_TAB", "true");
    rpc.mockResolvedValue({ ...rows, hasMore: false, total: rows.items.length });
    const page = await (await get("?total=1")).json();
    expect(page.posts).toHaveLength(page.total);
    expect(rpc).toHaveBeenCalledTimes(1);
    rpc.mockRejectedValue(new Error("read failed"));
    const failed = await get("?total=1");
    expect(failed.ok).toBe(false);
    expect(await failed.json()).not.toHaveProperty("total");
  });

  it("refuses a category or a creator handle that is not one", async () => {
    vi.stubEnv("KYAA_DAILY_TAB", "true");
    expect((await get("?category=cars")).status).toBe(400);
    expect((await get("?creator=Not%20A%20Handle")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("KYAA_DAILY_TAB", () => {
  it("opens only when set to true, on DEV too", () => {
    vi.stubEnv("APP_ENV", "dev");
    vi.stubEnv("KYAA_DAILY_TAB", undefined);
    expect(dailyTabEnabled()).toBe(false);
    vi.stubEnv("KYAA_DAILY_TAB", "false");
    expect(dailyTabEnabled()).toBe(false);
    vi.stubEnv("KYAA_DAILY_TAB", "true");
    expect(dailyTabEnabled()).toBe(true);
  });
});
