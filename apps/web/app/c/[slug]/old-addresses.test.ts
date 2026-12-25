import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ creators: new Set<string>(["elina"]) }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => { throw new Error(`307:${url}`); },
  notFound: () => { throw new Error("404"); },
}));
vi.mock("@/server/seo/public-content", () => ({ loadSeoCreator: async (slug: string) => state.creators.has(slug) ? { slug } : null }));
import type { NextRequest } from "next/server";
import { GET as leaderboard } from "./leaderboard/route";
import { GET as lounge } from "./lounge/route";
import { GET as tickets } from "./tickets/route";

const request = (search: string) => ({ nextUrl: new URL(`https://kyaa.test/c/x${search}`) }) as unknown as NextRequest;
const params = (slug: string) => ({ params: Promise.resolve({ slug }) });
beforeEach(() => { state.creators = new Set(["elina"]); });

describe("old creator addresses answer with a redirect, not a page", () => {
  it("leaderboard goes to the leaderboard tab of the creator's page", async () => {
    await expect(leaderboard(request("?locale=ja"), params("elina"))).rejects.toThrow("307:/elina?tab=leaderboard&locale=ja#celebrity-content");
  });
  it("tickets goes to the wallet history", async () => {
    await expect(tickets(request("?locale=en"))).rejects.toThrow("307:/my/wallet?locale=en");
  });
  it("lounge goes to the fan board of a creator that exists and is 404 for one that does not", async () => {
    await expect(lounge(request("?locale=ko"), params("elina"))).rejects.toThrow(/^307:\/elina\?.*source=fans/);
    await expect(lounge(request("?locale=ko"), params("no-such-zz9"))).rejects.toThrow("404");
  });
});
