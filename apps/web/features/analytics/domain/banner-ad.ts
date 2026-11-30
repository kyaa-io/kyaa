import { PD_SHORTS_BANNER_ID } from "../../home/domain/pd-shorts-banner";

/**
 * Ad measurement identity. Every element with `data-ad-banner` is measured: there is no allow list of banner ids.
 * The map below only keeps the advertiser name of banners that already have report history; a new banner takes its
 * advertiser name from the host it links to. (2026-11-29: a banner added to a hand-kept list here but not to the
 * database list lost every view and every click without an error.)
 */
const namedAdvertisers = new Map([
  [PD_SHORTS_BANNER_ID, "kyaa"],
  ["4d095adc-f28d-48d7-96de-14482080363e", "localvibe"],
  ["05cc6f49-d624-4cdb-ad65-475194d4af80", "beepio"],
  ["a002b205-c7ff-4bc9-b067-fb8d69e81be2", "beepio"],
  ["51a0830e-406e-4fb6-9895-0bb84d70b9d1", "chillsa"],
  ["586383c4-bcb2-4910-bd33-d9e558c93a21", "chillsa"],
]);

/** The same shapes the database constraint `fan_ad_properties` accepts. */
export const AD_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const AD_ADVERTISER_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const AD_SLOT_PATTERN = /^[a-z0-9]+(?:_[a-z0-9]+)*$/;
export const AD_NAME_MAX = 40;

const OWN_HOST = /(?:^|\.)(?:byus\.kr|kyaa\.io)$/i;
const SECOND_LEVEL = new Set(["co", "com", "or", "ne", "net", "org", "go", "ac"]);

/** `www.localvibehub.com` → `localvibehub`, `chillsa.co.kr` → `chillsa`. */
function advertiserFromHost(hostname: string) {
  const labels = hostname.toLowerCase().split(".").filter(Boolean);
  if (labels.length < 2) return undefined;
  const countrySecondLevel = labels.length > 2 && labels.at(-1)!.length === 2 && SECOND_LEVEL.has(labels.at(-2)!);
  const name = labels.at(countrySecondLevel ? -3 : -2)!.slice(0, AD_NAME_MAX).replace(/-+/g, "-").replace(/^-|-$/g, "");
  return AD_ADVERTISER_PATTERN.test(name) ? name : undefined;
}

export function namedAdvertiser(adId: string) {
  return namedAdvertisers.get(adId);
}

/** An ad that leads to one of our own screens (or to our own domain) is reported as advertiser `kyaa`. */
export function isOwnAdDestination(href: string, origin: string) {
  try {
    const url = new URL(href, origin);
    return /^https?:$/.test(url.protocol) && (url.origin === new URL(origin).origin || OWN_HOST.test(url.hostname));
  } catch { return false; }
}

export type AdRef = { adId: string; advertiser: string; adSlot?: string };

/** The ad a marked element stands for. `anchor` is the link the reader would press. */
export function readAd(node: Element, anchor: HTMLAnchorElement, origin: string): AdRef | null {
  const adId = node.getAttribute("data-ad-banner") ?? "";
  if (!AD_ID_PATTERN.test(adId)) return null;
  const advertiser = namedAdvertiser(adId) ?? node.getAttribute("data-ad-advertiser")
    ?? (isOwnAdDestination(anchor.href, origin) ? "kyaa" : advertiserFromHost(anchor.hostname));
  if (!advertiser || advertiser.length > AD_NAME_MAX || !AD_ADVERTISER_PATTERN.test(advertiser)) return null;
  const adSlot = node.getAttribute("data-ad-placement");
  return adSlot && adSlot.length <= AD_NAME_MAX && AD_SLOT_PATTERN.test(adSlot) ? { adId, advertiser, adSlot } : { adId, advertiser };
}
