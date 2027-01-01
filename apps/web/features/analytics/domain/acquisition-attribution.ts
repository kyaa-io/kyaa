import { creatorSlugFromHomePath } from "@/features/creator/domain/creator-navigation";
import { signupSourceFields } from "./signup-source";
import { z } from "zod";

export const acquisitionChannelSchema = z.enum([
  "community",
  "kol",
  "direct",
  "search",
  "social",
  "email",
  "paid",
  "referral",
  "ai",
  "internal",
]);
export type AcquisitionChannel = z.infer<typeof acquisitionChannelSchema>;

export const acquisitionLandingSchema = z.enum([
  "home",
  "creator_directory",
  "creator",
  "live_directory",
  "live",
  "benefit",
  "fan_guide",
  "other",
]);
export type AcquisitionLanding = z.infer<typeof acquisitionLandingSchema>;

export const acquisitionTouchSchema = z.object({
  channel: acquisitionChannelSchema,
  landing: acquisitionLandingSchema,
  kol: z.string().regex(/^[a-z0-9_]{1,15}$/).optional(),
  signupSource: signupSourceFields.optional(),
  anonymousRecorded: z.boolean(),
  identifiedRecorded: z.boolean(),
  eventNonce: z.uuid(),
  occurredAt: z.iso.datetime({ offset: true }),
}).strict();
export type AcquisitionTouch = z.infer<typeof acquisitionTouchSchema>;

const SEARCH_HOSTS = new Set([
  "google.com",
  "www.google.com",
  "google.co.kr",
  "www.google.co.kr",
  "bing.com",
  "www.bing.com",
  "search.naver.com",
  "search.daum.net",
]);
/** Answer engines that send readers to a source link. Matched on the referring host or on the `utm_source` they add themselves
 * (ChatGPT adds `utm_source=chatgpt.com`), so a visit that lost its referrer is still counted. Exact hosts only: no wildcard. */
const AI_ANSWER_HOSTS = new Set([
  "chatgpt.com",
  "chat.openai.com",
  "perplexity.ai",
  "www.perplexity.ai",
  "claude.ai",
  "gemini.google.com",
  "copilot.microsoft.com",
  "grok.com",
  "meta.ai",
  "www.meta.ai",
  "chat.deepseek.com",
  "chat.mistral.ai",
]);
const AI_UTM_SOURCES = new Set([...AI_ANSWER_HOSTS, "openai", "chatgpt", "perplexity", "claude", "gemini", "copilot"]);

export function isAiAnswerHost(hostname: string): boolean {
  return AI_ANSWER_HOSTS.has(normalizedHostname(hostname));
}

const SOCIAL_HOSTS = new Set([
  "instagram.com",
  "www.instagram.com",
  "l.instagram.com",
  "tiktok.com",
  "www.tiktok.com",
  "youtube.com",
  "www.youtube.com",
  "youtu.be",
  "x.com",
  "www.x.com",
  "twitter.com",
  "www.twitter.com",
  "facebook.com",
  "www.facebook.com",
]);

function normalizedHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, "");
}

export function acquisitionLanding(pathname: string): AcquisitionLanding | null {
  if (pathname === "/") return "home";
  if (/^\/s\/raffle(?:\/rules)?\/?$/.test(pathname)) return "benefit";
  if (pathname === "/celebrities") return "creator_directory";
  if (creatorSlugFromHomePath(pathname) !== null) return "creator";
  if (pathname === "/live") return "live_directory";
  if (/^\/live\/[^/]+\/?$/.test(pathname)) return "live";
  if (/^\/benefits\/[^/]+\/?$/.test(pathname) || /^\/c\/[^/]+\/raffles(?:\/[^/]+)?\/?$/.test(pathname)) return "benefit";
  if (/^\/guide\/?$/.test(pathname) || /^\/pages\/(?:elina-fan-guide|ifew-fan-guide|us-fanmeetings)\/?$/.test(pathname)) return "fan_guide";
  return null;
}

/** Staff tools and pass-through addresses: a visitor does not arrive there from outside. */
export const NOT_AN_ENTRY = /^\/(?:api|go|i|t|o|admin|operator|creator|connect|open-app|callback)(?:\/|$)/;

/** Every other page is a way in, so no new screen can drop a visitor's first visit. Use this for acquisition only;
 * acquisitionLanding also names screens for page-view counting, where an unlisted page has its own kinds. */
export function entryLanding(pathname: string): AcquisitionLanding | null {
  return acquisitionLanding(pathname) ?? (NOT_AN_ENTRY.test(pathname) ? null : "other");
}

function channelFromMedium(medium: string | null): AcquisitionChannel | null {
  switch (medium?.trim().toLowerCase()) {
    case "community": return "community";
    case "kol": return "kol";
    case "cpc":
    case "ppc":
    case "paid":
    case "paid_search":
    case "paid_social":
      return "paid";
    case "social":
    case "social_network":
    case "social_media":
      return "social";
    case "email":
      return "email";
    case "organic":
      return "search";
    case "referral":
      return "referral";
    default:
      return null;
  }
}

export function classifyAcquisitionChannel(input: {
  searchParams: Pick<URLSearchParams, "get" | "has">;
  referrer: string;
  siteOrigin: string;
}): AcquisitionChannel {
  const medium = channelFromMedium(input.searchParams.get("utm_medium"));
  if (medium) return medium;
  if (["gclid", "msclkid", "twclid"].some((key) => input.searchParams.has(key))) return "paid";
  if (input.searchParams.has("fbclid") || input.searchParams.has("ttclid")) return "social";
  if (AI_UTM_SOURCES.has(input.searchParams.get("utm_source")?.trim().toLowerCase() ?? "")) return "ai";
  if (!input.referrer) return "direct";

  try {
    const referrer = new URL(input.referrer);
    const site = new URL(input.siteOrigin);
    const hostname = normalizedHostname(referrer.hostname);
    if (hostname === normalizedHostname(site.hostname)) return "internal";
    if (AI_ANSWER_HOSTS.has(hostname)) return "ai";
    if (SEARCH_HOSTS.has(hostname)) return "search";
    if (SOCIAL_HOSTS.has(hostname)) return "social";
    return "referral";
  } catch {
    return "direct";
  }
}

/** sessionStorage: this tab's first touch, and the mark that the tab's entry was already evaluated. */
export const ACQUISITION_TOUCH_STORAGE_KEY = "byus.acquisition.session.v1";
export const ACQUISITION_ENTRY_EVALUATED_KEY = "byus.acquisition.entry-evaluated.v1";

export function readStoredAcquisitionTouch(value: string | null): AcquisitionTouch | null {
  if (!value) return null;
  try {
    const parsed = acquisitionTouchSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
