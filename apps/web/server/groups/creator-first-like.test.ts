import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const request = vi.hoisted(() => ({ cookies: [] as string[] }));
vi.mock("next/headers", () => ({ cookies: async () => ({ has: (name: string) => request.cookies.includes(name) }), headers: async () => new Headers({ host: "kyaa.io" }) }));
import { creatorFirstLikeSeed } from "./creator-first-like";

beforeEach(() => { request.cookies = []; });

it("holds the place, with the pre-paint script, only for a signed-out creator page the server could read", async () => {
  const held = await creatorFirstLikeSeed(true);
  expect(held.seed).toBe("held");
  expect(held.script).toContain("byus.creator-page.visit.v1");
});

it("calls a page it could not read unknown, not signed in", async () => {
  expect(await creatorFirstLikeSeed(false)).toEqual({ seed: "unknown", script: null });
});

it.each([[true], [false]])("says signed-in for a browser with a sign-in cookie, creator page read or not (%s)", async (creatorPage) => {
  request.cookies = ["privy-token"];
  expect(await creatorFirstLikeSeed(creatorPage)).toEqual({ seed: "signed-in", script: null });
});
