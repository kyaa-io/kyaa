import "server-only";
import { createHmac } from "node:crypto";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { normalizedClientIp } from "../inquiries/fanmeeting-route";
import { volunteerInputSchema, type VolunteerFormState } from "@/features/wave-volunteer/domain";

type RpcClient = { rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }> };
type Code = "VOLUNTEER_INVALID" | "VOLUNTEER_CLOSED" | "VOLUNTEER_NOT_OPEN" | "VOLUNTEER_RATE_LIMITED" | "VOLUNTEER_IDEMPOTENCY_CONFLICT" | "VOLUNTEER_UNAVAILABLE";
export class VolunteerError extends Error {
  constructor(readonly code: Code) { super(code); }
}
const statuses: Record<Code, number> = { VOLUNTEER_INVALID: 400, VOLUNTEER_CLOSED: 410, VOLUNTEER_NOT_OPEN: 503, VOLUNTEER_RATE_LIMITED: 429, VOLUNTEER_IDEMPOTENCY_CONFLICT: 409, VOLUNTEER_UNAVAILABLE: 503 };
export function volunteerFailure(code: Code) {
  return Response.json({ error: { code } }, { status: statuses[code], headers: { "cache-control": "no-store", ...(code === "VOLUNTEER_RATE_LIMITED" ? { "retry-after": "3600" } : {}) } });
}

/** PostgREST answers PGRST202 (Postgres 42883) when the function is not in the database yet: the app went out before the migration. */
const missingFunction = (error: { code?: string }) => error.code === "PGRST202" || error.code === "42883";

/** Whether the form can take applications. A database without the table shows "applications open soon"; the error is logged, not hidden. */
export async function readVolunteerFormState(client: RpcClient): Promise<VolunteerFormState> {
  const { data, error } = await client.rpc("wave_volunteer_applications_open");
  if (error) {
    console.error("wave_volunteer_applications_open failed", { code: error.code, message: error.message });
    return "soon";
  }
  return data === true ? "open" : "closed";
}

/** How many people checked in to round 1 (Figma 58:665 '참가자 · 체크인 N명'). Null when the database cannot say; the page then leaves the row out instead of guessing. */
export async function readWaveCheckinCount(client: RpcClient): Promise<number | null> {
  const { data, error } = await client.rpc("read_kyaa_wave_checkin_count");
  if (error) {
    console.error("read_kyaa_wave_checkin_count failed", { code: error.code, message: error.message });
    return null;
  }
  return typeof data === "number" && Number.isInteger(data) && data >= 0 ? data : null;
}

export function createVolunteerRepository(client: RpcClient) {
  return {
    async submit(args: Record<string, unknown>) {
      const { data, error } = await client.rpc("submit_wave_volunteer_application", args);
      if (error) {
        if (missingFunction(error)) {
          console.error("submit_wave_volunteer_application is not in the database", { code: error.code });
          throw new VolunteerError("VOLUNTEER_NOT_OPEN");
        }
        for (const code of ["VOLUNTEER_INVALID", "VOLUNTEER_CLOSED", "VOLUNTEER_RATE_LIMITED", "VOLUNTEER_IDEMPOTENCY_CONFLICT"] as const) if (error.message === code) throw new VolunteerError(code);
        console.error("submit_wave_volunteer_application failed", { code: error.code });
        throw new VolunteerError("VOLUNTEER_UNAVAILABLE");
      }
      if (data !== true) throw new VolunteerError("VOLUNTEER_UNAVAILABLE");
    },
  };
}
export type VolunteerRepository = ReturnType<typeof createVolunteerRepository>;

async function readBody(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" || !request.body) throw new VolunteerError("VOLUNTEER_INVALID");
  const text = await new Response(request.body).text();
  if (text.length > 8_192) throw new VolunteerError("VOLUNTEER_INVALID");
  return JSON.parse(text) as unknown;
}

/** Same origin, size and hashing rules as the byus-day RSVP route. No login: the event is open to anyone. */
export function createVolunteerHandler(deps: { repository: Pick<VolunteerRepository, "submit">; secret: string; vercel: boolean; aws?: boolean; appOrigin?: string; localDevelopment?: boolean; afterAccepted?: () => void }) {
  return async (request: Request): Promise<Response> => {
    try {
      const origin = request.headers.get("origin");
      const allowed = new Set(["https://kyaa.io", "https://www.kyaa.io"]);
      const requestUrl = new URL(deps.aws && deps.appOrigin ? deps.appOrigin : request.url);
      if (deps.aws && deps.appOrigin) allowed.add(requestUrl.origin);
      if (deps.localDevelopment && !deps.vercel && ["localhost", "127.0.0.1"].includes(requestUrl.hostname)) allowed.add(requestUrl.origin);
      if (!origin || !allowed.has(origin) || origin !== requestUrl.origin || request.headers.get("sec-fetch-site") === "cross-site") throw new VolunteerError("VOLUNTEER_INVALID");
      if (!deps.vercel && !deps.aws && !deps.localDevelopment) throw new VolunteerError("VOLUNTEER_UNAVAILABLE");
      const parsed = volunteerInputSchema.safeParse(await readBody(request));
      if (!parsed.success) throw new VolunteerError("VOLUNTEER_INVALID");
      const phone = parsePhoneNumberFromString(parsed.data.phone, "KR");
      if (!phone?.isValid() || phone.ext) throw new VolunteerError("VOLUNTEER_INVALID");
      const input = { ...parsed.data, phone: phone.number, email: parsed.data.email.toLowerCase() };
      const hash = (purpose: string, value: string) => createHmac("sha256", deps.secret).update(`wave-volunteer-v1:${purpose}:${value}`).digest("hex");
      await deps.repository.submit({
        p_id: input.idempotencyKey, p_locale: input.locale, p_name: input.name, p_phone_e164: input.phone, p_email: input.email,
        p_affiliation: input.affiliation, p_sponsor_intent: input.sponsorIntent, p_sponsor_amount: input.sponsorAmount, p_consent: input.consent,
        p_ip_hash: hash("ip", normalizedClientIp(request, deps.vercel, deps.aws)),
        p_payload_hash: hash("payload", JSON.stringify([input.locale, input.name, input.phone, input.email, input.affiliation, input.sponsorIntent, input.sponsorAmount, input.consent])),
      });
      deps.afterAccepted?.();
      return Response.json({ status: "accepted" }, { status: 202, headers: { "cache-control": "no-store" } });
    } catch (error) {
      if (error instanceof VolunteerError) return volunteerFailure(error.code);
      if (error instanceof SyntaxError) return volunteerFailure("VOLUNTEER_INVALID");
      return volunteerFailure("VOLUNTEER_UNAVAILABLE");
    }
  };
}
