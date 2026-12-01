import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import real from "@/server/commerce/__fixtures__/commerce-real-sql.json";
import { createLiveCommerceHandler } from "@/server/commerce/live-commerce-route";

const secret = "a".repeat(32);
const item = { externalId: "39661", title: "윤미언니 첫 LIVE!", startsAt: "2026-12-01T10:00:00.000Z", endsAt: null, url: "https://player.clickmate.kr/seller/1736303", thumbnailUrl: null, brandSlug: null };
const body = { celebritySlug: "leeyoonmi", platform: "clickmate", complete: true, collectorError: null, items: [item] };
const post = (value: unknown, token = secret) => new Request("https://kyaa.test/api/internal/live-commerce", { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(value) });
const setup = (value: unknown = real.ingest, env: Record<string, string> = { SNS_INGEST_SECRET: secret }) => {
  const rpc = vi.fn(async () => { if (value instanceof Error) throw value; return value; });
  return { rpc, POST: createLiveCommerceHandler(rpc, env) };
};

describe("POST /api/internal/live-commerce", () => {
  it("stays closed without the dedicated key", async () => {
    expect((await setup(real.ingest, {}).POST(post(body))).status).toBe(503);
    const run = setup();
    expect((await run.POST(post(body, "b".repeat(32)))).status).toBe(401);
    expect(run.rpc).not.toHaveBeenCalled();
  });
  it("hands a valid read to the import and passes the real answer", async () => {
    const run = setup();
    const response = await run.POST(post(body));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(real.ingest);
    expect(run.rpc).toHaveBeenCalledWith("ingest_live_commerce", { p_slug: "leeyoonmi", p_platform: "clickmate", p_complete: true, p_error: null, p_items: [item] });
  });
  it("refuses another platform's address, extra fields and a failed read that still carries broadcasts", async () => {
    const run = setup();
    for (const bad of [{ ...body, items: [{ ...item, url: "https://evil.example/live" }] }, { ...body, items: [{ ...item, url: "https://clickmate.kr.evil.example/x" }] },
      { ...body, points: 1 }, { ...body, collectorError: "SOURCE_BLOCKED" }]) expect((await run.POST(post(bad))).status).toBe(400);
    expect(run.rpc).not.toHaveBeenCalled();
  });
  it("says when the page is not registered", async () => {
    expect((await setup(new Error("LIVE_COMMERCE_SOURCE_NOT_REGISTERED")).POST(post(body))).status).toBe(403);
    expect((await setup(new Error("boom")).POST(post(body))).status).toBe(503);
  });
});
