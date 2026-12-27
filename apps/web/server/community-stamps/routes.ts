import { validateOwnerMintReplacements } from "@/server/onchain/owner-mint-replacement";
import "server-only";
import { wantsFanReward } from "../rewards/fan-reward";
import { fanRewardSchema } from "../../features/rewards/domain/fan-reward";
import { z } from "zod";
import { AuthError } from "@/features/auth/domain/auth-errors";
import { withHeavyReadSlot } from "@/server/reliability/owner-read-slots";
import { communityShareTokenSchema, communityShareLinkSchema, communityInviteShortLinkSchema, communityShareDestinationSchema, communityAwardResultSchema, communityCreatorSlugSchema, communityInvitationOverviewSchema, communityInviteRedemptionResultSchema, communityInviteSchema, communityStampCollectionSchema, socialStampCollectionSchema, stampTierMarksSchema } from "@/features/community-stamps/domain/community-stamps";

export interface CommunityStampDependencies {
  authorize(authorization: string | null): Promise<{ appUserId: string }>;
  rpc(name: string, args: Record<string, unknown>): Promise<unknown>;
}
const headers = { "cache-control": "private, no-store", vary: "Authorization, X-Kyaa-Reward-Contract" };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers });
export function communityStampFailure(error: unknown) {
  if (error instanceof AuthError) return json({ error: { code: "AUTHENTICATION_REQUIRED" } }, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return json({ error: { code: "COMMUNITY_STAMP_INVALID_REQUEST" } }, 400);
  const code = error instanceof Error ? error.message : "";
  const status = ({ COMMUNITY_STAMP_NOT_FOUND: 404, COMMUNITY_STAMP_WALLET_NOT_READY: 409, COMMUNITY_STAMP_INVALID_REQUEST: 400, COMMUNITY_STAMP_SELF_INVITE: 400, COMMUNITY_STAMP_SELF_SHARE: 400, COMMUNITY_STAMP_PASSPORT_REQUIRED: 409, COMMUNITY_STAMP_ALREADY_REDEEMED: 409, COMMUNITY_STAMP_INVITE_INELIGIBLE: 409, COMMUNITY_STAMP_RATE_LIMITED: 429 } as Record<string, number>)[code];
  return json({ error: { code: status ? code : "COMMUNITY_STAMP_UNAVAILABLE" } }, status ?? 503);
}
async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return {};
  const chunks: Uint8Array[] = []; let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      bytes += value.byteLength;
      if (bytes > 1024) { await reader.cancel(); throw new Error("COMMUNITY_STAMP_INVALID_REQUEST"); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}
function parseResponse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error("COMMUNITY_STAMP_UNAVAILABLE");
  return result.data;
}
export function createCommunityStampHandlers(deps: CommunityStampDependencies) {
  return {
    async collection(request: Request) {
      try {
        const { appUserId } = await deps.authorize(request.headers.get("authorization"));
        const query = new URL(request.url).searchParams;
        if (query.getAll("creator").length > 1) throw new Error("COMMUNITY_STAMP_INVALID_REQUEST");
        const creator = communityCreatorSlugSchema.nullable().parse(query.get("creator"));
        return await withHeavyReadSlot("stamps", appUserId, headers, async () => {
          const data = await deps.rpc("get_owned_community_stamps", { p_app_user_id: appUserId, p_celebrity_slug: creator });
          const collection = parseResponse(communityStampCollectionSchema, data);
          const mints = await validateOwnerMintReplacements(collection.stamps.map((stamp) => stamp.mint));
          // The marks only add to the list: a failed or not yet installed read leaves the records without them.
          const tierMarks = query.get("tier") === "1" ? await deps.rpc("read_owned_stamp_tier_marks", { p_app_user_id: appUserId, p_celebrity_slug: creator })
            .then((value) => stampTierMarksSchema.parse(value)).catch(() => { console.warn("COMMUNITY_STAMP_TIER_MARKS_FALLBACK", { reason: "TIER_MARKS_READ_FAILED" }); return undefined; }) : undefined;
          return json({ ...collection, stamps: collection.stamps.map((stamp, index) => ({ ...stamp, mint: mints[index]! })), ...(tierMarks ? { tierMarks } : {}) });
        });
      } catch (error) { return communityStampFailure(error); }
    },
    async action(request: Request, action: string) {
      try {
        const { appUserId } = await deps.authorize(request.headers.get("authorization"));
        const raw = await readBody(request);
        let result: unknown;
        if (action === "welcome") {
          z.object({}).strict().parse(raw);
          result = await deps.rpc("claim_welcome_community_stamp", { p_app_user_id: appUserId });
        } else if (action === "check-in") {
          const input = z.object({ creator: communityCreatorSlugSchema }).strict().parse(raw);
          result = await deps.rpc("check_in_community_stamp", { p_app_user_id: appUserId, p_celebrity_slug: input.creator });
        } else if (action === "share-link") {
          const input = z.object({ creator: communityCreatorSlugSchema }).strict().parse(raw);
          return json(parseResponse(communityShareLinkSchema, await deps.rpc("create_community_stamp_share_link", { p_app_user_id: appUserId, p_celebrity_slug: input.creator })));
        } else if (action === "share-visit") {
          const input = z.object({ token: communityShareTokenSchema }).strict().parse(raw);
          return json(parseResponse(communityShareDestinationSchema, await deps.rpc("visit_community_stamp_share_link", { p_app_user_id: appUserId, p_token: input.token })));
        } else if (action === "invite-code") {
          z.object({}).strict().parse(raw);
          return json(parseResponse(communityInviteSchema, await deps.rpc("get_community_stamp_invite_code", { p_app_user_id: appUserId })));
        } else if (action === "invite-short-link") {
          const input = z.object({ destination: z.string().max(120) }).strict().parse(raw);
          return json(parseResponse(communityInviteShortLinkSchema, await deps.rpc("create_community_invite_short_link", { p_app_user_id: appUserId, p_destination: input.destination })));
        } else if (action === "invitation-overview") {
          z.object({}).strict().parse(raw);
          const rawOverview=await deps.rpc("get_community_stamp_invitation_overview", { p_app_user_id: appUserId });
          const {rewardSources,...legacy}=parseResponse(z.object({rewardSources:z.array(z.object({sourceId:z.guid(),pointReceiptId:z.guid().nullable()}).strict()).optional()}).passthrough(),rawOverview);
          const overview=parseResponse(communityInvitationOverviewSchema,legacy);
          if (!wantsFanReward(request)) return json(overview);
          const fanRewards=await Promise.all((rewardSources??[]).map(async source=>{
            const reward=parseResponse(fanRewardSchema,await deps.rpc("read_owned_mobile_fan_reward",{p_app_user_id:appUserId,p_source_id:source.sourceId}));
            if(reward.sourceId!==source.sourceId)throw new Error("COMMUNITY_STAMP_UNAVAILABLE");
            return reward;
          }));
          return json({...overview,fanRewards});
        } else if (action === "social-collection") {
          z.object({}).strict().parse(raw);
          return json(parseResponse(socialStampCollectionSchema, await deps.rpc("get_mobile_social_stamp_collection", { p_app_user_id: appUserId })));
        } else if (action === "redeem-invite") {
          const input = z.object({ code: z.string().trim().min(6).max(32).regex(/^[a-zA-Z0-9-]+$/) }).strict().parse(raw);
          result = await deps.rpc("redeem_community_stamp_invite", { p_app_user_id: appUserId, p_code: input.code.toUpperCase() });
          return json(parseResponse(communityInviteRedemptionResultSchema, result));
        } else return json({ error: { code: "COMMUNITY_STAMP_NOT_FOUND" } }, 404);
        return json(parseResponse(communityAwardResultSchema, result));
      } catch (error) { return communityStampFailure(error); }
    },
  };
}
