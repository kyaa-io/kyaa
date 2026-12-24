import "server-only";
import { createClient } from "@/server/data/client";
import { creatorHomeHref, isCreatorHandle } from "@/features/creator/domain/creator-navigation";
import { isRaffleEnded, raffleListSchema } from "@/features/benefit/domain/raffle";
import { canonicalUrl, isScheduleOnlyLive, isRehearsalPath, isSearchableNoticeCategory, type SeoLocale } from "@/seo/metadata";
import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import { MISSIONBOOK_NOTICE_SLUG } from "@/features/home/domain/missionbook-likes";
import { createHomeNoticeRepository } from "../home-notice/home-notice-repository";
import { createPublicImageRoleReader } from "../media/public-image-reader";
import { readUnlistedCreatorSlugs } from "../content/published-content-repository";

/** `lastModified` is the page's own change time from the database, kept out of `content` so that a field only the sitemap reads
 * never changes the fingerprint that announces a page as changed. Pages with no change time in the database leave it out. */
export type IndexablePage = { path: string; locale: SeoLocale; lastModified?: string };
export type PublicationPage = IndexablePage & { content: unknown };

type QueryResult = { data: unknown; error: unknown; count?: number | null };
interface PublicQuery {
  range(start: number, end: number): PromiseLike<QueryResult>;
}

// Advance by received rows as PostgREST's row cap may be smaller than our page size.
async function readAll<T>(query: () => PublicQuery, name: string): Promise<T[]> {
  const rows: T[] = [];
  let expectedCount: number | undefined;
  for (;;) {
    const { data, error, count } = await query().range(rows.length, rows.length + 499);
    if (error || !Array.isArray(data) || typeof count !== "number" || !Number.isSafeInteger(count) || count < 0) throw new Error(`Sitemap ${name} query failed`);
    expectedCount ??= count;
    if (count !== expectedCount || rows.length + data.length > count || (!data.length && rows.length < count)) throw new Error(`Sitemap ${name} query incomplete`);
    rows.push(...data as T[]);
    if (rows.length === count) return rows;
  }
}

type Creator = { slug: string; locale: "ko" | "en" } & Record<string, unknown>;
type ActiveCreator = { slug: string; updated_at?: string | null; celebrity_localizations?: { locale: string; updated_at?: string | null }[] | null };
type Parent = { slug: string; status: string; archived_at: string | null; [key: string]: unknown };
type Live = { updated_at?: string | null; id: string; slug: string; live_type: string; brand_id: string | null; starts_at: string; ends_at: string | null; replay_published: boolean | null; replay_url: string | null; celebrities: Parent | Parent[]; brands: Parent | Parent[] | null } & Record<string, unknown>;
type Benefit = { id: string; updated_at?: string | null; benefit_localizations: unknown[] } & Record<string, unknown>;
/** The latest of the given times as an ISO string, or undefined when none is a date. */
function latest(...values: (string | null | undefined)[]): string | undefined {
  const times = values.map(value => value ? Date.parse(value) : Number.NaN).filter(Number.isFinite);
  return times.length ? new Date(Math.max(...times)).toISOString() : undefined;
}
const withModified = (lastModified: string | undefined) => lastModified ? { lastModified } : {};
function first<T>(value: T | T[] | null): T | null { return Array.isArray(value) ? value[0] ?? null : value; }

/** One complete, fail-closed public projection for discovery and change notifications. */
export async function loadPublicationContent(): Promise<PublicationPage[]> {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if ((!url || !key) && (!process.env.POSTGREST_URL || !process.env.POSTGREST_SERVICE_TOKEN)) throw new Error("Sitemap content is not configured");
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  // Unlisted creator pages stay reachable by link but are not advertised for discovery, as in the directory.
  const [activeCreators, unlisted, overrides, previews] = await Promise.all([
    readAll<ActiveCreator>(() => client.from("celebrities").select("slug,updated_at,celebrity_localizations(locale,updated_at)", { count: "exact" }).eq("status", "published").is("archived_at", null).order("slug"), "creator"),
    readUnlistedCreatorSlugs(client),
    readAll<{ live_event_id: string } & Record<string, unknown>>(() => client.from("live_status_overrides")
      .select("id,live_event_id,effective_status,effective_from,effective_until,created_at,live_events!inner(publication_status,archived_at)", { count: "exact" })
      .eq("live_events.publication_status", "published").is("live_events.archived_at", null).order("id"), "LIVE override"),
    readAll<{ live_event_id: string } & Record<string, unknown>>(() => client.from("live_event_previews")
      .select("live_event_id,kind,duration_ms,square_video_url,square_poster_url,landscape_video_url,landscape_poster_url,live_events!inner(publication_status,archived_at)", { count: "exact" })
      .eq("publication_status", "published").is("archived_at", null)
      .eq("live_events.publication_status", "published").is("live_events.archived_at", null).order("live_event_id"), "LIVE preview"),
  ]);
  const active = new Set(activeCreators.map(row => row.slug).filter(slug => !unlisted.has(slug)));
  const creatorRecords = new Map(activeCreators.map(row => [row.slug, row]));
  const images = createPublicImageRoleReader({ url, serviceRoleKey: key }, client);
  const notices = createHomeNoticeRepository({ url, serviceRoleKey: key }, client);
  const now = Date.now();
  const locales = await Promise.all((["ko", "en"] as const).map(async locale => {
    const [creatorRows, liveRows, benefits] = await Promise.all([
      readAll<Creator>(() => client.from("published_celebrities")
        .select("slug,locale,name,summary,image_url,image_alt,image_position,themes,social_links,display_order,primary_role,website_url,ticket_url", { count: "exact" })
        .eq("locale", locale).order("slug"), "creator"),
      readAll<Live>(() => client.from("live_events")
        .select("id,slug,updated_at,live_type,brand_id,content_status,starts_at,ends_at,reservation_opens_at,reservation_closes_at,live_provider,external_live_url,youtube_url,approved_hero_url,replay_provider,replay_url,replay_published,live_event_localizations!inner(locale,title,summary,hero_alt),celebrities!inner(slug,status,archived_at,image_url,image_position,celebrity_localizations!inner(locale,name)),brands(slug,status,archived_at,logo_url,website_url,brand_localizations!inner(locale,name,description))", { count: "exact" })
        .eq("publication_status", "published").is("archived_at", null)
        .eq("live_event_localizations.locale", locale)
        .eq("celebrities.status", "published").is("celebrities.archived_at", null).eq("celebrities.celebrity_localizations.locale", locale)
        .eq("brands.status", "published").is("brands.archived_at", null).eq("brands.brand_localizations.locale", locale)
        .order("slug"), "LIVE"),
      readAll<Benefit>(() => client.from("benefits")
        .select("id,slug,updated_at,claim_opens_at,claim_closes_at,minimum_score,minimum_level,required_stamp_type,required_activity_type,delivery_type,allocation_mode,benefit_localizations!inner(locale,title,summary,eligibility_label,delivery_label),celebrities!inner(slug,status,archived_at)", { count: "exact" })
        .eq("publication_status", "published").is("archived_at", null)
        .eq("celebrities.status", "published").is("celebrities.archived_at", null)
        .eq("benefit_localizations.locale", locale).order("id"), "benefit"),
    ]);
    // The check-in-only event page shows everyone else a sign-in notice, so it is not a search result.
    const creators = creatorRows.filter(row => active.has(row.slug) && row.slug !== WAVE_FANPAGE_SLUG && isCreatorHandle(row.slug) && !isRehearsalPath(creatorHomeHref(row.slug)));
    const lives = liveRows.filter(row => {
      const brand = first(row.brands);
      return !isRehearsalPath(`/live/${row.slug}`) && first(row.celebrities)?.slug !== WAVE_FANPAGE_SLUG
        && !isScheduleOnlyLive({ liveType: row.live_type, startsAt: row.starts_at, endsAt: row.ends_at, replay: row.replay_published === true && row.replay_url !== null }, now)
        && ((row.live_type === "recurring" && row.brand_id === null) || (brand != null && brand.status === "published" && brand.archived_at === null));
    });
    const [creatorPhotos, livePhotos] = await Promise.all([
      images.readCelebrityPhotoSetsBySlug(creators.map(row => row.slug)),
      images.readLivePhotoSetsBySlug(lives.map(row => row.slug)),
    ]);
    const liveModified = new Map(lives.map(live => [live.slug, live.updated_at]));
    const publicLives = lives.map(({ updated_at: _modified, ...live }) => ({ ...live, photos: livePhotos[live.slug] ?? null, overrides: overrides.filter(row => row.live_event_id === live.id), previews: previews.filter(row => row.live_event_id === live.id) }));
    const benefitModified = new Map(benefits.map(row => [row.id, row.updated_at]));
    const benefitById = new Map(benefits.map(({ updated_at: _modified, ...row }) => [row.id, row]));
    const pages: PublicationPage[] = [];
    // The public RPC owns teaser/fallback/parent visibility and public policy bodies.
    // A fixed clock prevents status transitions alone from changing the fingerprint.
    for (const creator of creators) {
      const { data, error } = await client.rpc("get_public_raffles", { p_celebrity_slug: creator.slug, p_locale: locale, p_now: "2000-01-01T00:00:00.000Z" });
      if (error) throw new Error("Sitemap raffle query failed");
      const listed = raffleListSchema.parse(data).raffles;
      const raffles = listed.map(({ status, ...raffle }) => ({ ...raffle, cancelled: status === "cancelled" }));
      const parent = { ...creator, photos: creatorPhotos[creator.slug] ?? null };
      const catalog = { parent, raffles };
      const record = creatorRecords.get(creator.slug);
      const fanPageModified = latest(record?.updated_at, record?.celebrity_localizations?.find(row => row.locale === locale)?.updated_at);
      pages.push({ path: creatorHomeHref(creator.slug), locale, ...withModified(fanPageModified), content: { ...catalog, lives: publicLives.filter(row => first(row.celebrities)?.slug === creator.slug) } });
      // Gifts whose entry period is over stay reachable by link but are not offered to search (as an ended regular LIVE).
      // The page content above keeps every gift: the fixed clock must not let an ending alone change a fingerprint.
      const ended = new Set(listed.filter(raffle => isRaffleEnded(raffle, now)).map(raffle => raffle.id));
      const open = raffles.filter(raffle => !ended.has(raffle.id));
      // A gift list with no gift still open for entry is a thin page. It changes whenever one of its gifts does.
      const listModified = latest(...raffles.map(raffle => raffle.benefitId ? benefitModified.get(raffle.benefitId) : undefined));
      if (open.length) pages.push({ path: `/c/${creator.slug}/raffles`, locale, ...withModified(listModified), content: catalog });
      for (const raffle of open) {
        const benefit = raffle.benefitId ? benefitById.get(raffle.benefitId) : null;
        // The RPC pairs published campaigns with published benefits, and teasers
        // with draft benefits; only the former can pass the public detail read.
        if (!benefit) continue;
        pages.push({ path: `/c/${creator.slug}/raffles/${benefit.id}`, locale, ...withModified(latest(benefitModified.get(benefit.id))), content: { ...catalog, benefit } });
      }
    }
    for (const live of publicLives) pages.push({ path: `/live/${live.slug}`, locale, ...withModified(latest(liveModified.get(live.slug))), content: live });
    const noticeModified = await notices.listPublishedModified(locale);
    const seenCursors = new Set<string>();
    for (let cursor: string | null = null;;) {
      const page = await notices.listPublished(locale, { limit: 20, cursor });
      // The mission book notice opens the X event page instead of a page of its own; release notes are not search pages.
      for (const notice of page.items) if (notice.slug !== MISSIONBOOK_NOTICE_SLUG && isSearchableNoticeCategory(notice.category)) pages.push({ path: `/notices/${notice.slug}`, locale, ...withModified(latest(noticeModified.get(notice.slug))), content: notice });
      cursor = page.nextCursor;
      if (!cursor) break;
      if (seenCursors.has(cursor)) throw new Error("Sitemap notice query repeated");
      seenCursors.add(cursor);
    }
    return pages;
  }));
  return locales.flat();
}

export async function loadSitemapContent(): Promise<IndexablePage[]> {
  return (await loadPublicationContent()).map(({ path, locale, lastModified }) => ({ path, locale, ...withModified(lastModified) }));
}

export function publicationContentByUrl(pages: readonly PublicationPage[]): Map<string, unknown> {
  return new Map(pages.map(page => [canonicalUrl(page.path, page.locale), page.content]));
}
