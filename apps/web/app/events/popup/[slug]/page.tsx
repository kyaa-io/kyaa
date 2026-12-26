import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { parseAppLocale } from "@/i18n/locales";
import { contentPageMetadata } from "@/seo/metadata";
import { readPopupStampTour } from "@/server/popup-stamp/public-tour";
import { popupStampCodeSchema, popupStampPath } from "@/features/popup-stamp/domain/popup-stamp";
import { PopupStampPage } from "@/features/popup-stamp/ui/popup-stamp-page";
import styles from "@/features/popup-stamp/ui/popup-stamp.module.css";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ locale?: string | string[]; code?: string | string[] }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = parseAppLocale(query.locale);
  const tour = await readPopupStampTour(slug).catch(() => null);
  const title = tour?.title ?? "kyaa";
  return contentPageMetadata({ path: popupStampPath(slug), locale, title: `${title} | kyaa`, description: title });
}

export default async function PopupStampTourPage({ params, searchParams }: Props) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = parseAppLocale(query.locale);
  const tour = await readPopupStampTour(slug);
  if (!tour) notFound();
  const code = popupStampCodeSchema.safeParse(typeof query.code === "string" ? query.code : "");
  const path = popupStampPath(tour.slug);
  return <FanAppFrame locale={locale} currentPath={path} mainId="popup-stamp" className={styles.frame}>
    <FanContentContainer as="main" id="popup-stamp">
      <PopupStampPage initial={tour} locale={locale} initialCode={code.success ? code.data : null} />
    </FanContentContainer>
  </FanAppFrame>;
}
