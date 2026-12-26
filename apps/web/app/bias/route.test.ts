import { describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`307:${url}`); } }));
import type { NextRequest } from "next/server";
import { GET as bias } from "./route";
import { GET as instagram } from "./instagram/route";
import { GET as ranking } from "../rankings/route";

const request = (search: string) => ({ nextUrl: new URL(`https://kyaa.test/x${search}`) }) as unknown as NextRequest;
const call = (handler: (request: NextRequest) => unknown, search: string) => (async () => handler(request(search)))();

describe("old addresses answer with a redirect, not a page", () => {
  it("/bias goes to the promotion page and keeps one creator choice", async () => {
    await expect(call(bias, "?locale=en&celebrity=elina")).rejects.toThrow("307:/bias/promotion?locale=en&celebrity=elina");
    await expect(call(bias, "")).rejects.toThrow("307:/bias/promotion?locale=ko");
    await expect(call(bias, "?celebrity=a&celebrity=b")).rejects.toThrow("307:/bias/promotion?locale=ko");
  });
  it("/bias/instagram goes to the Instagram connection", async () => {
    await expect(call(instagram, "?locale=ja")).rejects.toThrow("307:/connect/instagram?locale=ja");
  });
  it("/rankings goes to the home ranking section", async () => {
    await expect(call(ranking, "?locale=en")).rejects.toThrow("307:/?locale=en#home-ranking");
  });
});
