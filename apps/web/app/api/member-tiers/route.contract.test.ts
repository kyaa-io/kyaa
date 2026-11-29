import { beforeEach, expect, it, vi } from "vitest";
import { AuthError } from "@/features/auth/domain/auth-errors";
vi.mock("server-only", () => ({}));
const state = vi.hoisted(() => ({ rpc: vi.fn(), authorize: vi.fn() }));
vi.mock("@/server/config/env", () => ({ loadServerEnv: () => ({ SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "key" }) }));
vi.mock("@/server/data/client", () => ({ createClient: () => ({ rpc: async (name: string, args: unknown) => ({ data: await state.rpc(name, args), error: null }) }) }));
vi.mock("@/server/auth/privy-node-verifier", () => ({ createPrivyNodeAccessVerifier: () => ({}) }));
vi.mock("@/server/fan-auth/supabase-fan-auth-repository", () => ({ createSupabaseFanAuthRepository: () => ({}) }));
vi.mock("@/server/fan-auth/fan-auth-gate", () => ({ authorizeFanRequest: ({ authorization }: { authorization: string | null }) => state.authorize(authorization) }));
import { GET } from "./route";

const id = "6a816a12-3d1b-48fd-a191-0f164e2f2f0c";
const get = (refs: string[], headers: Record<string, string> = {}) => new Request(`https://byus.test/api/member-tiers?${new URLSearchParams(refs.map((ref) => ["ref", ref]))}`, { headers });
beforeEach(() => { vi.clearAllMocks(); state.authorize.mockResolvedValue({ appUserId: id }); });

it("answers public targets signed out, passing the rows the SQL function returns", async () => {
  // 로컬 DB에서 read_public_member_tiers 가 실제로 돌려준 행 모양(slug 는 없으면 null).
  state.rpc.mockResolvedValue([
    { kind: "cheer", id, slug: null, tier: "Bronze" },
    { kind: "profile", id, slug: "s15-test-creator", tier: "Gold" },
  ]);
  const response = await GET(get([`cheer:${id}`, `profile:${id}:s15-test-creator`]));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ tiers: [{ ref: `cheer:${id}`, tier: "Bronze" }, { ref: `profile:${id}:s15-test-creator`, tier: "Gold" }] });
  expect(state.rpc).toHaveBeenCalledWith("read_public_member_tiers", { p_refs: [{ kind: "cheer", id }, { kind: "profile", id, slug: "s15-test-creator" }] });
  expect(state.authorize).not.toHaveBeenCalled();
});

it("adds the stage key only when the request asks for it, and drops a stage that does not belong to the tier", async () => {
  // 로컬 DB에서 read_public_member_tiers 가 stage 열과 함께 돌려준 행 모양(단계를 모르면 null).
  state.rpc.mockResolvedValue([
    { kind: "cheer", id, slug: null, tier: "Gold", stage: "gold-2" },
    { kind: "profile", id, slug: "elina", tier: "Silver", stage: "gold-1" },
    { kind: "post", id, slug: null, tier: "Bronze", stage: null },
  ]);
  const refs = [`cheer:${id}`, `profile:${id}:elina`, `post:${id}`];
  const plain = await (await GET(get(refs))).json();
  expect(plain.tiers.map((row: object) => "stage" in row)).toEqual([false, false, false]);
  const withStage = new Request(`https://byus.test/api/member-tiers?${new URLSearchParams([...refs.map((ref) => ["ref", ref]), ["stage", "1"]])}`);
  expect((await (await GET(withStage)).json()).tiers).toEqual([
    { ref: refs[0], tier: "Gold", stage: "gold-2" },
    { ref: refs[1], tier: "Silver" },
    { ref: refs[2], tier: "Bronze" },
  ]);
});

it("requires a member for a tier that has no page behind it", async () => {
  state.authorize.mockRejectedValue(new AuthError("AUTHENTICATION_REQUIRED", 401, "no member"));
  const response = await GET(get([`cheer:${id}`, `profile:${id}`]));
  expect(response.status).toBe(401);
  expect(state.rpc).not.toHaveBeenCalled();
});

it("returns an empty list for a member without any tier", async () => {
  state.rpc.mockResolvedValue([]);
  const response = await GET(get([`profile:${id}`], { authorization: "Bearer ok" }));
  expect(await response.json()).toEqual({ tiers: [] });
  expect(state.authorize).toHaveBeenCalledWith("Bearer ok");
});

it("refuses unknown kinds, broken ids, extra parts and oversized batches before SQL", async () => {
  for (const refs of [[], [`admin:${id}`], ["cheer:1"], [`cheer:${id}:a:b`], [`profile:${id}:Bad Slug`], Array.from({ length: 41 }, () => `cheer:${id}`)]) {
    expect((await GET(get(refs))).status).toBe(400);
  }
  expect(state.rpc).not.toHaveBeenCalled();
});

it("reports a database failure as unavailable without details", async () => {
  state.rpc.mockRejectedValue(new Error("relation does not exist"));
  const response = await GET(get([`cheer:${id}`]));
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: { code: "MEMBER_TIERS_UNAVAILABLE" } });
});
