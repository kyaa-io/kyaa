import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import { WaveRaffles } from "@/features/fanpage/ui/wave-raffles";
import { toContentLocale } from "@/i18n/locales";
import { parseAppLocale } from "@/i18n/locales";
import { notFound } from "next/navigation";
import { loadSeoCreator, loadSeoRaffles } from "@/server/seo/public-content";
import { publicMetadata } from "@/seo/metadata";
import { isRaffleEnded } from "@/features/benefit/domain/raffle";
import { CreatorRafflesScreen } from "@/features/benefit/ui/creator-raffles-screen";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ locale?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = toContentLocale(parseAppLocale(query.locale));
  const celebrity = await loadSeoCreator(slug, locale);
  if (!celebrity) notFound();
  if (slug === WAVE_FANPAGE_SLUG) return { title: "Kyaa Wave | kyaa", robots: { index: false, follow: false } };
  const [translated, { raffles }] = await Promise.all([loadSeoCreator(slug, locale === "ko" ? "en" : "ko"), loadSeoRaffles(slug, locale)]);
  return publicMetadata({ path: `/c/${slug}/raffles`, locale,
    title: `${celebrity.name}${locale === "ko" ? "의 선물" : " Gifts"} | kyaa`, description: celebrity.summary,
    locales: translated ? ["ko", "en"] : [locale], indexable: raffles.some((raffle) => !isRaffleEnded(raffle, Date.now())) });
}

export default async function CreatorRafflesPage({ params, searchParams }: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ locale?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = parseAppLocale(query.locale);
  const celebrity = await loadSeoCreator(slug, locale);
  if (!celebrity) notFound();
  if (slug === WAVE_FANPAGE_SLUG) return <WaveRaffles celebrity={celebrity} locale={locale} />;
  const { raffles } = await loadSeoRaffles(slug, toContentLocale(locale));
  return <CreatorRafflesScreen celebrity={celebrity} locale={locale} raffles={raffles} />;
}
