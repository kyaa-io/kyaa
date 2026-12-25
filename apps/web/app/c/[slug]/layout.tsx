import type { ReactNode } from "react";
import { headers } from "next/headers";
import { notFound, unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { isCreatorHandle } from "@/features/creator/domain/creator-navigation";
import { chzzkChannelId } from "@/features/fanpage/domain/chzzk-posts";
import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import { WaveRouteBoundary } from "@/features/fanpage/ui/wave-access-boundary";
import { parseAppLocale, toContentLocale } from "@/i18n/locales";
import { requestPathSegments } from "@/server/seo/request-path";
import { readChzzkPostOnce } from "@/server/chzzk/read-post-once";
import { loadSeoCreator, loadSeoRaffles } from "@/server/seo/public-content";
import { loadBrandPage } from "./brands/load-brand-page";

const CHZZK_POST_ID = /^[1-9]\d{0,14}$/;
/** How long the first byte waits for CHZZK to say whether a post exists; after that the page, inside the loading screen, finds out. */
const CHZZK_LOOKUP_LIMIT_MS = 1_500;

/** The post; null when CHZZK says there is none; undefined when CHZZK could not be asked (outage or too slow). */
async function lookupChzzkPost(postId: string, channelId: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<undefined>((resolve) => { timer = setTimeout(resolve, CHZZK_LOOKUP_LIMIT_MS, undefined); });
  try { return await Promise.race([readChzzkPostOnce(postId, channelId).catch(() => undefined), tooSlow]); } finally { clearTimeout(timer); }
}

/**
 * loading.tsx puts every page below this segment in a Suspense boundary, and a notFound() thrown inside it comes after the first
 * bytes, so an address that names no creator (or no raffle, post or update of one) would answer 200. This layout sits above that
 * boundary: the same reads the pages do (one per request, React.cache) happen before anything is sent.
 */
async function requireExistingTarget(slug: string) {
  if (!isCreatorHandle(slug)) notFound();
  const locale = parseAppLocale((await headers()).get("x-byus-locale"));
  // A failed read is the page's to report, not a 404.
  const creator = await loadSeoCreator(slug, locale).catch(() => undefined);
  if (creator === null) notFound();
  const [, , section, id, postId] = await requestPathSegments();
  if (section === "raffles" && id) {
    const catalog = await loadSeoRaffles(slug, toContentLocale(locale)).catch(() => undefined);
    if (catalog && !catalog.raffles.some((raffle) => raffle.benefitId === id)) notFound();
  }
  if (section === "community" && id && !z.uuid().safeParse(id).success) notFound();
  if (section === "updates" && id === "chzzk" && postId !== undefined) {
    if (!CHZZK_POST_ID.test(postId)) notFound();
    const channelId = creator && chzzkChannelId(creator.socialLinks);
    if (creator && !channelId) notFound();
    // The wave fan page reads its post in the browser, so there is nothing to look up here. An outage or a slow CHZZK is the page's to report.
    if (channelId && slug !== WAVE_FANPAGE_SLUG && (await lookupChzzkPost(postId, channelId)) === null) notFound();
  }
  if (section === "brands") {
    // loadBrandPage ends in notFound() itself for a creator without brands; any other failure is the page's to report.
    const page = await loadBrandPage(slug, locale).catch((error: unknown) => { unstable_rethrow(error); return undefined; });
    if (id && page?.commerce && !page.commerce.brands.some((brand) => brand.slug === id)) notFound();
  }
}

export default async function CreatorLayout({ params, children }: { params: Promise<{ slug: string }>; children: ReactNode }) {
  const { slug } = await params;
  await requireExistingTarget(slug);
  return <WaveRouteBoundary slug={slug}>{children}</WaveRouteBoundary>;
}
