import "server-only";
import { z } from "zod";
import { AuthError } from "@/features/auth/domain/auth-errors";
import { popupStampAdminSchema, popupStampCheckInSchema, popupStampCodeSchema, popupStampSlugSchema, popupStampStateSchema } from "@/features/popup-stamp/domain/popup-stamp";
import { correlation } from "@/server/certification/certification-http";
import type { FanpageDependencies } from "@/server/fanpage/routes";

type Dependencies = Pick<FanpageDependencies, "authorize" | "authorizeAdmin" | "rpc">;
const headers = { "cache-control": "private, no-store", vary: "Authorization" };
const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
const statuses: Record<string, number> = {
  POPUP_STAMP_NOT_FOUND: 404, POPUP_STAMP_INVALID_REQUEST: 400, POPUP_STAMP_FORBIDDEN: 403, POPUP_STAMP_NOT_ENDED: 409,
};

export function popupStampFailure(error: unknown) {
  if (error instanceof AuthError) return json({ error: { code: error.status === 401 ? "AUTHENTICATION_REQUIRED" : "POPUP_STAMP_FORBIDDEN" } }, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return json({ error: { code: "POPUP_STAMP_INVALID_REQUEST" } }, 400);
  const code = error instanceof Error ? error.message : "";
  return json({ error: { code: statuses[code] ? code : "POPUP_STAMP_UNAVAILABLE" } }, statuses[code] ?? 503);
}

function checked<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error("POPUP_STAMP_UNAVAILABLE");
  return result.data;
}

async function smallJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > 512) throw new Error("POPUP_STAMP_INVALID_REQUEST");
  return JSON.parse(text || "{}");
}

const checkInBody = z.object({ code: popupStampCodeSchema, method: z.enum(["code", "qr"]) }).strict();
const adminBody = z.object({ action: z.literal("draw") }).strict();

export function createPopupStampHandlers(deps: Dependencies) {
  const run = async (action: () => Promise<unknown>) => {
    try { return json(await action()); } catch (error) { return popupStampFailure(error); }
  };
  const admin = async (request: Request) => {
    const correlationId = correlation(request);
    const session = await deps.authorizeAdmin(request.headers.get("authorization"), correlationId);
    return { appUserId: session.appUserId, allowlistId: session.allowlistId, correlationId };
  };
  return {
    /** Signed out: the public page. Signed in: the same page with the visitor's stamps and entry. */
    state: (request: Request, slug: string) => run(async () => {
      const tour = popupStampSlugSchema.parse(slug);
      const authorization = request.headers.get("authorization");
      const user = authorization === null ? null : (await deps.authorize(authorization)).appUserId;
      const value = await deps.rpc("popup_stamp_state", { p_user: user, p_slug: tour });
      if (value === null) throw new Error("POPUP_STAMP_NOT_FOUND");
      return checked(popupStampStateSchema, value);
    }),
    checkIn: (request: Request, slug: string) => run(async () => {
      const tour = popupStampSlugSchema.parse(slug);
      const { appUserId } = await deps.authorize(request.headers.get("authorization"));
      const input = checkInBody.parse(await smallJson(request));
      return checked(popupStampCheckInSchema, await deps.rpc("popup_stamp_check_in", { p_user: appUserId, p_slug: tour, p_code: input.code, p_method: input.method }));
    }),
    adminRead: (request: Request, slug: string) => run(async () => {
      const tour = popupStampSlugSchema.parse(slug);
      const actor = await admin(request);
      return checked(popupStampAdminSchema, await deps.rpc("popup_stamp_admin_read", { p_admin: actor.appUserId, p_allowlist: actor.allowlistId, p_slug: tour }));
    }),
    adminDraw: (request: Request, slug: string) => run(async () => {
      const tour = popupStampSlugSchema.parse(slug);
      const actor = await admin(request);
      adminBody.parse(await smallJson(request));
      return checked(popupStampAdminSchema, await deps.rpc("popup_stamp_admin_draw", { p_admin: actor.appUserId, p_allowlist: actor.allowlistId, p_correlation: actor.correlationId, p_slug: tour }));
    }),
  };
}
