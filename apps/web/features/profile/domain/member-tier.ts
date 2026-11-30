import { z } from "zod";
import { publicAuthorStageSchema, publicAuthorTierSchema } from "@/features/rewards/domain/public-author-tier";

/** 화면에 이미 보이는 대상. `profile` 에 slug 가 있으면 그 페이지 등급, 없으면 대표 등급(로그인 필요)이다. */
export const MEMBER_TIER_KINDS = ["profile", "post", "cheer", "notice_comment", "home_notice_comment", "group_post", "group_comment"] as const;
export const MEMBER_TIER_BATCH = 40;

export const memberTierRefSchema = z.object({
  kind: z.enum(MEMBER_TIER_KINDS),
  id: z.uuid(),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120).optional(),
}).strict();
export type MemberTierRef = z.infer<typeof memberTierRefSchema>;

export const memberTierKey = (ref: MemberTierRef) => [ref.kind, ref.id, ref.slug].filter(Boolean).join(":");
export function parseMemberTierKey(value: string) {
  const [kind, id, slug, ...rest] = value.split(":");
  return memberTierRefSchema.parse(rest.length ? null : { kind, id, ...(slug === undefined ? {} : { slug }) });
}

/** A tab from before the stage asks without it; the stage key is added to the answer only when the request carries this. */
export const MEMBER_TIER_STAGE_QUERY = "stage";

export const memberTiersSchema = z.object({
  tiers: z.array(z.object({ ref: z.string().max(200), tier: publicAuthorTierSchema, stage: publicAuthorStageSchema }).strict()).max(MEMBER_TIER_BATCH),
}).strict();
