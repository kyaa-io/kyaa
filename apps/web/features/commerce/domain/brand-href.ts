import type { AppLocale } from "@/i18n/locales";

export const brandsHref = (slug: string, locale: AppLocale) => `/c/${encodeURIComponent(slug)}/brands?locale=${locale}`;
export const brandHref = (slug: string, brand: string, locale: AppLocale) => `/c/${encodeURIComponent(slug)}/brands/${encodeURIComponent(brand)}?locale=${locale}`;
