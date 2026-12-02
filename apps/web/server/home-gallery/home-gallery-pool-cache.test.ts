import { beforeEach, describe, expect, it, vi } from "vitest";
import { createShortSharedCache } from "@/server/cache/short-shared-cache";
import { HomeGalleryRepository } from "./home-gallery-repository";

vi.mock("server-only", () => ({}));

const photo = (id: string) => ({ id, source: "cms_upload", image: { url: "https://cdn.kyaa.io/a.jpg", width: 400, height: 500 }, alt: "사진", creator: { slug: "elina", name: "엘리나" } });
let delay = 0;
const rpc = vi.fn(async (name: string, args: { p_offset: number; p_locale: string; p_include_groups: boolean }): Promise<{ data: unknown; error: { message: string } | null }> => {
  if (delay) await new Promise(resolve => setTimeout(resolve, delay));
  if (name !== "read_home_gallery_mix") throw new Error(`unexpected ${name}`);
  const id = `${args.p_locale}-${args.p_offset}`;
  return { data: { items: [photo(id)], hasMore: args.p_offset < 48, last: { rank: 1, at: "2026-12-01T00:00:00Z", id } }, error: null };
});
const cached = () => new HomeGalleryRepository({ rpc } as never, undefined, async () => new Set(), createShortSharedCache({ ttlMs: 45_000 }));

beforeEach(() => { rpc.mockClear(); delay = 0; });

describe("home gallery pool cache", () => {
  it("answers a crowd of simultaneous home renders with the three reads of one render", async () => {
    delay = 20;
    const repository = cached();
    const pools = await Promise.all(Array.from({ length: 100 }, () => repository.listPublishedPool("ko", { pages: 3 })));
    expect(rpc).toHaveBeenCalledTimes(3);
    expect(pools.every(pool => pool === pools[0])).toBe(true);
    expect(pools[0]!.items.map(item => item.id)).toEqual(["ko-0", "ko-24", "ko-48"]);
  });

  it("reads again after the freshness window, and per language", async () => {
    let time = 0;
    const repository = new HomeGalleryRepository({ rpc } as never, undefined, async () => new Set(), createShortSharedCache({ ttlMs: 45_000, now: () => time }));
    await repository.listPublishedPool("ko", { pages: 3 });
    await repository.listPublishedPool("ko", { pages: 3 });
    expect(rpc).toHaveBeenCalledTimes(3);
    await repository.listPublishedPool("en", { pages: 3 });
    expect(rpc).toHaveBeenCalledTimes(6);
    time = 45_000;
    await repository.listPublishedPool("ko", { pages: 3 });
    expect(rpc).toHaveBeenCalledTimes(9);
  });

  it("keeps the group-photos switch out of each other's answer", async () => {
    const repository = cached();
    await repository.listPublishedPool("ko", { pages: 1 });
    vi.stubEnv("KYAA_GROUPS_ENABLED", "true");
    await repository.listPublishedPool("ko", { pages: 1 });
    vi.unstubAllEnvs();
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc.mock.calls.map(call => call[1].p_include_groups)).toEqual([false, true]);
  });

  it("filters fan-made creators inside the cached answer", async () => {
    const repository = new HomeGalleryRepository({ rpc } as never, undefined, async () => new Set(["elina"]), createShortSharedCache({ ttlMs: 45_000 }));
    expect((await repository.listPublishedPool("ko", { pages: 1 })).items).toEqual([]);
  });

  it("surfaces a failed read as the same error as before and does not keep it", async () => {
    rpc.mockImplementationOnce(async () => ({ data: null, error: { message: "connection pool exhausted" } }));
    const repository = cached();
    await expect(repository.listPublishedPool("ko", { pages: 1 })).rejects.toThrow("connection pool exhausted");
    expect((await repository.listPublishedPool("ko", { pages: 1 })).items).toHaveLength(1);
  });

  it("does not cache without a cache (injected test clients and other readers)", async () => {
    const repository = new HomeGalleryRepository({ rpc } as never);
    await repository.listPublishedPool("ko", { pages: 1 });
    await repository.listPublishedPool("ko", { pages: 1 });
    expect(rpc).toHaveBeenCalledTimes(2);
  });
});
