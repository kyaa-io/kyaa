import "server-only";

import { z } from "zod";
import { AuthError } from "@/features/auth/domain/auth-errors";
import { MEMBER_TIER_BATCH, memberTierKey, parseMemberTierKey } from "@/features/profile/domain/member-tier";
import { publicAuthorTierSchema } from "@/features/rewards/domain/public-author-tier";

export interface MemberTierDependencies {
  authorize(authorization: string | null): Promise<{ appUserId: string }>;
  rpc(name: string, args: Record<string, unknown>): Promise<unknown>;
}

const headers = { "cache-control": "private, no-store", vary: "Authorization" };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
const rows = z.array(z.object({ kind: z.string(), id: z.uuid(), slug: z.string().nullable(), tier: publicAuthorTierSchema }));

export const memberTiersUnavailable = () => json({ error: { code: "MEMBER_TIERS_UNAVAILABLE" } }, 503);

/** 등급 이름만 돌려준다. 페이지가 없는 `profile`(대표 등급)은 회원 전용 화면에서만 쓰므로 로그인을 요구한다. */
export async function readMemberTiers(request: Request, deps: MemberTierDependencies) {
  try {
    const values = new URL(request.url).searchParams.getAll("ref");
    const refs = z.array(z.string().max(200)).min(1).max(MEMBER_TIER_BATCH).parse(values).map(parseMemberTierKey);
    if (refs.some((ref) => ref.kind === "profile" && !ref.slug)) await deps.authorize(request.headers.get("authorization"));
    const found = rows.parse(await deps.rpc("read_public_member_tiers", { p_refs: refs }));
    return json({ tiers: found.map((row) => ({
      ref: memberTierKey({ kind: row.kind as never, id: row.id, ...(row.slug ? { slug: row.slug } : {}) }),
      tier: row.tier,
    })) });
  } catch (error) {
    if (error instanceof AuthError) return json({ error: { code: "AUTHENTICATION_REQUIRED" } }, error.status);
    if (error instanceof z.ZodError) return json({ error: { code: "INVALID_REQUEST" } }, 400);
    return memberTiersUnavailable();
  }
}
