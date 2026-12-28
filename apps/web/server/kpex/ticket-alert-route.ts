import "server-only";
import { createHmac } from "node:crypto";
import { normalizedClientIp } from "../inquiries/fanmeeting-route";
import { KPEX_CONSENT_VERSION, kpexAlertInputSchema } from "@/features/kpex/domain";

type RpcClient = { rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message?: string; code?: string } | null }> };
type Code = "KPEX_ALERT_INVALID" | "KPEX_NOT_OPEN" | "KPEX_ALERT_RATE_LIMITED" | "KPEX_ALERT_UNAVAILABLE";
export class KpexAlertError extends Error {
  constructor(readonly code: Code) { super(code); }
}
const statuses: Record<Code, number> = { KPEX_ALERT_INVALID: 400, KPEX_NOT_OPEN: 404, KPEX_ALERT_RATE_LIMITED: 429, KPEX_ALERT_UNAVAILABLE: 503 };
export function kpexAlertFailure(code: Code) {
  return Response.json({ error: { code } }, { status: statuses[code], headers: { "cache-control": "no-store", ...(code === "KPEX_ALERT_RATE_LIMITED" ? { "retry-after": "3600" } : {}) } });
}

/** PostgREST answers PGRST202 (Postgres 42883) when the function is not in the database yet: the app went out before the migration. */
const missingFunction = (error: { code?: string }) => error.code === "PGRST202" || error.code === "42883";

export function createKpexAlertRepository(client: RpcClient) {
  return {
    async submit(args: Record<string, unknown>) {
      const { data, error } = await client.rpc("submit_kpex_ticket_alert", args);
      if (error) {
        if (missingFunction(error)) {
          console.error("submit_kpex_ticket_alert is not in the database", { code: error.code });
          throw new KpexAlertError("KPEX_NOT_OPEN");
        }
        for (const code of ["KPEX_ALERT_INVALID", "KPEX_NOT_OPEN", "KPEX_ALERT_RATE_LIMITED"] as const) if (error.message === code) throw new KpexAlertError(code);
        console.error("submit_kpex_ticket_alert failed", { code: error.code });
        throw new KpexAlertError("KPEX_ALERT_UNAVAILABLE");
      }
      if (data !== true) throw new KpexAlertError("KPEX_ALERT_UNAVAILABLE");
    },
  };
}
export type KpexAlertRepository = ReturnType<typeof createKpexAlertRepository>;

const MAX_BODY_BYTES = 2_048;

/** Reads at most MAX_BODY_BYTES: a declared length over the cap is refused before reading, and a stream that runs past it is cancelled mid-read. */
async function readBody(request: Request) {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" || !request.body) throw new KpexAlertError("KPEX_ALERT_INVALID");
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new KpexAlertError("KPEX_ALERT_INVALID");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new KpexAlertError("KPEX_ALERT_INVALID");
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as unknown;
}

/** Same origin, size and hashing rules as the kyaa wave volunteer route. No login. A repeated address answers the same as a new one. */
export function createKpexAlertHandler(deps: { repository: Pick<KpexAlertRepository, "submit">; secret: string; vercel: boolean; aws?: boolean; appOrigin?: string; localDevelopment?: boolean }) {
  return async (request: Request): Promise<Response> => {
    try {
      const origin = request.headers.get("origin");
      const allowed = new Set(["https://kyaa.io", "https://www.kyaa.io"]);
      const requestUrl = new URL(deps.aws && deps.appOrigin ? deps.appOrigin : request.url);
      if (deps.aws && deps.appOrigin) allowed.add(requestUrl.origin);
      if (deps.localDevelopment && !deps.vercel && ["localhost", "127.0.0.1"].includes(requestUrl.hostname)) allowed.add(requestUrl.origin);
      if (!origin || !allowed.has(origin) || origin !== requestUrl.origin || request.headers.get("sec-fetch-site") === "cross-site") throw new KpexAlertError("KPEX_ALERT_INVALID");
      if (!deps.vercel && !deps.aws && !deps.localDevelopment) throw new KpexAlertError("KPEX_ALERT_UNAVAILABLE");
      const parsed = kpexAlertInputSchema.safeParse(await readBody(request));
      if (!parsed.success) throw new KpexAlertError("KPEX_ALERT_INVALID");
      const input = { ...parsed.data, email: parsed.data.email.toLowerCase() };
      const ipHash = createHmac("sha256", deps.secret).update(`kpex-alert-v1:ip:${normalizedClientIp(request, deps.vercel, deps.aws)}`).digest("hex");
      await deps.repository.submit({ p_locale: input.locale, p_email: input.email, p_consent: input.consent, p_consent_version: KPEX_CONSENT_VERSION, p_ip_hash: ipHash });
      return Response.json({ status: "accepted" }, { status: 202, headers: { "cache-control": "no-store" } });
    } catch (error) {
      if (error instanceof KpexAlertError) return kpexAlertFailure(error.code);
      if (error instanceof SyntaxError) return kpexAlertFailure("KPEX_ALERT_INVALID");
      return kpexAlertFailure("KPEX_ALERT_UNAVAILABLE");
    }
  };
}
