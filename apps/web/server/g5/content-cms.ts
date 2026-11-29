import "server-only";
import { type SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/server/data/client";
import { z } from "zod";
import { isCreatorHandle } from "../../features/creator/domain/creator-navigation";
import { creatorRoleSchema } from "../../features/creator/domain/creator-role";
import type { AdminSession } from "../admin/admin-session-gate";
import { hasHangul } from "../../i18n/hangul";
import { DISPLAY_NAME_LOCALES } from "../../features/fanpage/domain/creator-names";
import { FOLLOWER_PLATFORMS, parseFollowerInput } from "../../features/rankings/domain/platform-followers";

const uuid = z.string().uuid();
// Preserve old editing clients during the additive primary-role rollout.
// New CMS writes use primaryRole, never this legacy activity array.
const legacyRolesSchema = z.array(z.enum(["artist", "creator", "show_host", "brand"]))
  .min(1).max(3).refine((roles) => new Set(roles).size === roles.length);
const localization = z.object({
  name: z.string().trim().min(1).max(120),
  summary: z.string().trim().min(1).max(1000),
  imageAlt: z.string().trim().min(1).max(300),
});
export const celebrityPayload = z.object({
  excludeFromNewCreators: z.boolean().optional(),
  slug: z.string().refine(isCreatorHandle, "invalid or reserved celebrity slug"),
  imageUrl: z
    .string()
    .refine((v) => v.startsWith("/") || v.startsWith("https://")),
  imagePosition: z.string().trim().min(1).max(100),
  displayOrder: z.number().int().min(0),
  fanCount: z.number().int().min(0).nullable(),
  roles: legacyRolesSchema.optional(),
  // Omission from an existing edit preserves the locked row's primary role.
  primaryRole: creatorRoleSchema.optional(),
  websiteUrl: z.string().url().refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch { return false; }
  }, "must be an HTTPS URL without credentials").nullable().optional(),
  // Omission from an edit preserves the existing ticket URL; null clears it.
  ticketUrl: z.string().max(2048).url().refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password;
    } catch { return false; }
  }, "must be an HTTPS URL without credentials").nullable().optional(),
  localizations: z.object({ ko: localization, en: localization }),
  themes: z
    .array(
      z.object({
        slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
        nameKo: z.string().trim().min(1).max(100),
        nameEn: z.string().trim().min(1).max(100),
        position: z.number().int().min(0),
      }),
    )
    .max(12),
  socialLinks: z
    .array(
      z.object({
        platform: z.enum(["youtube", "tiktok", "instagram", "chzzk"]),
        url: z.string().url().startsWith("https://"),
        position: z.number().int().min(0),
        active: z.boolean(),
      }),
    )
    .max(4),
});
/** What an operator typed for each platform ("1.2만", "50K", "1,088", "0"; empty = unconfirmed). The text is turned into the stored count, rounding and wording here, never in the browser. Only the platforms listed change. */
export const platformFollowersPayload = z.array(z.object({
  platform: z.enum(FOLLOWER_PLATFORMS),
  text: z.string().max(40),
}).transform((item, context) => {
  const parsed = parseFollowerInput(item.text);
  if (parsed === undefined) {
    context.addIssue({ code: "custom", path: ["text"], message: "not a follower count" });
    return z.NEVER;
  }
  return { platform: item.platform, count: parsed?.count ?? null, digits: parsed?.digits ?? null, sourceText: parsed?.sourceText ?? null };
})).min(1).max(FOLLOWER_PLATFORMS.length).refine((items) => new Set(items.map((item) => item.platform)).size === items.length, "duplicate platform");
/** 영어·한국어 말고 11개 언어의 크리에이터 이름. 빈 값은 그 언어를 지워 영어 이름으로 돌아간다. 한글은 받지 않는다. */
export const displayNamesPayload = z.partialRecord(z.enum(DISPLAY_NAME_LOCALES), z.string().trim().max(120).refine((value) => !hasHangul(value), "Korean letters are not allowed"))
  .refine((names) => Object.keys(names).length >= 1);
const option = z.object({
  position: z.number().int().min(1).max(4),
  labelKo: z.string().trim().min(1).max(500),
  labelEn: z.string().trim().min(1).max(500),
  preserveOriginal: z.boolean(),
  isCorrect: z.boolean(),
  active: z.boolean(),
});
const question = z.object({
  position: z.number().int().min(1),
  hint: z.string().trim().max(1000).optional(),
  promptKo: z.string().trim().min(1).max(1000),
  promptEn: z.string().trim().min(1).max(1000),
  responseKind: z.enum(["choice", "letter"]).default("choice"),
  active: z.boolean(),
  options: z.array(option).max(4),
}).superRefine((value, context) => {
  if (value.responseKind === "choice" &&
      (value.options.length !== 4 || value.options.filter((item) => item.isCorrect).length !== 1)) {
    context.addIssue({ code: "custom", path: ["options"], message: "choice questions require four options and one correct answer" });
  }
  if (value.responseKind === "letter" && value.options.length !== 0) {
    context.addIssue({ code: "custom", path: ["options"], message: "letter questions cannot have options" });
  }
});
export const quizPayload = z.object({
  quizId: uuid.nullable(),
  questions: z.array(question).min(1).max(100),
}).superRefine((value, context) => {
  const active = value.questions.filter((question) => question.active);
  if (active.filter((question) => question.responseKind === "letter").length > 1) {
    context.addIssue({ code: "custom", path: ["questions"], message: "at most one active personal letter is allowed" });
  }
});
export const commandPayload = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("save"),
    celebrityId: uuid.nullable(),
    payload: celebrityPayload,
  }),
  z.object({ action: z.enum(["publish", "unpublish"]), celebrityId: uuid }),
  z.object({ action: z.literal("retry_registration"), celebrityId: uuid }),
  z.object({ action: z.literal("save_platform_followers"), celebrityId: uuid, items: platformFollowersPayload }),
  z.object({ action: z.literal("save_display_names"), celebrityId: uuid, names: displayNamesPayload }),
  z.object({
    action: z.literal("archive"),
    celebrityId: uuid,
    reason: z.string().trim().min(10).max(1000),
  }),
]).superRefine((command, context) => {
  if (command.action === "save" && command.celebrityId === null && command.payload.primaryRole === undefined) {
    context.addIssue({ code: "custom", path: ["payload", "primaryRole"], message: "A primary role is required for a new profile" });
  }
});
export const quizCommandPayload = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), payload: quizPayload }),
  z.object({ action: z.enum(["clone", "publish"]), quizId: uuid }),
]);

type Rpc = Pick<SupabaseClient, "rpc">;
export class CmsError extends Error {
  constructor(
    readonly code: "NOT_FOUND" | "FORBIDDEN" | "INVALID" | "UNAVAILABLE",
    message: string = code,
  ) {
    super(message);
  }
}
const classify = (message: string) =>
  new CmsError(
    message.includes("not found")
      ? "NOT_FOUND"
      : message.includes("authorized") || message.includes("viewer")
        ? "FORBIDDEN"
        : message.includes("requires") ||
            message.includes("duplicate key") ||
            message.includes("invalid") ||
            message.includes("reserved") ||
            message.includes("immutable")
          ? "INVALID"
          : "UNAVAILABLE",
    message,
  );
export class ContentCmsRepository {
  constructor(private readonly db: Rpc) {}
  private async call(name: string, args: Record<string, unknown>) {
    const { data, error } = await this.db.rpc(name, args);
    if (error) throw classify(error.message);
    return data;
  }
  celebrities(actor: AdminSession, id: string | null) {
    return this.call("read_admin_celebrity_cms", {
      p_actor: actor.allowlistId,
      p_celebrity: id,
    });
  }
  saveCelebrity(
    actor: AdminSession,
    correlation: string,
    id: string | null,
    payload: z.infer<typeof celebrityPayload>,
  ) {
    return this.call("save_admin_celebrity", {
      p_actor: actor.allowlistId,
      p_correlation: correlation,
      p_celebrity: id,
      p_payload: payload,
    });
  }
  platformFollowers(actor: AdminSession, id: string | null) {
    return this.call("read_admin_platform_followers", { p_actor: actor.allowlistId, p_celebrity: id });
  }
  savePlatformFollowers(actor: AdminSession, correlation: string, id: string, items: z.output<typeof platformFollowersPayload>) {
    return this.call("save_admin_platform_followers", { p_actor: actor.allowlistId, p_correlation: correlation, p_celebrity: id, p_items: items });
  }
  displayNames(actor: AdminSession, id: string | null) {
    return this.call("read_admin_celebrity_display_names", { p_actor: actor.allowlistId, p_celebrity: id });
  }
  saveDisplayNames(actor: AdminSession, correlation: string, id: string, names: z.output<typeof displayNamesPayload>) {
    return this.call("save_admin_celebrity_display_names", { p_actor: actor.allowlistId, p_correlation: correlation, p_celebrity: id, p_names: names });
  }
  publication(
    actor: AdminSession,
    correlation: string,
    id: string,
    publish: boolean,
  ) {
    return this.call("set_admin_celebrity_publication", {
      p_actor: actor.allowlistId,
      p_correlation: correlation,
      p_celebrity: id,
      p_publish: publish,
    });
  }
  retryRegistration(actor: AdminSession, correlation: string, id: string) {
    return this.call("retry_admin_creator_registration", {
      p_actor: actor.allowlistId,
      p_correlation: correlation,
      p_celebrity: id,
    });
  }
  archive(
    actor: AdminSession,
    correlation: string,
    id: string,
    reason: string,
  ) {
    return this.call("archive_admin_content", {
      p_entity_type: "celebrity",
      p_entity_id: id,
      p_actor_admin_allowlist_id: actor.allowlistId,
      p_reason: reason,
      p_correlation_id: correlation,
    });
  }
  quizzes(actor: AdminSession, celebrityId: string) {
    return this.call("read_admin_quiz_cms_v2", {
      p_actor: actor.allowlistId,
      p_celebrity: celebrityId,
    });
  }
  saveQuiz(
    actor: AdminSession,
    correlation: string,
    celebrityId: string,
    payload: z.infer<typeof quizPayload>,
  ) {
    return this.call("save_admin_quiz_version_v2", {
      p_actor: actor.allowlistId,
      p_correlation: correlation,
      p_celebrity: celebrityId,
      p_quiz: payload.quizId,
      p_questions: payload.questions,
    });
  }
  quizCommand(
    actor: AdminSession,
    correlation: string,
    celebrityId: string,
    action: "clone" | "publish",
    quizId: string,
  ) {
    return this.call(
      action === "clone"
        ? "clone_admin_quiz_version"
        : "publish_admin_quiz_version",
      {
        p_actor: actor.allowlistId,
        p_correlation: correlation,
        p_celebrity: celebrityId,
        p_quiz: quizId,
      },
    );
  }
}
export function createContentCmsRepository(
  config: { url: string | undefined; serviceRoleKey: string | undefined },
  client?: Rpc,
) {
  return new ContentCmsRepository(
    client ??
      createClient(config.url, config.serviceRoleKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      }),
  );
}
