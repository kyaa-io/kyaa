import "server-only";
import { dukjilActionResultSchema, type DukjilActionResult } from "@/features/passport/domain/dukjil-types";

/** The four social actions that pay 1 point (EARN-SOCIAL-ACTIONS-1126). */
export type SocialEarnAction = "comment_like" | "comment_reply" | "friend_add" | "chat";

/**
 * Asks the database to pay one social action. The database reads the fact itself (the like row, the reply, the accepted
 * friendship, the sent message) and decides who is paid, the limits and the duplicates; this only names what just happened.
 * Never throws: the action already happened, so a payout failure must not fail it. Null when the call failed.
 */
export function awardSocialEarn(deps: EarnDependencies, actor: string, action: SocialEarnAction, sourceId: string): Promise<DukjilActionResult | null> {
  return award(deps, "record_social_earn", actor, action, sourceId);
}

/** The same for a chat room message the member just sent (VIEW-ROOM-EARN-1130). Opening a post or a room has its own route. */
export function awardRoomChatEarn(deps: EarnDependencies, actor: string, messageId: string): Promise<DukjilActionResult | null> {
  return award(deps, "record_view_room_earn", actor, "room_chat", messageId);
}

type EarnDependencies = { rpc(name: string, args: Record<string, unknown>): Promise<unknown> };
async function award(deps: EarnDependencies, rpcName: string, actor: string, action: string, sourceId: string): Promise<DukjilActionResult | null> {
  try {
    const parsed = dukjilActionResultSchema.safeParse(await deps.rpc(rpcName, { p_actor: actor, p_action: action, p_source: sourceId }));
    return parsed.success ? parsed.data : null;
  } catch (error) {
    console.error("social_earn_failed", action, error instanceof Error ? error.message : "unknown");
    return null;
  }
}
