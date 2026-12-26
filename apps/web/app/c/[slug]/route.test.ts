import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({
  permanentRedirect: (url: string) => { throw new Error(`308:${url}`); },
  notFound: () => { throw new Error("404"); },
}));
import type { NextRequest } from "next/server";
import { GET } from "./route";

/** A request for /c/<slug>?<query>, with the query written as the browser sends it (repeated keys stay repeated). */
function open(slug: string, query: Record<string, string | string[]>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) for (const item of [value].flat()) search.append(key, item);
  return GET({ nextUrl: { searchParams: search } } as unknown as NextRequest, { params: Promise.resolve({ slug }) });
}

describe("legacy creator home redirect", () => {
  it("preserves locale, tabs, stored intent and repeated tracking values in one hop", async () => {
    await expect(open("ifewknow", { locale: "en", tab: "notice", authIntent: "old-intent", utm_source: ["a", "b"] }))
      .rejects.toThrow("308:/ifewknow?locale=en&tab=notice&authIntent=old-intent&utm_source=a&utm_source=b");
  });
  it("keeps the raffle catalog target rather than creating an extra home hop", async () => {
    await expect(open("elina", { tab: "benefits", locale: "ko" }))
      .rejects.toThrow("308:/c/elina/raffles?locale=ko");
  });
  it.each(["raffles", "benefits"])("preserves the brand %s catalog and auth intent", async (tab) => {
    const authIntent = "11111111-1111-4111-8111-111111111111";
    await expect(open("runmusic", { tab, locale: "ja", authIntent }))
      .rejects.toThrow(`308:/c/runmusic/raffles?locale=ja&authIntent=${authIntent}`);
  });
  it("passes the new board and event destinations through to the canonical creator handle", async () => {
    await expect(open("elina", { tab: "board", section: "media", locale: "ja" }))
      .rejects.toThrow("308:/elina?tab=board&section=media&locale=ja");
    await expect(open("elina", { tab: "events", locale: "ja" }))
      .rejects.toThrow("308:/elina?tab=events&locale=ja");
  });
  it("does not redirect reserved service paths as creators", async () => {
    await expect(open("login", {})).rejects.toThrow("404");
  });
});
