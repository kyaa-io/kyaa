import { afterEach, describe, expect, it, vi } from "vitest";

async function load(env: Record<string, string | undefined>) {
  vi.resetModules();
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value as string);
  return (await import("./next.config")).default;
}

afterEach(() => { vi.unstubAllEnvs(); });

describe("next.config experimental switches", () => {
  it("keeps the default without either variable", async () => {
    expect((await load({ NEXT_BUILD_CACHE: "", NEXT_DEV_FS_CACHE: "" })).experimental).toBeUndefined();
  });
  it("turns the dev file-system cache off only for NEXT_DEV_FS_CACHE=0", async () => {
    expect((await load({ NEXT_BUILD_CACHE: "", NEXT_DEV_FS_CACHE: "0" })).experimental).toEqual({ turbopackFileSystemCacheForDev: false });
    expect((await load({ NEXT_BUILD_CACHE: "", NEXT_DEV_FS_CACHE: "1" })).experimental).toBeUndefined();
  });
  it("merges both switches instead of one overwriting the other", async () => {
    expect((await load({ NEXT_BUILD_CACHE: "1", NEXT_DEV_FS_CACHE: "0" })).experimental).toEqual({ turbopackFileSystemCacheForBuild: true, turbopackFileSystemCacheForDev: false });
  });
});

describe("next.config cache headers", () => {
  const rules = async (env: Record<string, string>) => (await (await load(env)).headers!()).filter((rule) => rule.headers.some((header) => header.key === "Cache-Control"));
  // @ts-expect-error Next ships this matcher (the one it applies to `source`) without type declarations.
  const matches = async (source: string, path: string): Promise<boolean> => (await import("next/dist/compiled/path-to-regexp")).pathToRegexp(source).test(path);

  it("keeps every API answer out of caches on AWS except official notice pictures, which set their own header", async () => {
    const api = (await rules({ HOSTING_PROVIDER: "aws" })).find((rule) => rule.source.startsWith("/api/"))!;
    expect(api.headers).toEqual([{ key: "Cache-Control", value: "private, no-store, max-age=0" }]);
    for (const path of ["/api/me/summary", "/api/media/22222222-2222-4222-8222-222222222222", "/api/content-assets/22222222-2222-4222-8222-222222222222", "/api/public/live-now", "/api/public/notice-mediax/1", "/api/groups/media/1"]) {
      expect(await matches(api.source, path), path).toBe(true);
    }
    expect(await matches(api.source, "/api/public/notice-media/22222222-2222-4222-8222-222222222222")).toBe(false);
  });
  it("lets browsers keep font files for thirty days", async () => {
    const all = await rules({ HOSTING_PROVIDER: "" });
    expect(all.find((rule) => rule.source === "/fonts/:path*")!.headers).toEqual([{ key: "Cache-Control", value: "public, max-age=2592000" }]);
  });
});
