import { z } from "zod";
import { boundedJson, CertificationBodyError } from "@/server/certification/certification-http";
import { constantTimeEqual } from "@/server/instagram/crypto";
import { liveCommerceIngestSchema } from "@/features/commerce/domain/commerce";

const headers = { "cache-control": "private, no-store", vary: "Authorization" };
const resultSchema = z.object({ succeeded: z.boolean(), received: z.number().optional(), created: z.number().optional(), updated: z.number().optional(),
  unchanged: z.number().optional(), duplicate: z.number().optional(), held: z.number().optional(), cancelled: z.number().optional() }).strict();

/** POST /api/internal/live-commerce: the live-commerce collector's only way in. Same dedicated key as the SNS collector. */
export function createLiveCommerceHandler(rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>, env: Record<string, string | undefined> = process.env) {
  return async function POST(request: Request) {
    const reject = (code: string, status: number) => { console.warn("live_commerce_rejected", { code, status }); return Response.json({ error: { code } }, { status, headers }); };
    const secret = env.SNS_INGEST_SECRET;
    if (!secret || secret.length < 32) return reject("LIVE_COMMERCE_NOT_CONFIGURED", 503);
    if (!constantTimeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return reject("UNAUTHORIZED", 401);
    let body: z.infer<typeof liveCommerceIngestSchema>;
    try { body = liveCommerceIngestSchema.parse(await boundedJson(request, 256 * 1024)); } catch (error) {
      return error instanceof CertificationBodyError && error.code === "BODY_TOO_LARGE" ? reject("BODY_TOO_LARGE", 413) : reject("INVALID_REQUEST", 400);
    }
    try {
      const result = resultSchema.parse(await rpc("ingest_live_commerce", {
        p_slug: body.celebritySlug, p_platform: body.platform, p_complete: body.complete, p_error: body.collectorError ?? null, p_items: body.items,
      }));
      return Response.json(result, { headers });
    } catch (error) {
      return error instanceof Error && error.message.includes("LIVE_COMMERCE_SOURCE_NOT_REGISTERED")
        ? reject("LIVE_COMMERCE_SOURCE_NOT_REGISTERED", 403) : reject("LIVE_COMMERCE_FAILED", 503);
    }
  };
}
