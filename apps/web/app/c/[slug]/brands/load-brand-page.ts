import { cache } from "react";
import { notFound } from "next/navigation";
import { parseAppLocale, toContentLocale, type AppLocale } from "@/i18n/locales";
import { loadSeoCreator } from "@/server/seo/public-content";
import { readCreatorCommerceSeed } from "@/server/commerce/seed";

/** The brand pages exist only for a published creator who has brands. */
export const loadBrandPage = cache(async (slug: string, requested: string | undefined) => {
  const locale: AppLocale = parseAppLocale(requested);
  const [celebrity, commerce] = await Promise.all([loadSeoCreator(slug, locale), readCreatorCommerceSeed(slug, toContentLocale(locale))]);
  if (!celebrity || (commerce && !commerce.brands.length)) notFound();
  return { locale, celebrity, commerce };
});
