import { createFanpageDependencies } from "@/server/fanpage/dependencies";
import { contentFailure } from "@/server/fan-posts/routes";
import { z } from "zod";
import { loadServerEnv } from "@/server/config/env";
import { createHomeBannerRepository } from "@/server/content/home-banner-repository";
import { publicContentCacheHeaders } from "@/server/cache/public-content-cache";
import { APP_LOCALES } from "@/i18n/locales";
import { publicResponseKey } from "@/server/cache/shared-public-response";
import { sharedBannerSlotAnswers } from "@/server/home/home-public-reads";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const query = z.object({ area: z.enum(["home", "fanpage", "dukjil", "member-event", "chemi-promo"]), locale: z.enum(APP_LOCALES).default("ko") }).strict();

/** Published slot banners of one area, one per slot. Public and cached like the other published content; an admin save clears the cache. */
export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const parsed = query.safeParse(Object.fromEntries(params));
  if (!parsed.success || [...params.keys()].some(key => params.getAll(key).length > 1)) return Response.json({ error: "INVALID_REQUEST" }, { status: 400, headers: { "cache-control": "no-store" } });
  const memberOnly = parsed.data.area === "member-event";
  if (memberOnly) {
    try {
      await createFanpageDependencies().authorize(request.headers.get("authorization"));
    } catch (error) {
      return contentFailure(error);
    }
  }
  // The slots are the same for every reader of an area (a member-event reader is checked above), so one task reads them once per 30 s.
  return sharedBannerSlotAnswers.read(publicResponseKey(request), async () => {
    try {
      const environment = loadServerEnv();
      const slots = await createHomeBannerRepository({ url: environment.SUPABASE_URL, serviceRoleKey: environment.SUPABASE_SERVICE_ROLE_KEY }).listSlots(parsed.data.locale === "ko" ? "ko" : "en", parsed.data.area);
      return Response.json({ slots }, { headers: memberOnly || parsed.data.area === "chemi-promo" ? { "cache-control": "private, no-store", vary: "Authorization" } : publicContentCacheHeaders() });
    } catch {
      return Response.json({ error: "BANNER_SLOTS_UNAVAILABLE" }, { status: 503, headers: { "cache-control": "no-store" } });
    }
  });
}
