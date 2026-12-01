import { APP_LOCALES } from "@/i18n/locales";
import { HQ_COUNTRY, HQ_LOCALITY, HQ_NAME, HQ_REGION } from "./global-headquarters";
import { SITE_URL, canonicalUrl, type SeoLocale } from "./metadata";

export const ORGANIZATION_ID = `${SITE_URL}/#organization`;
const WEBSITE_ID = `${SITE_URL}/#website`;

export type PublicFaq = {
  question: string;
  answer: string;
};

/**
 * Keep the site identity identical on every localized home URL. The
 * Organization is the Korean operator, Sallylab Inc., which the legal pages
 * name as the provider of kyaa; its parentOrganization is the global
 * headquarters KYAA Inc., shown with the same name and region as the site
 * footer. The social URLs are the official channels published in the footer.
 */
export function homeStructuredData() {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": ORGANIZATION_ID,
        name: "Sallylab Inc.",
        url: `${SITE_URL}/`,
        email: "support@kyaa.io",
        logo: `${SITE_URL}/kyaa-app-icon-512.png`,
        parentOrganization: {
          "@type": "Organization",
          name: HQ_NAME,
          address: {
            "@type": "PostalAddress",
            addressLocality: HQ_LOCALITY,
            addressRegion: HQ_REGION,
            addressCountry: HQ_COUNTRY,
          },
        },
        brand: {
          "@type": "Brand",
          name: "kyaa",
          alternateName: ["꺄", "꺄(Kyaa)"], // hangul-ok: 상표 '꺄'(구조화 데이터의 다른 이름)
          url: `${SITE_URL}/`,
        },
        sameAs: [
          "https://www.instagram.com/kyaa_app/",
          "https://x.com/kyaa_app",
          "https://www.threads.com/@kyaa_app",
          "https://t.me/Kyaa_Official",
        ],
      },
      {
        "@type": "WebSite",
        "@id": WEBSITE_ID,
        url: `${SITE_URL}/`,
        name: "kyaa",
        alternateName: ["KYAA", "Kyaa", "꺄", "꺄(Kyaa)"], // hangul-ok: 상표 '꺄'(구조화 데이터의 다른 이름)
        inLanguage: [...APP_LOCALES],
        publisher: { "@id": ORGANIZATION_ID },
      },
    ],
  } as const;
}

export function faqStructuredData(faqs: readonly PublicFaq[]) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: {
        "@type": "Answer",
        text: answer,
      },
    })),
  } as const;
}

const PUBLISHER = {
  "@type": "Organization",
  "@id": ORGANIZATION_ID,
  name: "Sallylab Inc.",
  url: `${SITE_URL}/`,
} as const;

/** Only https addresses the page already shows; anything else is left out of the data. Without a base, only absolute addresses pass. */
function httpsUrl(value: string | null | undefined, base?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, base);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/** Fan pages that are one music group. The published role has no group value, so each entry needs its own evidence:
 * NCHIVE and We;Na are multi-member groups (docs/content/creator-identities.md, docs/content/creator-media-home.md);
 * Ensemble Patchwork's own page introduces it as an early-music ensemble. A new group is added here after the same check. */
const MUSIC_GROUP_SLUGS: ReadonlySet<string> = new Set(["nchive", "wena", "ensemble-patchwork"]);

export type CreatorEntityType = "Person" | "MusicGroup" | "Organization";

export function creatorEntityType(creator: { slug: string; roles: readonly string[] }): CreatorEntityType {
  if (creator.roles.includes("brand")) return "Organization";
  return MUSIC_GROUP_SLUGS.has(creator.slug) ? "MusicGroup" : "Person";
}

export type ProfileStructuredInput = {
  path: string;
  locale: SeoLocale;
  name: string;
  summary: string;
  image?: string;
  type: CreatorEntityType;
  /** The creator's own public channels as shown on the page. They are identity addresses, so no UTM is added. */
  links: readonly (string | null | undefined)[];
};

/** A creator or fan page: one ProfilePage whose main entity is the person, group or brand shown, with the public values only. */
export function profileStructuredData(input: ProfileStructuredInput) {
  const url = canonicalUrl(input.path, input.locale);
  const image = httpsUrl(input.image, SITE_URL);
  const sameAs = [...new Set(input.links.map((link) => httpsUrl(link)).filter((link): link is string => Boolean(link)))];
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url,
    name: `${input.name} | kyaa`,
    inLanguage: input.locale,
    isPartOf: { "@id": WEBSITE_ID },
    mainEntity: {
      "@type": input.type,
      name: input.name,
      ...(input.summary ? { description: input.summary } : {}),
      ...(image ? { image } : {}),
      url,
      ...(sameAs.length ? { sameAs } : {}),
    },
  } as const;
}

export type LiveStructuredInput = {
  slug: string;
  locale: SeoLocale;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  status: "scheduled" | "live" | "ended" | "cancelled";
  image?: string;
  performer: { name: string; slug: string; type: CreatorEntityType };
};

function performerEntity(performer: LiveStructuredInput["performer"], locale: SeoLocale) {
  return { "@type": performer.type, name: performer.name, url: canonicalUrl(`/${encodeURIComponent(performer.slug)}`, locale) } as const;
}

/** A LIVE detail page: an online Event. The place is this page, never the private watch link or a reservation. */
export function liveEventStructuredData(input: LiveStructuredInput) {
  const url = canonicalUrl(`/live/${input.slug}`, input.locale);
  const image = httpsUrl(input.image, SITE_URL);
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: input.title,
    description: input.description,
    url,
    inLanguage: input.locale,
    startDate: input.startsAt,
    ...(input.endsAt ? { endDate: input.endsAt } : {}),
    eventStatus: input.status === "cancelled" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
    location: { "@type": "VirtualLocation", url },
    ...(image ? { image: [image] } : {}),
    performer: performerEntity(input.performer, input.locale),
    organizer: PUBLISHER,
  } as const;
}

export type ConcertStructuredInput = {
  scheduleId: string;
  locale: SeoLocale;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
  cancelled: boolean;
  /** The venue as one line of text, exactly as the schedule page shows it. */
  venue: string;
  performer: LiveStructuredInput["performer"];
};

/** A concert on its schedule page: an Event held at a venue. Google requires name, startDate, location and location.address;
 * the schedule stores the venue as one line, so that line names both the Place and its PostalAddress and no part is guessed.
 * kyaa does not run the concert, so there is no organizer, and there are no ticket offers. A blank venue gives no data. */
export function concertStructuredData(input: ConcertStructuredInput) {
  const venue = input.venue.trim();
  if (!venue) return null;
  const url = canonicalUrl(`/live/calendar/schedules/${input.scheduleId}`, input.locale);
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: input.title,
    ...(input.description ? { description: input.description } : {}),
    url,
    inLanguage: input.locale,
    startDate: input.startsAt,
    endDate: input.endsAt,
    eventStatus: input.cancelled ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", name: venue, address: { "@type": "PostalAddress", name: venue } },
    performer: performerEntity(input.performer, input.locale),
  } as const;
}

export type NoticeStructuredInput = {
  slug: string;
  locale: SeoLocale;
  title: string;
  publishedAt: string;
};

/** A published notice: the title and date as shown, published by the operator. The body is not copied into the data. */
export function noticeStructuredData(input: NoticeStructuredInput) {
  const url = canonicalUrl(`/notices/${input.slug}`, input.locale);
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.title,
    url,
    mainEntityOfPage: url,
    inLanguage: input.locale,
    datePublished: input.publishedAt,
    author: PUBLISHER,
    publisher: PUBLISHER,
  } as const;
}

/** Escape script-breaking characters while preserving valid JSON. */
export function serializeStructuredData(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}
