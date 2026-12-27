import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const replacementGuard = vi.hoisted(() => vi.fn(async <T>(mints: T[]) => mints));
vi.mock("../onchain/owner-mint-replacement", () => ({ validateOwnerMintReplacements: replacementGuard }));
import { AuthError } from "@/features/auth/domain/auth-errors";
import { createCommunityStampHandlers } from "./routes";
import { communityStampCollectionSchema } from "@/features/community-stamps/domain/community-stamps";
import tierMarksSqlAnswer from "./stamp-tier-marks-sql-response.json";
const owner = "11111111-1111-4111-8111-111111111111";
const rpc = vi.fn();
const authorize = vi.fn(async (header: string | null) => {
  if (header !== "Bearer valid") throw new AuthError("AUTHENTICATION_REQUIRED", 401, "Log in");
  return { appUserId: owner };
});
const api = createCommunityStampHandlers({ rpc, authorize });
const request = (body: unknown = {}, path = "", authenticated = true) => new Request(`https://byus.kr/api/community-stamps${path}`, { method: "POST", headers: authenticated ? { authorization: "Bearer valid" } : {}, body: JSON.stringify(body) });
describe("community stamp authority", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    replacementGuard.mockImplementation(async (mints) => mints);
  });
  it("rejects unauthenticated mutation before touching storage", async () => {
    expect((await api.action(request({}, "", false), "welcome")).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each(["share", "subscription", "support", "issue"])("does not expose %s proof bypass", async action => {
    expect((await api.action(request(), action)).status).toBe(404);
    expect(rpc).not.toHaveBeenCalled();
  });
  it.each([{ creator: "elina", appUserId: "other" }, { creator: "elina", date: "2026-01-01" }, { creator: "../../other" }])("rejects client authority %j", async body => {
    expect((await api.action(request(body), "check-in")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("uses verified owner and database date for check-in", async () => {
    rpc.mockResolvedValueOnce({ awarded: false });
    const response = await api.action(request({ creator: "elina" }), "check-in");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ awarded: false });
    expect(rpc).toHaveBeenCalledWith("check_in_community_stamp", { p_app_user_id: owner, p_celebrity_slug: "elina" });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("normalizes only the invite code and never caller ownership", async () => {
    rpc.mockResolvedValueOnce({ state: "registered_pending_fan_verification" });
    const response = await api.action(request({ code: " abc123 " }), "redeem-invite");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ state: "registered_pending_fan_verification" });
    expect(rpc).toHaveBeenCalledWith("redeem_community_stamp_invite", { p_app_user_id: owner, p_code: "ABC123" });
  });
  it.each([false,true])("keeps inviter milestone metadata private and reads opt-in=%s",async(optIn)=>{
    const sourceId="22222222-2222-4222-8222-222222222222";
    const overview={registeredCount:10,pendingCount:0,qualifiedCount:10,history:[]};
    const reward={status:"awarded",asset:"fan_point",amount:50,policyVersion:"p1",sourceId,ledgerId:owner};
    rpc.mockResolvedValueOnce({...overview,rewardSources:[{sourceId,pointReceiptId:owner}]}).mockResolvedValueOnce(reward);
    const req=request({});if(optIn)req.headers.set("X-Kyaa-Reward-Contract","fan-point-v1");
    const response=await api.action(req,"invitation-overview");expect(response.status).toBe(200);expect(await response.json()).toEqual(optIn?{...overview,fanRewards:[reward]}:overview);
    expect(rpc).toHaveBeenCalledTimes(optIn?2:1);
    if(optIn)expect(rpc).toHaveBeenLastCalledWith("read_owned_mobile_fan_reward",{p_app_user_id:owner,p_source_id:sourceId});
  });
  it("never adds inviter receipts to an invitee redemption even with opt-in",async()=>{
    rpc.mockResolvedValueOnce({state:"qualified_reward_issued"});const req=request({code:"ABC123"});req.headers.set("X-Kyaa-Reward-Contract","fan-point-v1");
    const response=await api.action(req,"redeem-invite");expect(await response.json()).toEqual({state:"qualified_reward_issued"});expect(rpc).toHaveBeenCalledTimes(1);
  });
  it("reads owner invitation totals and anonymous relationship history", async () => {
    const overview = {
      registeredCount: 2,
      pendingCount: 1,
      qualifiedCount: 1,
      history: [{
        id: "22222222-2222-4222-8222-222222222222",
        state: "qualified_reward_issued",
        registeredAt: "2026-10-01T00:00:00.000Z",
        resolvedAt: "2026-10-02T00:00:00.000Z",
      }],
    };
    rpc.mockResolvedValueOnce(overview);
    const response = await api.action(request({}), "invitation-overview");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(overview);
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_community_stamp_invitation_overview", { p_app_user_id: owner });
  });
  it("does not let an invitation overview request choose another owner", async () => {
    const response = await api.action(request({ appUserId: "22222222-2222-4222-8222-222222222222" }), "invitation-overview");
    expect(response.status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("reads the verified owner's social milestones and proven shared activity", async () => {
    const collection = {
      invitation: {
        count: 12,
        nextThreshold: 20,
        remaining: 8,
        milestones: [
          { threshold: 1, achievedAt: "2026-07-12T00:00:00.000Z", status: "earned" },
          { threshold: 10, achievedAt: "2026-09-28T00:00:00.000Z", status: "awarded" },
        ],
        content: [],
      },
      friendship: {
        count: 10,
        nextThreshold: 100,
        remaining: 90,
        milestones: [
          { threshold: 1, achievedAt: "2026-03-12T00:00:00.000Z", status: "achieved" },
          { threshold: 10, achievedAt: "2026-09-20T00:00:00.000Z", status: "achieved" },
        ],
        content: [
          {
            linkUrl: "/c/elina/community/33333333-3333-4333-8333-333333333333",
            imageUrl: "/qa.webp",
            title: "함께한 첫 공연",
          },
        ],
      },
    };
    rpc.mockResolvedValueOnce(collection);
    const response = await api.action(request({}), "social-collection");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(collection);
    expect(rpc).toHaveBeenCalledExactlyOnceWith(
      "get_mobile_social_stamp_collection",
      { p_app_user_id: owner },
    );
  });
  it("rejects forged social stamp owner and malformed milestone progress", async () => {
    expect((await api.action(request({ appUserId: owner }), "social-collection")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce({
      invitation: { count: 12, nextThreshold: 20, remaining: 7, milestones: [], content: [] },
      friendship: { count: 0, nextThreshold: 1, remaining: 1, milestones: [], content: [] },
    });
    expect((await api.action(request({}), "social-collection")).status).toBe(503);
  });
  it("maps a late invite registration to a conflict", async () => {
    rpc.mockRejectedValueOnce(new Error("COMMUNITY_STAMP_INVITE_INELIGIBLE"));
    const response = await api.action(request({ code: "ABC123" }), "redeem-invite");
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: { code: "COMMUNITY_STAMP_INVITE_INELIGIBLE" } });
  });
  it("creates a link for the verified owner without accepting award facts", async () => {
    const token = "a".repeat(32);
    rpc.mockResolvedValueOnce({ token });
    expect(await (await api.action(request({ creator: "elina" }), "share-link")).json()).toEqual({ token });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("create_community_stamp_share_link", { p_app_user_id: owner, p_celebrity_slug: "elina" });
  });
  it("confirms a visit using only the authenticated visitor and opaque token", async () => {
    const token = "b".repeat(32);
    rpc.mockResolvedValueOnce({ creator: "elina" });
    expect(await (await api.action(request({ token }), "share-visit")).json()).toEqual({ creator: "elina" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("visit_community_stamp_share_link", { p_app_user_id: owner, p_token: token });
  });
  it.each([{ token: "a".repeat(32), senderId: owner }, { token: "a".repeat(32), awarded: true }, { token: "short" }])("rejects forged share evidence %j", async body => {
    expect((await api.action(request(body), "share-visit")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("requires a session to confirm a share and rejects private projections", async () => {
    expect((await api.action(request({ token: "a".repeat(32) }, "", false), "share-visit")).status).toBe(401);
    expect(rpc).not.toHaveBeenCalled();
    rpc.mockResolvedValueOnce({ creator: "elina", senderId: owner });
    const result = await api.action(request({ token: "a".repeat(32) }), "share-visit");
    expect(result.status).toBe(503);
    expect(await result.text()).not.toContain(owner);
  });
  it("bounds streamed bodies", async () => {
    expect((await api.action(request({ code: "x".repeat(2000) }), "redeem-invite")).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("fails closed on malformed database result and hides internals", async () => {
    rpc.mockResolvedValueOnce({ awarded: true, privateOwner: owner });
    const response = await api.action(request(), "welcome");
    expect(response.status).toBe(503); expect(await response.text()).not.toContain(owner);
    rpc.mockRejectedValueOnce(new Error("secret database details"));
    expect(await (await api.action(request(), "welcome")).text()).not.toContain("secret");
  });
  it("read owner always comes from verified session", async () => {
    rpc.mockResolvedValueOnce({ stamps: [], today: "2026-09-13" });
    const response = await api.collection(new Request("https://byus.kr/api/community-stamps?creator=elina&appUserId=other", { headers: { authorization: "Bearer valid" } }));
    expect(response.status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("get_owned_community_stamps", { p_app_user_id: owner, p_celebrity_slug: "elina" });
  });
  it("serializes guarded mint facts for every owned community stamp", async () => {
    const oldTx = `0x${"a".repeat(64)}`;
    replacementGuard.mockResolvedValueOnce([{ status: "minted", txHash: oldTx, tokenId: "11" }]);
    rpc.mockResolvedValueOnce({ stamps: [{
      id: "70000000-0000-4000-8000-000000000001", kind: "welcome", celebritySlug: null,
      issuedAt: "2026-09-13T00:00:00.000Z", mint: {
        status: "minted", txHash: `0x${"b".repeat(64)}`, tokenId: "22", nftContract: `0x${"2".repeat(40)}`, metadataUri: "ipfs://replacement.json",
        originalAsset: { nftContract: `0x${"1".repeat(40)}`, tokenId: "11", metadataUri: "ipfs://original.json", txHash: oldTx },
        replacement: { batchId: `0x${"3".repeat(64)}`, sourceActionId: `0x${"4".repeat(64)}`, sourceHub: `0x${"5".repeat(40)}`, blockNumber: "99", blockHash: `0x${"6".repeat(64)}` },
      },
    }], today: "2026-09-13" });
    const response = await api.collection(new Request("https://byus.kr/api/community-stamps", { headers: { authorization: "Bearer valid" } }));
    expect(await response.json()).toMatchObject({ stamps: [{ mint: { txHash: oldTx, tokenId: "11" } }] });
    expect(replacementGuard).toHaveBeenCalledTimes(1);
  });
  it.each([["", false], ["?tier=1&creator=elina", true]] as const)("adds the tier marks only to a read that asks (%s)", async (query, asks) => {
    const marks = { excludedIds: ["70000000-0000-4000-8000-000000000002"], counted: { elina: 56 } };
    rpc.mockResolvedValueOnce({ stamps: [], today: "2026-12-01" }).mockResolvedValueOnce(marks);
    const response = await api.collection(new Request(`https://byus.kr/api/community-stamps${query}`, { headers: { authorization: "Bearer valid" } }));
    expect(await response.json()).toEqual(asks ? { stamps: [], today: "2026-12-01", tierMarks: marks } : { stamps: [], today: "2026-12-01" });
    expect(rpc).toHaveBeenCalledTimes(asks ? 2 : 1);
    if (asks) expect(rpc).toHaveBeenLastCalledWith("read_owned_stamp_tier_marks", { p_app_user_id: owner, p_celebrity_slug: "elina" });
  });
  it.each([["a missing function", () => Promise.reject(new Error("function does not exist"))], ["an unknown shape", () => Promise.resolve({ excludedIds: "all" })]] as const)("keeps the records when the tier marks read gives %s", async (_name, answer) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    rpc.mockResolvedValueOnce({ stamps: [], today: "2026-12-01" }).mockImplementationOnce(answer);
    const response = await api.collection(new Request("https://byus.kr/api/community-stamps?tier=1", { headers: { authorization: "Bearer valid" } }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ stamps: [], today: "2026-12-01" });
  });
  // The answer `supabase/tests/owned_stamp_tier_marks.sql` printed from the real function on a database with every migration.
  it("passes the real SQL answer of the tier marks through the route and the screen schema", async () => {
    rpc.mockResolvedValueOnce({ stamps: [], today: "2026-12-01" }).mockResolvedValueOnce(tierMarksSqlAnswer);
    const body = await (await api.collection(new Request("https://byus.kr/api/community-stamps?tier=1&creator=tier-marks-c1", { headers: { authorization: "Bearer valid" } }))).json();
    expect(communityStampCollectionSchema.parse(body).tierMarks).toEqual(tierMarksSqlAnswer);
  });
});

describe("community stamp collection per-account concurrency cap", () => {
  beforeEach(() => { vi.resetAllMocks(); replacementGuard.mockImplementation(async (mints) => mints); });
  it("answers 429 with Retry-After beyond 4 running reads of one account, without calling the database", async () => {
    const releases: (() => void)[] = [];
    rpc.mockImplementation(() => new Promise(resolve => { releases.push(() => resolve({ stamps: [] })); }));
    const read = () => api.collection(new Request("https://byus.kr/api/community-stamps", { headers: { authorization: "Bearer valid" } }));
    const pending = Array.from({ length: 20 }, read);
    await vi.waitFor(() => expect(releases).toHaveLength(4));
    releases.forEach(release => release());
    const responses = await Promise.all(pending);
    const limited = responses.filter(response => response.status === 429);
    expect(limited).toHaveLength(16);
    expect(limited[0]!.headers.get("retry-after")).toBe("3");
    expect(await limited[0]!.json()).toEqual({ error: { code: "HEAVY_READ_BUSY" } });
    expect(rpc).toHaveBeenCalledTimes(4);
  });
});
