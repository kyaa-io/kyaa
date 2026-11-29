import { WaveAccessBoundary } from "@/features/fanpage/ui/wave-access-boundary";
import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import { toContentLocale, parseAppLocale } from "@/i18n/locales";
import { notFound } from "next/navigation";
import { LiveEventScreen } from "@/features/live/ui/live-event-screen";
import { loadSeoLive, loadStructuredDataPerformer } from "@/server/seo/public-content";
import { isEndedRegularLive, isRehearsalPath, publicMetadata } from "@/seo/metadata";
import { resolvePhoto } from "@/features/media/domain/public-image";
import { liveEventStructuredData } from "@/seo/structured-data";
import { StructuredDataScript } from "@/seo/structured-data-script";

export const dynamic = "force-dynamic";
type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = toContentLocale(parseAppLocale(query.locale));
  const data = await loadSeoLive(slug, locale);
  if (!data) notFound();
  if (data.live.celebrity.slug === WAVE_FANPAGE_SLUG) return { title: "Kyaa Wave | kyaa", robots: { index: false, follow: false } };
  const translated = await loadSeoLive(slug, toContentLocale(locale) === "en" ? "ko" : "en");
  const { live } = data;
  const photo = resolvePhoto(live.photos, "event.detail", live.heroImage.url, locale);
  const schedule = new Intl.DateTimeFormat(locale, { calendar: "gregory",
    timeZone: "Asia/Seoul", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: locale === "en",
  }).format(new Date(live.startsAt));
  return publicMetadata({ path: `/live/${slug}`, locale, title: `${live.title} | kyaa`,
    description: `${live.celebrity.name} · ${schedule} KST · ${live.watch.provider}. ${live.description}`,
    image: photo.src, imageAlt: photo.alt ?? live.heroImage.alt,
    locales: translated ? ["ko", "en"] : [toContentLocale(locale)],
    indexable: !isEndedRegularLive({ liveType: live.liveType, startsAt: live.startsAt, endsAt: live.endsAt, replay: live.watch.mode === "replay" }, Date.now()) });
}

function isEndedNow(live: NonNullable<Awaited<ReturnType<typeof loadSeoLive>>>["live"]) {
  return isEndedRegularLive({ liveType: live.liveType, startsAt: live.startsAt, endsAt: live.endsAt, replay: live.watch.mode === "replay" }, Date.now());
}

export default async function LiveEventPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = parseAppLocale(query.locale);
  const data = await loadSeoLive(slug, locale);
  if (!data) notFound();
  if (data.live.celebrity.slug === WAVE_FANPAGE_SLUG) return <WaveAccessBoundary locale={locale}><LiveEventScreen key={`${slug}:${locale}`} slug={slug} locale={locale} /></WaveAccessBoundary>;
  const { live } = data;
  const offered = !isRehearsalPath(`/live/${slug}`) && !isEndedNow(live);
  const performer = offered ? await loadStructuredDataPerformer(live.celebrity.slug, locale) : null;
  return <>
    {performer && <StructuredDataScript id="byus-live-structured-data" data={liveEventStructuredData({
      slug, locale: toContentLocale(locale), title: live.title, description: live.description, startsAt: live.startsAt, endsAt: live.endsAt,
      status: live.effectiveStatus, image: resolvePhoto(live.photos, "event.detail", live.heroImage.url, locale).src,
      performer,
    })} />}
    <LiveEventScreen key={`${slug}:${locale}`} slug={slug} locale={locale} initialData={data} />
  </>;
}
