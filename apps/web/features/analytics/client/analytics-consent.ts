import type { AppLocale } from "@/i18n/locales";
import { translate } from "@/i18n/messages";
import { analyticsConsentSource, messages } from "@/i18n/catalogs/features__analytics__client__analytics-consent";

/** The visitor's GA4 choice: kept in this browser for one year, never tied to an account. */
export type AnalyticsConsent = "granted" | "denied";

const STORAGE_KEY = "kyaa.analytics-consent.v1";
export const ANALYTICS_CONSENT_TTL_MS = 365 * 24 * 60 * 60_000;
const CHANGE_EVENT = "kyaa:analytics-consent";
const OPEN_EVENT = "kyaa:analytics-consent-open";

// Change both key versions when the disclosed analytics processing materially changes.
const FALLBACK_COOKIE = "kyaa_analytics_consent_v1";

type StoredChoice = { choice: AnalyticsConsent; at: number };

function parseChoice(raw: string | null, now: number): StoredChoice | null {
  try {
    const value = JSON.parse(raw ?? "null");
    if (value && (value.choice === "granted" || value.choice === "denied")
      && typeof value.at === "number" && value.at <= now + 60_000
      && now - value.at <= ANALYTICS_CONSENT_TTL_MS) return value;
  } catch { /* invalid storage */ }
  return null;
}

export function readAnalyticsConsent(now = Date.now()): AnalyticsConsent | null {
  let fallback: StoredChoice | null = null;
  let local: StoredChoice | null = null;
  try { local = parseChoice(window.localStorage.getItem(STORAGE_KEY), now); } catch { /* storage blocked */ }
  try {
    const entry = document.cookie.split("; ").find((cookie) => cookie.startsWith(`${FALLBACK_COOKIE}=`));
    if (entry) fallback = parseChoice(decodeURIComponent(entry.slice(FALLBACK_COOKIE.length + 1)), now);
  } catch { /* cookies blocked */ }
  return (fallback && (!local || fallback.at > local.at) ? fallback : local)?.choice ?? null;
}

/** Hide both the bar and its reserved space before hydration if either store has a current choice. */
export const ANALYTICS_CONSENT_PREPAINT_SCRIPT = `(()=>{var kyaaConsentFound=false;function kyaaCheckConsent(raw){var c=JSON.parse(raw),n=Date.now();if(c&&(c.choice==="granted"||c.choice==="denied")&&typeof c.at==="number"&&c.at<=n+60000&&n-c.at<=${ANALYTICS_CONSENT_TTL_MS})kyaaConsentFound=true}try{kyaaCheckConsent(localStorage.getItem("${STORAGE_KEY}"))}catch(e){}try{var kyaaCookie=document.cookie.split("; ").find(function(c){return c.startsWith("${FALLBACK_COOKIE}=")});if(kyaaCookie)kyaaCheckConsent(decodeURIComponent(kyaaCookie.slice(${FALLBACK_COOKIE.length + 1})))}catch(e){}if(kyaaConsentFound)document.documentElement.setAttribute("data-analytics-consent","chosen");})();`;

export function writeAnalyticsConsent(choice: AnalyticsConsent, now = Date.now()): void {
  const stored = JSON.stringify({ choice, at: now });
  try {
    window.localStorage.setItem(STORAGE_KEY, stored);
  } catch {
    try {
      const secure = location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `${FALLBACK_COOKIE}=${encodeURIComponent(stored)}; Max-Age=${ANALYTICS_CONSENT_TTL_MS / 1000}; Path=/; SameSite=Lax${secure}`;
    } catch { /* the choice still applies to this page */ }
  }
  window.dispatchEvent(new CustomEvent<AnalyticsConsent>(CHANGE_EVENT, { detail: choice }));
}

export function onAnalyticsConsentChange(listener: (choice: AnalyticsConsent) => void): () => void {
  const handler = (event: Event) => listener((event as CustomEvent<AnalyticsConsent>).detail);
  window.addEventListener(CHANGE_EVENT, handler);
  return () => window.removeEventListener(CHANGE_EVENT, handler);
}

/** Shows the consent bar again so the visitor can change an earlier choice (footer link). */
export function openAnalyticsConsent(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function onAnalyticsConsentOpen(listener: () => void): () => void {
  window.addEventListener(OPEN_EVENT, listener);
  return () => window.removeEventListener(OPEN_EVENT, listener);
}

// Whether this deployment has a GA4 stream at all; without one nothing about analytics consent is shown.
let available = false;
const availabilityListeners = new Set<(value: boolean) => void>();
export function setAnalyticsConsentAvailable(value: boolean): void {
  available = value;
  availabilityListeners.forEach((listener) => listener(value));
}
export function analyticsConsentAvailable(): boolean { return available; }
export function onAnalyticsConsentAvailability(listener: (value: boolean) => void): () => void {
  availabilityListeners.add(listener);
  return () => { availabilityListeners.delete(listener); };
}

const mongolianConsent = {
  question: "Статистик (GA)?",
  policy: "Нууцлал",
  decline: "Татгалзах",
  allow: "Зөвшөөрөх",
  settings: "Зочлолтын статистикийн тохиргоо",
  region: "Зочлолтын статистикийн зөвшөөрөл",
} satisfies Record<keyof typeof analyticsConsentSource, string>;

export function analyticsConsentText(locale: AppLocale, field: keyof typeof analyticsConsentSource): string {
  if (locale === "mn") return mongolianConsent[field];
  const source = analyticsConsentSource[field];
  return locale === "ko" ? source.ko : translate(locale, messages[source.key], source.en);
}
