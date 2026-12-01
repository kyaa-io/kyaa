import "server-only";
import { z } from "zod";
import { AuthError } from "@/features/auth/domain/auth-errors";
import { FanAuthUnavailableError } from "@/server/fan-auth/fan-auth-gate";
import { boundedJson, CertificationBodyError } from "@/server/certification/certification-http";
import type { FanpageDependencies } from "@/server/fanpage/routes";
import { brandClickRequestSchema, brandClickResultSchema, creatorCommerceSchema, youtubeSettingsSchema, type YouTubeLiveResponse } from "@/features/commerce/domain/commerce";
import { creatorSlug, contentLocale } from "@/features/schedules/domain/participation";
import type { YouTubeLiveNow } from "@/server/youtube/youtube-uploads";

export type CommerceDependencies = Pick<FanpageDependencies, "authorize" | "rpc"> & {
  /** The published YouTube channel of a published creator, or null. */
  youtubeChannel(slug: string): Promise<string | null>;
  liveNow(channelUrl: string): Promise<YouTubeLiveNow | null>;
};

const headers = { "cache-control": "private, no-store", vary: "Authorization" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const failure = (code: string, status: number) => json({ error: { code } }, status);

function checked<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Error("COMMERCE_UNAVAILABLE");
  return parsed.data;
}

export function createCommerceHandlers(deps: CommerceDependencies) {
  const run = async (action: () => Promise<Response>) => {
    try { return await action(); } catch (error) {
      if (error instanceof AuthError || error instanceof FanAuthUnavailableError) return failure(error.code, error.status);
      if (error instanceof z.ZodError || error instanceof SyntaxError || error instanceof CertificationBodyError) return failure("INVALID_REQUEST", 400);
      return failure("COMMERCE_UNAVAILABLE", 503);
    }
  };
  // Signed out is a normal visitor here; a bad token is still refused.
  const actor = async (request: Request) => {
    const authorization = request.headers.get("authorization");
    return authorization === null ? null : (await deps.authorize(authorization)).appUserId;
  };
  const settings = async (slug: string) => checked(youtubeSettingsSchema, await deps.rpc("read_creator_commerce_settings", { p_slug: slug }));
  return {
    read: (request: Request, slug: string) => run(async () => {
      const p_slug = creatorSlug.parse(slug);
      const p_locale = contentLocale.parse(new URL(request.url).searchParams.get("locale") ?? "ko");
      return json(checked(creatorCommerceSchema, await deps.rpc("read_creator_commerce", { p_slug, p_locale, p_actor: await actor(request) })));
    }),
    // A refusal of the reward is an answer with points 0, so the link the visitor clicked is never the thing that fails.
    click: (request: Request, slug: string, brand: string) => run(async () => {
      const p_slug = creatorSlug.parse(slug), p_brand = creatorSlug.parse(brand);
      const { linkKey } = brandClickRequestSchema.parse(await boundedJson(request, 1024));
      return json(checked(brandClickResultSchema, await deps.rpc("record_brand_link_click", { p_actor: await actor(request), p_slug, p_brand, p_link: linkKey })));
    }),
    youtubeLive: (_request: Request, slug: string) => run(async () => {
      const parsed = creatorSlug.parse(slug);
      const channel = (await settings(parsed)).youtubeLive ? await deps.youtubeChannel(parsed) : null;
      return json({ live: channel ? await deps.liveNow(channel) : null } satisfies YouTubeLiveResponse);
    }),
  };
}
