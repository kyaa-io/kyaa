import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { HomeNoticeDetailScreen, homeNoticePageCopy } from "@/features/home/ui/home-notice-pages";
import { MISSIONBOOK_NOTICE_SLUG } from "@/features/home/domain/missionbook-likes";
import { WAVE_VOLUNTEER_NOTICE_SLUG } from "@/features/wave-volunteer/domain";
import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import { parseAppLocale, toContentLocale } from "@/i18n/locales";
import { contentPageMetadata, isIndexableHomeNotice, isSearchableNoticeCategory, listPageDescription } from "@/seo/metadata";
import { noticeDescription } from "@/seo/notice-description";
import { noticeStructuredData } from "@/seo/structured-data";
import { StructuredDataScript } from "@/seo/structured-data-script";
import { addViewLinkCards, createPublicHomeNoticeRepository } from "@/server/home-notice/home-notice-dependencies";
import { noticeSlugSchema } from "@/server/notice/notice-domain";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ locale?: string | string[]; view?: string }> };

async function load(slug: string, locale: "ko" | "en") {
  return noticeSlugSchema.safeParse(slug).success ? createPublicHomeNoticeRepository().findPublished(locale, slug) : null;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = parseAppLocale(query.locale);
  const notice = await load(slug, toContentLocale(locale)).catch(() => null);
  const title = notice?.title ?? homeNoticePageCopy[locale].title;
  return contentPageMetadata({ path: `/notices/${slug}`, locale, title: `${title} | kyaa`, description: (notice && noticeDescription(notice.body, notice.title)) ?? listPageDescription("notices", locale), indexable: notice != null && isIndexableHomeNotice(slug) && isSearchableNoticeCategory(notice.category) });
}

export default async function HomeNoticeDetailPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = parseAppLocale(query.locale);
  if (slug === MISSIONBOOK_NOTICE_SLUG) redirect(`/guide/dukjil?locale=${locale}`);
  // The kyaa wave round-2 notice carries the likes and comments of the round-2 meeting home; the meeting home's 소식 row opens the notice itself with `view=notice`.
  if (slug === WAVE_VOLUNTEER_NOTICE_SLUG && query.view !== "notice") redirect(`/${WAVE_FANPAGE_SLUG}?round=2&locale=${locale}`);
  const contentLocale = toContentLocale(locale);
  const repository = createPublicHomeNoticeRepository();
  const [notice, recent] = await Promise.all([load(slug, contentLocale), repository.listPublished(contentLocale, { limit: 6 }).catch(() => null)]);
  if (!notice) notFound();
  const [body, others] = await Promise.all([
    // A news notice is about one article: the line that names its publisher is shown as that article's card.
    addViewLinkCards(notice.body, { labelled: notice.category === "news" }),
    repository.withThumbnails(contentLocale, (recent?.items ?? []).filter(item => item.slug !== slug).slice(0, 5)),
  ]);
  return <><FanAppFrame locale={locale} currentPath="/notices" mainId="notice-main">
    <FanContentContainer as="main" id="notice-main" tabIndex={-1}>
      <HomeNoticeDetailScreen locale={locale} notice={{ ...notice, body }} others={others} />
    </FanContentContainer>
  </FanAppFrame>
  {isIndexableHomeNotice(slug) && isSearchableNoticeCategory(notice.category) && <StructuredDataScript id="byus-notice-structured-data" data={noticeStructuredData({ slug, locale: contentLocale, title: notice.title, publishedAt: notice.publishedAt })} />}</>;
}
