import { loadServerEnv, type ServerEnvironment } from "@/server/config/env";
import { createDeploymentNoticeHandler } from "@/server/telegram/deployment-notice";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request): Promise<Response> {
  let step: "env" | "handler" = "env";
  try {
    const env: ServerEnvironment = loadServerEnv();
    step = "handler";
    return await createDeploymentNoticeHandler({
      secret: env.TELEGRAM_BUG_REPORT_OPERATOR_SECRET,
      botToken: env.TELEGRAM_BUG_REPORT_BOT_TOKEN,
      githubToken: env.GITHUB_NOTICE_READ_TOKEN,
    })(request);
  } catch (error) {
    // Name the stage and error class only; the message may quote configuration.
    const errorName = typeof (error as { name?: unknown } | null)?.name === "string" ? String((error as { name: string }).name).slice(0, 40) : "unknown";
    const invalidKeys = Array.isArray((error as { invalidKeys?: unknown } | null)?.invalidKeys)
      ? (error as { invalidKeys: unknown[] }).invalidKeys.filter((key): key is string => typeof key === "string" && /^[A-Z0-9_]{1,80}$/.test(key)).slice(0, 20)
      : undefined;
    console.warn("TELEGRAM_OPERATOR_UNAVAILABLE", { step, errorName, ...(invalidKeys?.length ? { invalidKeys } : {}) });
    return Response.json({ error: { code: "TELEGRAM_OPERATOR_UNAVAILABLE", step, errorName } }, {
      status: 503, headers: { "cache-control": "private, no-store", vary: "Authorization" },
    });
  }
}
