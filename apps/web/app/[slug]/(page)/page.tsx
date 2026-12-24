import { redirectTo } from "@/lib/navigation/untyped";
import { WaveAccessBoundary } from "@/features/fanpage/ui/wave-access-boundary";
import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import { readPublicCheerEvent } from "@/server/fanpage/public-cheer-event";
import { toContentLocale } from "@/i18n/locales";
import { parseAppLocale } from "@/i18n/locales";
import { creatorHomeHref, isCreatorHandle } from "@/features/creator/domain/creator-navigation";
import { GROUP_COLLECTIONS_VISIBLE } from "@/features/groups/domain/collection-visibility";
import { creatorPageDescription, creatorPageTitle, publicMetadata, shareOrigin } from "@/seo/metadata";
import { creatorEntityType, profileStructuredData } from "@/seo/structured-data";
import { StructuredDataScript } from "@/seo/structured-data-script";
import { loadSeoCreator, loadSeoRaffles, offersCreatorStructuredData } from "@/server/seo/public-content";
import { resolvePhoto } from "@/features/media/domain/public-image";
import { creatorShareImages, resolveCreatorHeroImage } from "@/components/fan-ui/creator-image-config";
import { creatorRafflesHref } from "@/features/benefit/domain/raffle-navigation";
import { raffleStatus } from "@/features/benefit/domain/raffle";
import { sanitizeAuthIntentId } from "@/components/login-intent";
import { notFound } from "next/navigation";
import type { Route } from "next";
import { CelebrityFanPage, type CelebrityFanTab } from "@/components/celebrity-fan-page";
import { createPublishedContentRepositoryFromEnvironment } from "@/server/content/published-content-repository";
import { parseFanPageTab, resolveBoardSection, resolveBoardSource } from "@/features/fanpage/domain/board-navigation";
import { JJINFAN_SHARE_VALUE, jjinfanShareImagePath } from "@/features/rankings/domain/jjinfan-share";
import { readJjinfanSeed, readSharedJjinfanChallenge } from "@/server/rankings/jjinfan-share";
import { JjinfanSeed } from "@/features/rankings/ui/jjinfan-seed";
import { jjinfanGaugeEnabled } from "@/server/config/feature-flags";
import { readCreatorCommerceSeed } from "@/server/commerce/seed";
import { CreatorCommerceSeed } from "@/features/commerce/ui/use-creator-commerce";
import { opensWaveApply, opensWaveParticipantSpace, waveMeetingRound, WAVE_VOLUNTEER_NOTICE_SLUG } from "@/features/wave-volunteer/domain";
import { volunteerCopy } from "@/features/wave-volunteer/copy";
import { meetingCopy } from "@/features/wave-volunteer/meeting-copy";
import { WaveApply, WaveMeetingHome } from "@/features/wave-volunteer/ui/wave-meeting-home";
import { readVolunteerFormState, readWaveCheckinCount } from "@/server/wave-volunteer/volunteer-route";
import { createClient } from "@/server/data/client";
import { loadServerEnv } from "@/server/config/env";
import { createPublicHomeNoticeRepository } from "@/server/home-notice/home-notice-dependencies";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined> & { locale?: string; share?: string; tab?: string | string[] }> }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  if (!isCreatorHandle(slug)) notFound();
  const locale = toContentLocale(parseAppLocale(query.locale));
  const celebrity = await loadSeoCreator(slug, locale);
  if (!celebrity) notFound();
  if (slug === WAVE_FANPAGE_SLUG) {
    // The participant space (checked-in fan page) and the round 1 meeting home (12/23: a private event, for its participants only) stay out of search and previews.
    // Round 2's home and its sign-up are public; the bare address is the brand home below.
    if (opensWaveParticipantSpace(query) || waveMeetingRound(query) === 1) return { title: `${celebrity.name} | kyaa`, robots: { index: false, follow: false } };
    const round = waveMeetingRound(query);
    if (round) {
      const contentLocale = toContentLocale(locale) === "ko" ? "ko" : "en";
      const copy = volunteerCopy[contentLocale];
      // canonicalUrl keeps only `locale`, so only round 2's home (not its sign-up) points search at the brand address.
      return publicMetadata({ path: creatorHomeHref(slug), locale, title: `${opensWaveApply(query) ? copy.metaTitle : meetingCopy[contentLocale].names[2]} | kyaa`, description: copy.metaDescription, locales: ["ko", "en"], indexable: !opensWaveApply(query) });
    }
  }
  const otherLocale = toContentLocale(locale) === "en" ? "ko" : "en";
  const translated = await loadSeoCreator(slug, otherLocale);
  const fallbackImage = slug === "changha" ? resolveCreatorHeroImage(slug, celebrity.image)?.src ?? celebrity.image.url : celebrity.image.url;
  const heroPhoto = resolvePhoto(celebrity.image.photos, "creator.hero.desktop", fallbackImage, locale);
  const sharePhoto = creatorShareImages[slug];
  const photo = sharePhoto ? { ...heroPhoto, src: sharePhoto } : heroPhoto;
  // A shared 찐팬 100 gauge link (C7) previews the live gauge while the challenge is on; otherwise, or if the read fails, the usual photo.
  const challenge = query.share === JJINFAN_SHARE_VALUE ? await readSharedJjinfanChallenge(slug).catch(() => null) : null;
  // The description names only what this page really has: an upcoming LIVE and gifts a visitor can still enter (open or opening soon; closed and cancelled ones are not). A failed read leaves that part out.
  const [lives, gifts] = challenge ? [null, null] : await Promise.allSettled([
    (async () => createPublishedContentRepositoryFromEnvironment().listPrimaryLives(toContentLocale(locale)))(), loadSeoRaffles(slug, locale)]);
  const description = challenge?.campaign.description || creatorPageDescription({ summary: celebrity.summary, locale: toContentLocale(locale),
    live: lives?.status === "fulfilled" && lives.value.some((live) => live.celebritySlug === slug),
    raffles: gifts?.status === "fulfilled" && gifts.value.raffles.some((raffle) => ["open", "preparing"].includes(raffleStatus(raffle, Date.now()))) });
  return publicMetadata({ path: creatorHomeHref(slug), locale, title: challenge ? `${challenge.campaign.title} · ${celebrity.name} | kyaa` : creatorPageTitle(celebrity.name, toContentLocale(locale)), description,
    image: challenge ? new URL(jjinfanShareImagePath(slug, challenge.count, parseAppLocale(query.locale)), shareOrigin()).href : photo.src, imageAlt: challenge ? challenge.campaign.title : photo.alt ?? celebrity.image.alt,
    indexable: parseFanPageTab(query.tab) !== "calendar",
    locales: translated ? ["ko", "en"] : [toContentLocale(locale)] });
}

export default async function CelebrityPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined> & { locale?: string; tab?: string; month?: string; section?: string; source?: string; news?: string; media?: string; authIntent?: string }> }) {
  const { slug } = await params;
  if (!isCreatorHandle(slug)) notFound();
  const query = await searchParams;
  const { locale: requestedLocale, tab: requestedTab, section: requestedSection, source: requestedSource, news: requestedNews, media: requestedMedia, month: requestedMonth, authIntent: requestedAuthIntent } = query;
  const locale = parseAppLocale(requestedLocale);
  const celebrity = await loadSeoCreator(slug, locale);
  if (!celebrity) notFound();
  // kyaa wave: the bare address is the brand home (a normal brand page with its 모임 section), `round=1|2` a meeting home, `round=2&step=apply` the sign-up.
  // The participant space (tab, section, source, ...) keeps the checked-in fan page below.
  const waveSpace = slug === WAVE_FANPAGE_SLUG && opensWaveParticipantSpace(query);
  const waveRound = slug === WAVE_FANPAGE_SLUG && !waveSpace ? waveMeetingRound(query) : null;
  const waveBrandHome = slug === WAVE_FANPAGE_SLUG && !waveSpace && waveRound === null;
  if (waveRound) {
    const env = loadServerEnv();
    const database = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    if (waveRound === 1) {
      const checkinCount = await readWaveCheckinCount(database).catch(error => { console.error("wave checkin count failed", error); return null; });
      // Round 1 was a private event: only its checked-in participants read its home. WaveMeetingHome is a client component, so for everyone else neither the
      // server HTML nor the page data carries its sections; its photos, notices and comments come from APIs that answer only to participants (server/wave/access.ts).
      return <WaveAccessBoundary locale={locale} stay><WaveMeetingHome locale={locale} round={1} formState="closed" participation={false} checkinCount={checkinCount} socialLinks={celebrity.socialLinks} now={Date.now()} /></WaveAccessBoundary>;
    }
    const [formState, notice] = await Promise.all([
      readVolunteerFormState(database).catch(error => { console.error("wave volunteer form state failed", error); return "soon" as const; }),
      createPublicHomeNoticeRepository().findPublished(toContentLocale(locale), WAVE_VOLUNTEER_NOTICE_SLUG).catch(() => null),
    ]);
    return opensWaveApply(query) ? <WaveApply locale={locale} formState={formState} /> : <WaveMeetingHome locale={locale} round={2} formState={formState} participation={notice !== null} roundTwoNotice={notice ? { title: notice.title, publishedAt: notice.publishedAt, likeCount: notice.likeCount ?? 0, commentCount: notice.commentCount ?? 0 } : null} socialLinks={celebrity.socialLinks} now={Date.now()} />;
  }
  if (requestedTab === "raffles" || requestedTab === "benefits") {
    const authIntent = sanitizeAuthIntentId(requestedAuthIntent);
    redirectTo(`${creatorRafflesHref(slug, locale)}${authIntent ? `&authIntent=${authIntent}` : ""}` as Route);
  }
  if (requestedTab === "collection" && !GROUP_COLLECTIONS_VISIBLE) redirectTo(`${creatorHomeHref(slug)}?locale=${locale}` as Route);
  // 261107-2 leaderboard-raffle-slop: with fan pages on the group layout, the old leaderboard tab has no place in the tab strip (the fan list is `members`, opened from the header's 팬 N).
  // An old link lands on that screen, which carries the 찐팬 100 gauge and the fan list.
  if (requestedTab === "leaderboard" && process.env.KYAA_GROUPS_ENABLED === "true" && slug !== WAVE_FANPAGE_SLUG) redirectTo(`${creatorHomeHref(slug)}?tab=members&locale=${locale}` as Route);
  const initialTab: CelebrityFanTab = waveSpace && requestedTab === "friends" ? "friends" : parseFanPageTab(requestedTab);
  const initialBoardSection = resolveBoardSection(requestedTab, requestedSection);
  const initialBoardSource = resolveBoardSource(requestedTab, requestedSource);
  // The 찐팬 100 gauge's answer is read here too, so the card (or its absence) is in the first paint. A failed read leaves it to the client.
  const [primaryLives, initialCheerEvent, jjinfanSeed, commerceSeed] = waveSpace ? [[], null, undefined, undefined] : await Promise.all([createPublishedContentRepositoryFromEnvironment().listPrimaryLives(toContentLocale(locale)), readPublicCheerEvent(slug, toContentLocale(locale)), readJjinfanSeed(slug), initialTab === "home" ? readCreatorCommerceSeed(slug, toContentLocale(locale)) : undefined]);
  const upcomingLive = primaryLives.find((live) => live.celebritySlug === slug) ?? null;
  const content = <JjinfanSeed slug={slug} value={jjinfanSeed}><CreatorCommerceSeed slug={slug} value={commerceSeed}><CelebrityFanPage groupsEnabled={process.env.KYAA_GROUPS_ENABLED === "true"} celebrity={celebrity} locale={locale} upcomingLive={upcomingLive} initialCheerEvent={initialCheerEvent} initialTab={initialTab} calendarMonth={requestedMonth} initialBoardSection={initialBoardSection} initialBoardSource={initialBoardSource} initialNewsFilter={requestedNews === "artist_post" || requestedNews === "notice" || requestedNews === "chzzk" ? requestedNews : "all"} initialMediaFilter={requestedMedia === "photos" || requestedMedia === "videos" || requestedMedia === "replays" ? requestedMedia : undefined} instagramEnabled={process.env.INSTAGRAM_INTEGRATION_ENABLED === "true"} jjinfanChallengeEnabled={jjinfanGaugeEnabled()} brandHome={waveBrandHome} /></CreatorCommerceSeed></JjinfanSeed>;
  if (waveSpace) return <WaveAccessBoundary locale={locale}>{content}</WaveAccessBoundary>;
  // Same indexing rule as the metadata above: the calendar tab is not offered to search, so it carries no profile data either.
  if (initialTab === "calendar" || !await offersCreatorStructuredData(celebrity)) return content;
  const contentLocale = toContentLocale(locale);
  const profile = profileStructuredData({
    path: creatorHomeHref(slug), locale: contentLocale, name: celebrity.name, summary: celebrity.summary,
    image: resolvePhoto(celebrity.image.photos, "creator.hero.desktop", celebrity.image.url, locale).src,
    type: creatorEntityType(celebrity), links: [...celebrity.socialLinks.map((link) => link.url), celebrity.websiteUrl],
  });
  return <><StructuredDataScript id="byus-creator-structured-data" data={profile} />{content}</>;
}
