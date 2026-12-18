import { z } from "zod";
import { constantTimeEqual } from "@/server/instagram/crypto";
import { brandShopSchema, noShop, shopIngestResultSchema, shopSourceSchema } from "@/features/commerce/domain/shop";
import { creatorSlug } from "@/features/schedules/domain/participation";
import { collectBrandShops, type ShopCollectorDeps } from "./shop-collector";

type Rpc = (name: string, args: Record<string, unknown>) => Promise<unknown>;
const headers = { "cache-control": "private, no-store" };

/**
 * POST /api/internal/brand-shop: the SNS collector calls it every 6 hours with the same dedicated key.
 * The server itself reads every registered store's public list and imports it (FLENO-SHOP-MIRROR-1218).
 */
export function createBrandShopCollectHandler(rpc: Rpc, fetcher: ShopCollectorDeps["fetcher"], env: Record<string, string | undefined> = process.env, pause?: ShopCollectorDeps["pause"]) {
  return async function POST(request: Request) {
    const secret = env.SNS_INGEST_SECRET;
    if (!secret || secret.length < 32) return Response.json({ error: { code: "BRAND_SHOP_NOT_CONFIGURED" } }, { status: 503, headers });
    if (!constantTimeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return Response.json({ error: { code: "UNAUTHORIZED" } }, { status: 401, headers });
    try {
      const run = await collectBrandShops({
        fetcher, pause,
        sources: async () => z.array(shopSourceSchema).parse(await rpc("read_brand_shop_sources", {})),
        ingest: async (source, read) => shopIngestResultSchema.parse(await rpc("ingest_brand_shop", {
          p_source: source.id, p_complete: read.complete, p_error: read.error, p_items: read.error ? [] : read.items,
        })),
      });
      return Response.json(run, { status: run.failed ? 503 : 200, headers });
    } catch {
      return Response.json({ error: { code: "BRAND_SHOP_FAILED" } }, { status: 503, headers });
    }
  };
}

/** GET /api/celebrities/[slug]/shop: the page's mirrored products. Public; a page without a store answers an empty shop. */
export function createBrandShopReadHandler(rpc: Rpc) {
  return async function GET(_request: Request, slug: string) {
    const parsed = creatorSlug.safeParse(slug);
    if (!parsed.success) return Response.json({ error: { code: "INVALID_REQUEST" } }, { status: 400, headers });
    try {
      const value = await rpc("read_brand_shop", { p_slug: parsed.data });
      return Response.json(value === null ? noShop : brandShopSchema.parse(value), { headers: { "cache-control": "public, max-age=60, stale-while-revalidate=600" } });
    } catch {
      return Response.json({ error: { code: "COMMERCE_UNAVAILABLE" } }, { status: 503, headers });
    }
  };
}
