import "server-only";
import { z } from "zod";
import { AuthError } from "@/features/auth/domain/auth-errors";
import { FanAuthUnavailableError } from "@/server/fan-auth/fan-auth-gate";
import { createFanpageDependencies } from "@/server/fanpage/dependencies";
import type { FanpageDependencies } from "@/server/fanpage/routes";
import { noticeSchema } from "@/features/fan-posts/domain/content";
import { noticeMedia } from "@/features/media/domain/official-media";
import { creatorSlug, cursorSchema, contentLocale } from "@/features/schedules/domain/participation";

const officialCursorSchema = cursorSchema.extend({ pinned: z.boolean() });
function checked<T>(schema: z.ZodType<T>, value: unknown): T { const parsed = schema.safeParse(value); if (!parsed.success) throw new Error("MEDIA_UNAVAILABLE"); return parsed.data; }
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "private, no-store", vary: "Authorization" } });
const STORED_FILE_BUCKET = "fan-content-assets";
const FOUND_TTL_MS = 5 * 60_000, MISSING_TTL_MS = 60_000, STORED_FILE_CACHE_LIMIT = 500;
/**
 * Answers whether a stored photo's bytes exist, by one HEAD per path. A definite answer is kept briefly so a gallery list does not repeat the HEAD on every page view
 * (a missing file is rechecked sooner, so a re-uploaded photo comes back). An outage or timeout counts as present and is not kept: the list never hides a photo
 * because storage was slow.
 */
export function createStoredFileCheck(head: (storagePath: string) => Promise<number>, now: () => number = Date.now) {
  const known = new Map<string, { found: boolean; until: number }>();
  return async (storagePath: string): Promise<boolean> => {
    const cached = known.get(storagePath);
    if (cached && cached.until > now()) return cached.found;
    let status: number;
    try { status = await head(storagePath); } catch { return true; }
    if (status !== 200 && status !== 404) return true;
    const found = status === 200;
    if (known.size >= STORED_FILE_CACHE_LIMIT) known.delete(known.keys().next().value as string);
    known.set(storagePath, { found, until: now() + (found ? FOUND_TTL_MS : MISSING_TTL_MS) });
    return found;
  };
}
async function headStoredPhoto(storagePath: string) {
  const [{ createClient }, { storageObjectResponse }, { loadServerEnv }] = await Promise.all([import("@/server/data/client"), import("@/server/storage/transport"), import("@/server/config/env")]);
  const env = loadServerEnv();
  const database = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  return (await storageObjectResponse({ database, url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_ROLE_KEY }, STORED_FILE_BUCKET, storagePath, { method: "HEAD", signal: AbortSignal.timeout(3_000) })).status;
}
const storedFileExists = createStoredFileCheck(headStoredPhoto);
export function createOfficialMediaHandler(deps: Pick<FanpageDependencies, "authorize" | "rpc"> & { storedFileExists?: (storagePath: string) => Promise<boolean> }) {
  return async (request: Request, slug: string) => {
    try {
      creatorSlug.parse(slug); const url = new URL(request.url), p_locale = contentLocale.parse(url.searchParams.get("locale") ?? "ko"), encoded = url.searchParams.get("cursor");
      if (url.searchParams.getAll("locale").length > 1 || url.searchParams.getAll("cursor").length > 1) throw new SyntaxError();
      const cursor = encoded !== null ? officialCursorSchema.parse(JSON.parse(Buffer.from(z.string().min(1).max(240).regex(/^[A-Za-z0-9_-]+$/).parse(encoded), "base64url").toString("utf8"))) : null;
      const authorization = request.headers.get("authorization"), p_app_user_id = authorization === null ? null : (await deps.authorize(authorization)).appUserId;
      const page = checked(z.object({ notices: z.array(noticeSchema.omit({ body: true })), hasMore: z.boolean() }), await deps.rpc("read_fan_notices", { p_app_user_id, p_slug: slug, p_locale, p_before: cursor?.at ?? null, p_before_id: cursor?.id ?? null, p_limit: 10, p_before_pinned: cursor?.pinned ?? null }));
      // Every detail rechecks current membership and visibility; list authorization alone is insufficient.
      const media = await Promise.all(page.notices.map(async summary => { const raw = await deps.rpc("read_fan_notice", { p_app_user_id, p_slug: slug, p_notice_slug: summary.slug, p_locale }); return raw === null ? [] : noticeMedia(checked(noticeSchema, raw), slug); }));
      // A photo is listed only when the file route would hand it to this reader: the same stored read answers 404 for an attachment that was deleted, never
      // attached to the notice, or hidden from the reader, and a gallery card for it could only show a broken image. A readable row can still have no bytes in
      // the file store (the upload never landed or was lost), which the same route answers with 404 too, so the stored file is checked as well.
      const attached = media.flat();
      const readable = await Promise.all(attached.map(async item => {
        if (item.asset === null) return true;
        const stored = await deps.rpc("read_content_asset", { p_app_user_id, p_asset_id: item.asset.id });
        if (stored === null) return false;
        const storagePath = (stored as { storagePath?: unknown }).storagePath;
        return typeof storagePath !== "string" || !deps.storedFileExists || deps.storedFileExists(storagePath);
      }));
      const items = attached.filter((_, index) => readable[index]);
      const videoHrefs = items.flatMap(item => item.videoSourceHref ? [item.videoSourceHref] : []);
      const covers = videoHrefs.length ? checked(z.record(z.string(), z.string().regex(/^\/api\/public\/notice-media\/[0-9a-f-]{36}\?variant=thumbnail$/)), await deps.rpc("read_public_video_thumbnails", { p_hrefs: videoHrefs })) : {};
      for (const item of items) if (item.videoSourceHref) item.image = covers[item.videoSourceHref] ?? item.image;
      const last = page.notices.at(-1);
      return json({ items, nextCursor: page.hasMore && last ? Buffer.from(JSON.stringify({ at: last.publishedAt, id: last.id, pinned: last.pinned })).toString("base64url") : null });
    } catch (error) {
      if (error instanceof AuthError || error instanceof FanAuthUnavailableError) return json({ error: { code: error.code } }, error.status);
      if (error instanceof SyntaxError || error instanceof z.ZodError) return json({ error: { code: "INVALID_MEDIA_REQUEST" } }, 422);
      return json({ error: { code: "MEDIA_UNAVAILABLE" } }, 503);
    }
  };
}
export async function officialMediaRoute(request: Request, slug: string) { try { return await createOfficialMediaHandler({ ...createFanpageDependencies(), storedFileExists })(request, slug); } catch { return json({ error: { code: "MEDIA_UNAVAILABLE" } }, 503); } }
