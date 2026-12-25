import { expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("NOT_FOUND"); },
  permanentRedirect: (href: string) => { throw new Error(`308:${href}`); },
}));
import type { NextRequest } from "next/server";
import { GET } from "./route";

/** The request for /community?<query>; an array value is a repeated key. */
function open(query: Record<string, string | string[]>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) for (const item of [value].flat()) search.append(key, item);
  return (async () => GET({ nextUrl: { searchParams: search } } as unknown as NextRequest))();
}
it.each([
  ["certifications", "certifications"], ["board", "board"], ["posts", "board"],
  ["members", "leaderboard"], ["fans", "leaderboard"], ["requests", undefined], ["unknown", undefined],
])("permanently redirects %s to the matching fan page tab", async (tab, target) => {
  await expect(open({ creator: "wena", tab, locale: "ja", tag: ["a", "b"] }))
    .rejects.toThrow(`308:/c/wena?locale=ja&tag=a&tag=b${target ? `&tab=${target}` : ""}`);
});
it("uses the existing group directory without a creator", async () => {
  await expect(open({ locale: "ko", tab: "fans" })).rejects.toThrow("308:/pages/groups?locale=ko");
});
it.each(["//evil", "../wena", ["wena", "yuna"]])("rejects malformed creators", async creator => {
  await expect(open({ creator })).rejects.toThrow("NOT_FOUND");
});
