import type { Metadata } from "next";
import { officialRules } from "@/app/s/raffle/rules/copy";
import { rulesTitle } from "@/app/s/raffle/rules/titles";
import { rafflePolicySchema, signupEvent } from "@/features/benefit/domain/signup-event";
import { signupRaffleText } from "@/i18n/catalogs/signup-raffle";
import { raffleLongformText } from "@/i18n/catalogs/signup-raffle-longform";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { CONTENT_SEO_LOCALES, NO_INDEX, SITE_URL, canonicalUrl, isSearchableRaffleAddress, languageAlternates } from "./metadata";
import { ORGANIZATION_ID } from "./structured-data";

/** The raffle page is long-form copy in Korean and English only, so search gets those two addresses. */
export const RAFFLE_SITEMAP_PAGES = CONTENT_SEO_LOCALES.map((locale) => ({ path: signupEvent.href, locale }));

const policy = () => rafflePolicySchema.parse({});
export const raffleEnded = (now: number) => now > Date.parse(policy().closesAt);

/** The same line the share card shows; after the deadline it says the raffle has ended. */
export function raffleDescription(locale: AppLocale, now: number): string {
  const state = raffleEnded(now) ? raffleLongformText(locale, "ended") : signupRaffleText(locale, "deadline");
  return `US$400 · ${signupRaffleText(locale, "winners")} · ${state}`;
}

/** Canonical and language links go only on the address without tags. A shared link keeps its campaign tags,
 * because a share crawler follows the canonical address when one is named. */
export function raffleSearchMetadata(query: Readonly<Record<string, unknown>>, locale: AppLocale): Pick<Metadata, "robots" | "alternates"> {
  const names = Object.keys(query);
  if (!isSearchableRaffleAddress(signupEvent.href, { has: (name) => names.includes(name) })) return { robots: NO_INDEX };
  return {
    robots: { index: true, follow: true, "max-image-preview": "large" },
    ...(names.every((name) => name === "locale") ? { alternates: {
      canonical: canonicalUrl(signupEvent.href, toContentLocale(locale)),
      languages: languageAlternates(signupEvent.href, CONTENT_SEO_LOCALES),
    } } : {}),
  };
}

/** A WebPage, not an Event: Google asks sites not to mark promotions as events and does not show online-only ones.
 * Every value repeats text the page shows. */
export function raffleStructuredData(locale: AppLocale, now: number) {
  const { startsAt, closesAt } = policy();
  // The Korean and English pages show the entry period above the official rules; the other languages carry it inside them.
  const period = locale === "ko" || locale === "en" ? [raffleLongformText(locale, "notice1")] : [];
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    url: canonicalUrl(signupEvent.href, toContentLocale(locale)),
    name: `${signupRaffleText(locale, "title")} · ${rulesTitle[locale]}`,
    description: raffleDescription(locale, now),
    inLanguage: locale,
    temporalCoverage: `${startsAt.slice(0, 10)}/${closesAt}`,
    publisher: { "@type": "Organization", "@id": ORGANIZATION_ID, name: "Sallylab Inc.", url: `${SITE_URL}/` },
    text: [...period, ...officialRules[locale]].join("\n"),
    mainEntity: {
      "@type": "ItemList",
      name: raffleLongformText(locale, "prizes"),
      itemListElement: signupEvent.prizes.map(({ usd, quantity }, index) => ({
        "@type": "ListItem", position: index + 1, name: `US$${usd} × ${quantity}`,
      })),
    },
  } as const;
}

/** The llms.txt "Current events" section, in the official English wording. Empty once entries close. */
export function raffleLlmsSection(now: number): string {
  if (raffleEnded(now)) return "";
  const [host, eligibility, prizes, draw] = officialRules.en;
  return `## Current events

- [${signupRaffleText("en", "title")}](${canonicalUrl(signupEvent.href, "en")}): ${host} Prizes: ${prizes}. ${raffleLongformText("en", "notice1")}. ${eligibility} ${draw} Official address: ${SITE_URL}${signupEvent.href}

`;
}
