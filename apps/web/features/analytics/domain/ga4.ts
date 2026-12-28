import { signupProviderSchema } from "./signup-funnel-event";
import { pageKindForPath, shareContentTypeSchema, type PageKind } from "./funnel-event";
import { SIGN_IN_HOST } from "./sign-in-host";
import { signupSourceFields } from "./signup-source";
import { utmTagValue } from "./utm-tag";

export { GA4_MEASUREMENT_ID_PATTERN, readGa4MeasurementId } from "./ga4-id";

/**
 * The address GA4 receives: origin and a normalized path only. Query, hash, identifiers and link tokens are dropped, so
 * returnTo, authIntent, attempt, passport and invitation values never leave the browser. Staff and sign-in plumbing
 * screens (the same set the self ledger skips) are not sent at all.
 */
export function ga4PageLocation(origin: string, pathname: string): { location: string; kind: PageKind } | null {
  const kind = pageKindForPath(pathname);
  if (!kind) return null;
  const segments = pathname.split("/").filter(Boolean);
  const tokenRoot = new Set(["s", "i", "t", "o", "go", "share"]);
  const normalized = segments.map((segment, index) => {
    if (index > 0 && tokenRoot.has(segments[0])) return ":token";
    let value: string;
    try { value = decodeURIComponent(segment); } catch { return ":id"; }
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return ":id";
    if (/^\d+$/.test(value)) return ":id";
    if (value.length >= 20 && /\d/.test(value) && /^[A-Za-z0-9_-]+$/.test(value)) return ":id";
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(value)) return ":id";
    return value;
  });
  return { location: `${origin}/${normalized.join("/")}`, kind };
}

/** kyaa's own reminder mail campaigns (event_reminder_campaigns.key). */
const REMINDER_CAMPAIGNS = ["raffle-1125-d1"];

function isTour(value: unknown): value is string {
  return typeof value === "string" && value.length <= 60 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) && utmTagValue(value) === value;
}

/** Only reminder mail, paid ads and a booth tag matching the current tour survive query removal. */
export function ga4Campaign(search: string, pathname = "") {
  const query = new URLSearchParams(search);
  const name = query.get("utm_campaign");
  if (query.get("utm_source") === "popup_qr" && query.get("utm_medium") === "offline") {
    const content = query.get("utm_content");
    if (!isTour(name) || pathname !== `/events/popup/${name}` || !content || !/^booth([1-9]|1[0-9]|20)$/.test(content)) return null;
    return { campaign_source: "popup_qr", campaign_medium: "offline", campaign_name: name, campaign_content: content };
  }
  if (query.get("utm_source") === "email" && query.get("utm_medium") === "reminder" && name && REMINDER_CAMPAIGNS.includes(name)) {
    return { campaign_source: "email", campaign_medium: "reminder", campaign_name: name };
  }
  if (query.get("utm_medium")?.toLowerCase() !== "paid") return null;
  const source = signupSourceFields.shape.utmSource.safeParse(query.get("utm_source")?.toLowerCase()).data;
  const campaign = utmTagValue(name);
  return source && campaign ? { campaign_source: source, campaign_medium: "paid", campaign_name: campaign } : null;
}

/** Referrers keep only another site's origin; kyaa's own pages, sign-in providers and unknown values are blank. */
export function ga4PageReferrer(referrer: string, origin: string): string {
  try {
    const url = new URL(referrer);
    return /^https?:$/.test(url.protocol) && url.origin !== origin && !SIGN_IN_HOST.test(url.hostname) ? url.origin : "";
  } catch {
    return "";
  }
}

const provider = signupProviderSchema.options as readonly string[];
const shareContent = shareContentTypeSchema.options as readonly string[];

/**
 * Every GA4 event kyaa sends and the only parameters each may carry: fixed enums or a bounded number. No member,
 * creator, post or passport identifiers, no free text. Names follow GA4_EVENT_NAME (funnel-event.ts) and ga4-plan.md §6.
 */
export const GA4_EVENT_PARAMETERS = {
  page_view: { page_location: "string", page_referrer: "string", page_title: "string" },
  login: { method: provider },
  sign_up: { method: provider },
  fan_verification_start: {},
  fan_verification_submit: { outcome: ["passed", "failed"], score: [0, 1, 2, 3] },
  passport_issued: {},
  daily_checkin: {},
  popup_stamp_checkin: {
    tour: "tour", booth: Array.from({ length: 21 }, (_, position) => position), method: ["qr", "code"],
    result: ["ok", "already", "wrong_code", "closed", "rate_limited", "error", "login_required"],
  },
  popup_stamp_entry: { tour: "tour" },
  post_create: { board: ["fan", "group"] },
  cheer: {},
  share: { method: ["native", "copy"], content_type: shareContent },
  raffle_enter: { campaign: ["raffle-1125"], method: ["direct", "invite"] },
  // 응모 뒤 이어지는 행동(GROWTH-ONBOARD-RETAIN-1128): 가입(sign_up) → 응모(raffle_enter) → 당일 두 번째 행동(raffle_next_step) → 다음 날부터 재방문(raffle_return, 응모 후 1·2·3~6·7일 이후)
  raffle_next_step: { step: ["pick", "attend", "invite"] },
  raffle_return: { day: [1, 2, 3, 7] },
  raffle_notify: { choice: ["on", "off"] },
  // 브라우저 알림 허락 묻기(WEB-PUSH-ENABLE-1129): 보임 → 허락/나중에 → 브라우저 허락 창 결과. 허락률 = granted ÷ shown.
  web_push_prompt: { action: ["shown", "accept", "later", "granted", "denied", "failed"], source: ["raffle", "favorite"] },
  raffle_entry: { kind: ["claim", "application", "ticket"] },
  // 오늘의 운세 시간대 한마디(CHEMI-DAYPART-1128): 열린 한마디를 본 횟수(시간대별)와, 오늘 풀이를 다시 연 방문(그때 열려 있던 칸 수).
  chemi_daypart_open: { period: ["morning", "afternoon", "night"] },
  chemi_daypart_revisit: { opened: [0, 1, 2, 3] },
  inapp_external_open: {
    app: ["instagram", "threads", "kakao", "facebook", "line", "tiktok", "telegram", "x", "webview"],
    method: ["line", "kakao", "instagram", "safari", "intent", "copy"],
  },
} as const satisfies Record<string, Record<string, "string" | "tour" | readonly (string | number)[]>>;

export type Ga4EventName = keyof typeof GA4_EVENT_PARAMETERS;
export type Ga4Parameters = Record<string, string | number>;

/** Drops the event (null) when a parameter is unknown or out of its list. page_view strings must be kyaa-built. */
export function ga4Payload(name: string, parameters: Ga4Parameters = {}): { name: Ga4EventName; parameters: Ga4Parameters } | null {
  if (!Object.hasOwn(GA4_EVENT_PARAMETERS, name)) return null;
  const allowed = GA4_EVENT_PARAMETERS[name as Ga4EventName] as Record<string, "string" | "tour" | readonly (string | number)[]>;
  if ((name === "popup_stamp_checkin" || name === "popup_stamp_entry") && Object.keys(parameters).length !== Object.keys(allowed).length) return null;
  for (const [key, value] of Object.entries(parameters)) {
    const rule = allowed[key];
    if (!Object.hasOwn(allowed, key) || !rule) return null;
    if (rule === "tour") {
      if (!isTour(value)) return null;
      continue;
    }
    if (rule === "string" ? typeof value !== "string" || value.length > 300 : !rule.includes(value)) return null;
  }
  return { name: name as Ga4EventName, parameters };
}
