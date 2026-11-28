import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const rpc = vi.hoisted(() => vi.fn());
vi.mock("@/server/fanpage/dependencies", () => ({ createFanpageDependencies: () => ({ rpc }) }));
import { GET } from "./route";

afterEach(() => { vi.unstubAllEnvs(); rpc.mockReset(); });

it("hides participation when there are no readers", async () => {
  vi.stubEnv("CHEMI_TAB", "true");
  rpc.mockResolvedValue(null);
  expect(await (await GET()).json()).toEqual({ participation: null, shared: null });
  expect(rpc).toHaveBeenCalledWith("chemi_participation", {});
  expect(rpc).toHaveBeenCalledWith("chemi_share_participation", {});
});

it("returns the real sharer count beside the readers", async () => {
  vi.stubEnv("CHEMI_TAB", "true");
  rpc.mockImplementation(async (name: string) => name === "chemi_participation" ? { period: "today", count: 9 } : { period: "all", count: 2 });
  expect(await (await GET()).json()).toEqual({ participation: { period: "today", count: 9 }, shared: { period: "all", count: 2 } });
});

it("leaves only the sharer place empty when it cannot be counted", async () => {
  vi.stubEnv("CHEMI_TAB", "true");
  rpc.mockImplementation(async (name: string) => {
    if (name === "chemi_share_participation") throw Error("function does not exist");
    return { period: "week", count: 12 };
  });
  expect(await (await GET()).json()).toEqual({ participation: { period: "week", count: 12 }, shared: null });
});

it("keeps the closed tab private", async () => {
  vi.stubEnv("CHEMI_TAB", "false");
  expect((await GET()).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});
