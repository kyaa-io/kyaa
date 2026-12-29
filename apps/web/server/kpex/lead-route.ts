import "server-only";
import { createHmac } from "node:crypto";
import { normalizedClientIp } from "../inquiries/fanmeeting-route";
import { cookieValue, decodeTouch, pickKnownTouch, FIRST_TOUCH_COOKIE, LAST_TOUCH_COOKIE, type Touch } from "@/features/analytics/domain/first-touch";
import { KPEX_LEAD_CONSENT_VERSION, kpexLeadInputSchema, type KpexCategory, type KpexInterest, type KpexLeadInput } from "@/features/kpex/domain";

type RpcClient = { rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }> };
const statuses = { INQUIRY_INVALID: 400, KPEX_NOT_OPEN: 404, INQUIRY_IDEMPOTENCY_CONFLICT: 409, INQUIRY_RATE_LIMITED: 429, INQUIRY_UNAVAILABLE: 503 } as const;
type Code = keyof typeof statuses;
export class KpexLeadError extends Error {
  constructor(readonly code: Code) { super(code); }
}
export function kpexLeadFailure(code: Code) {
  return Response.json({ error: { code } }, { status: statuses[code], headers: { "cache-control": "no-store", ...(code === "INQUIRY_RATE_LIMITED" ? { "retry-after": "3600" } : {}) } });
}

export type KpexLeadStatus = "accepted" | "duplicate";
export function createKpexLeadRepository(client: RpcClient) {
  return {
    async submit(args: Record<string, unknown>): Promise<KpexLeadStatus> {
      const { data, error } = await client.rpc("submit_kpex_lead", args);
      if (error) {
        // PGRST202 / 42883: the app went out before the migration.
        if (error.code === "PGRST202" || error.code === "42883") {
          console.error("submit_kpex_lead is not in the database", { code: error.code });
          throw new KpexLeadError("KPEX_NOT_OPEN");
        }
        for (const code of Object.keys(statuses) as Code[]) if (error.message === code) throw new KpexLeadError(code);
        console.error("submit_kpex_lead failed", { code: error.code });
        throw new KpexLeadError("INQUIRY_UNAVAILABLE");
      }
      if (data !== "accepted" && data !== "duplicate") throw new KpexLeadError("INQUIRY_UNAVAILABLE");
      return data;
    },
  };
}
export type KpexLeadRepository = ReturnType<typeof createKpexLeadRepository>;

const interestNames: Record<KpexInterest, string> = { broadcast: "방송 프로그램 스폰서십", booth: "일반 부스 참가", both: "방송 스폰서십 + 부스 참가", other: "기타" }; // hangul-ok: 운영자에게 가는 메일 본문
const categoryNames: Record<KpexCategory, string> = { kpop: "K-팝", kdrama: "K-드라마", kcomics: "K-코믹스", kbeauty: "K-뷰티", kfood: "K-푸드", kgaming: "K-게이밍", ktourism: "K-관광", kbusiness: "K-비즈니스" }; // hangul-ok: 운영자에게 가는 메일 본문

/** The operator mail takes its subject from the first 60 characters of this text, so it opens with [KPEX], the interest and the company. */
export function kpexLeadMail(input: KpexLeadInput, utm: Touch | null) {
  const source = utm ? [utm.src, utm.med, utm.cmp, utm.cnt].filter(Boolean).join(" / ") : "";
  return [
    `[KPEX] ${interestNames[input.interest]} · ${input.company}`,
    "",
    `관심 분야: ${interestNames[input.interest]}`, // hangul-ok: 운영자에게 가는 메일 본문
    `연락처: ${input.phone ?? "-"}`, // hangul-ok: 운영자에게 가는 메일 본문
    `관심 카테고리: ${input.categories.map((key) => categoryNames[key]).join(", ") || "-"}`, // hangul-ok: 운영자에게 가는 메일 본문
    `작성 언어: ${input.locale}`, // hangul-ok: 운영자에게 가는 메일 본문
    `유입: ${source || "-"}`, // hangul-ok: 운영자에게 가는 메일 본문
    "",
    input.message ?? "(문의 내용 없음)", // hangul-ok: 운영자에게 가는 메일 본문
  ].join("\n");
}

function visitTouch(headers: Headers): Touch | null {
  const cookies = headers.get("cookie");
  const first = decodeTouch(cookieValue(cookies, FIRST_TOUCH_COOKIE));
  const last = decodeTouch(cookieValue(cookies, LAST_TOUCH_COOKIE));
  const either = first ?? last;
  return either ? pickKnownTouch(either, last ?? either) : null;
}

const MAX_BODY_BYTES = 16_384;

async function readBody(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" || !request.body) throw new KpexLeadError("INQUIRY_INVALID");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new KpexLeadError("INQUIRY_INVALID");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

/** Same origin, size and hashing rules as the ticket alert. No login. */
export function createKpexLeadHandler(deps: { repository: Pick<KpexLeadRepository, "submit">; secret: string; vercel: boolean; aws?: boolean; appOrigin?: string; localDevelopment?: boolean }) {
  return async (request: Request): Promise<Response> => {
    try {
      const origin = request.headers.get("origin");
      const allowed = new Set(["https://kyaa.io", "https://www.kyaa.io"]);
      const requestUrl = new URL(deps.aws && deps.appOrigin ? deps.appOrigin : request.url);
      if (deps.aws && deps.appOrigin) allowed.add(requestUrl.origin);
      if (deps.localDevelopment && !deps.vercel && ["localhost", "127.0.0.1"].includes(requestUrl.hostname)) allowed.add(requestUrl.origin);
      if (!origin || !allowed.has(origin) || origin !== requestUrl.origin || request.headers.get("sec-fetch-site") === "cross-site") throw new KpexLeadError("INQUIRY_INVALID");
      if (!deps.vercel && !deps.aws && !deps.localDevelopment) throw new KpexLeadError("INQUIRY_UNAVAILABLE");
      const parsed = kpexLeadInputSchema.safeParse(await readBody(request));
      if (!parsed.success) throw new KpexLeadError("INQUIRY_INVALID");
      const input = { ...parsed.data, email: parsed.data.email.toLowerCase() };
      const hash = (purpose: string, value: string) => createHmac("sha256", deps.secret).update(`kpex-lead-v1:${purpose}:${value}`).digest("hex");
      const utm = visitTouch(request.headers);
      const status = await deps.repository.submit({
        p_id: input.idempotencyKey, p_locale: input.locale, p_interest: input.interest, p_company: input.company, p_name: input.name,
        p_email: input.email, p_phone: input.phone ?? null, p_categories: input.categories, p_message: input.message ?? null,
        p_consent: input.consent, p_consent_version: KPEX_LEAD_CONSENT_VERSION,
        p_utm_source: utm?.src ?? null, p_utm_medium: utm?.med ?? null, p_utm_campaign: utm?.cmp ?? null, p_utm_content: utm?.cnt ?? null,
        p_mail_message: kpexLeadMail(input, utm), p_ip_hash: hash("ip", normalizedClientIp(request, deps.vercel, deps.aws)),
        p_payload_hash: hash("payload", JSON.stringify([input.locale, input.interest, input.company, input.name, input.email, input.phone, input.categories, input.message])),
      });
      return Response.json({ status }, { status: status === "accepted" ? 202 : 200, headers: { "cache-control": "no-store" } });
    } catch (error) {
      if (error instanceof KpexLeadError) return kpexLeadFailure(error.code);
      if (error instanceof SyntaxError) return kpexLeadFailure("INQUIRY_INVALID");
      return kpexLeadFailure("INQUIRY_UNAVAILABLE");
    }
  };
}
