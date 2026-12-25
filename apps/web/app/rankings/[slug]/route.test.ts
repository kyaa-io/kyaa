import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`307:${url}`); } }));
import type { NextRequest } from "next/server";
import { GET } from "./route";

const open = (slug: string, search: string) => GET({ nextUrl: new URL(`https://kyaa.test/rankings/${slug}${search}`) } as unknown as NextRequest, { params: Promise.resolve({ slug }) });

describe("old fan ranking address", () => {
  it("sends the reader to the fan list of the creator's page, in the language asked for", async () => {
    await expect(open("ifewknow", "?locale=en")).rejects.toThrow("307:/ifewknow?tab=members&people=ranking&locale=en");
  });
  it("redirects an unknown creator too, so the answer is a redirect and the creator's own address answers 404", async () => {
    await expect(open("no-such-zz9", "")).rejects.toThrow("307:/no-such-zz9?tab=members&people=ranking&locale=ko");
  });
});
