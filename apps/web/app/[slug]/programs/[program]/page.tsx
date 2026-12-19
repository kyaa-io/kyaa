import { notFound } from "next/navigation";
import { parseAppLocale, toContentLocale } from "@/i18n/locales";
import { loadSeoCreator } from "@/server/seo/public-content";
import { WAVE_FANPAGE_SLUG, waveProgramKeySchema } from "@/features/fanpage/domain/wave-programs";
import { WaveProgramPage } from "@/features/fanpage/ui/wave-programs";
import { PD_NOTICE_SLUG } from "@/features/home/domain/pd-shorts-banner";
import { noticeThumbnail } from "@/features/fan-posts/domain/post-thumbnail";
import { createPublicHomeNoticeRepository } from "@/server/home-notice/home-notice-dependencies";

/** The public home notice each program's 안내 row opens (Figma 58:665 ⑤: LIVE Insight → the 나영석 PD video notice). Programs not listed have no 안내 row. */
const PROGRAM_NOTICES: Partial<Record<string, string>> = { "live-insight": PD_NOTICE_SLUG };

export const dynamic = "force-dynamic";
export default async function ProgramPage({ params, searchParams }: { params: Promise<{ slug: string; program: string }>; searchParams: Promise<{ locale?: string }> }) {
  const { slug, program } = await params;
  const parsed = waveProgramKeySchema.safeParse(program);
  if (slug !== WAVE_FANPAGE_SLUG || !parsed.success) notFound();
  const locale = parseAppLocale((await searchParams).locale);
  const creator = await loadSeoCreator(slug, locale);
  if (!creator?.roles.includes("brand")) notFound();
  const noticeSlug = PROGRAM_NOTICES[parsed.data];
  const found = noticeSlug ? await createPublicHomeNoticeRepository().findPublished(toContentLocale(locale), noticeSlug).catch(error => { console.error("wave program notice failed", error); return null; }) : null;
  const notice = found ? { slug: found.slug, title: found.title, publishedAt: found.publishedAt, likeCount: found.likeCount ?? 0, commentCount: found.commentCount ?? 0, thumbnail: noticeThumbnail(found.body) } : null;
  // Public like the meeting home (Figma 58:665 ⑤): the page itself locks the participant space, so no check-in gate wraps it.
  return <WaveProgramPage key={parsed.data} program={parsed.data} locale={locale} notice={notice} />;
}
