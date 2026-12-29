import type { AppLocale } from "@/i18n/locales";
import { mapPlaceQuery, type MapPlace } from "@/components/fan-ui/map-app-sheet";

/** Google's own language codes for the two Chinese scripts; every other app locale is already one. */
const googleLanguage: Partial<Record<AppLocale, string>> = { "zh-Hans": "zh-CN", "zh-Hant": "zh-TW" };

/** Google Maps' embed page for a place, which needs no API key: the exact spot when it is stored, otherwise a search for its name and address. */
export function googleMapEmbedSrc(place: MapPlace, locale: AppLocale): string {
  const spot = place.lat != null && place.lng != null ? `${place.lat},${place.lng}` : mapPlaceQuery(place);
  return `https://www.google.com/maps?q=${encodeURIComponent(spot)}&hl=${googleLanguage[locale] ?? locale}&output=embed`;
}
