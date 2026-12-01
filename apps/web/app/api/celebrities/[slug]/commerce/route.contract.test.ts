import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import real from "@/server/commerce/__fixtures__/commerce-real-sql.json";
import { creatorCommerceSchema } from "@/features/commerce/domain/commerce";
import { scheduleSchema, pageSchema } from "@/features/schedules/domain/participation";
import { createCommerceHandlers } from "@/server/commerce/routes";
import { AuthError } from "@/features/auth/domain/auth-errors";

// Real SQL output (disposable cluster, LEEYOONMI-FANPAGE-1201 behaviour test) through the route the web calls.
const handlers = (value: unknown, authorize = vi.fn(async () => ({ appUserId: "a1000000-0000-4000-8000-000000000001" }))) => {
  const rpc = vi.fn(async () => value);
  return { rpc, authorize, handlers: createCommerceHandlers({ rpc, authorize, youtubeChannel: async () => null, liveNow: async () => null }) };
};
const get = (headers?: HeadersInit, query = "") => new Request(`https://kyaa.test/api/celebrities/leeyoonmi/commerce${query}`, { headers });

describe("GET /api/celebrities/[slug]/commerce", () => {
  it.each(["guest", "member", "empty"] as const)("passes the real %s answer", async key => {
    const run = handlers(real[key]);
    const response = await run.handlers.read(get(), "leeyoonmi");
    expect(response.status).toBe(200);
    expect(creatorCommerceSchema.safeParse(await response.json()).success).toBe(true);
    expect(run.authorize).not.toHaveBeenCalled();
    expect(run.rpc).toHaveBeenCalledWith("read_creator_commerce", { p_slug: "leeyoonmi", p_locale: "ko", p_actor: null });
  });
  it("sends the signed-in member and refuses a bad token without reading", async () => {
    const run = handlers(real.member);
    await run.handlers.read(get({ authorization: "Bearer ok" }, "?locale=en"), "leeyoonmi");
    expect(run.rpc).toHaveBeenCalledWith("read_creator_commerce", { p_slug: "leeyoonmi", p_locale: "en", p_actor: "a1000000-0000-4000-8000-000000000001" });
    const refused = handlers(real.member, vi.fn(async (): Promise<{ appUserId: string }> => { throw new AuthError("AUTHENTICATION_REQUIRED", 401, "refused"); }));
    expect((await refused.handlers.read(get({ authorization: "Bearer bad" }), "leeyoonmi")).status).toBe(401);
    expect(refused.rpc).not.toHaveBeenCalled();
  });
  it("refuses a bad slug or locale and hides a malformed database answer", async () => {
    expect((await handlers(real.guest).handlers.read(get(), "Bad Slug")).status).toBe(400);
    expect((await handlers(real.guest).handlers.read(get(undefined, "?locale=zz"), "leeyoonmi")).status).toBe(400);
    expect((await handlers({ brands: 1 }).handlers.read(get(), "leeyoonmi")).status).toBe(503);
  });
  it("imported broadcasts are ordinary calendar entries the schedule screens accept", () => {
    const parsed = pageSchema(scheduleSchema).omit({ nextCursor: true }).safeParse({ items: real.schedules.items });
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
  });
});
