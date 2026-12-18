import { creatorCommerceSchema, type CreatorCommerce } from "@/features/commerce/domain/commerce";
import { brandShopSchema, noShop, type BrandShop } from "@/features/commerce/domain/shop";

/** The signed-out read of a page's brands and broadcasts for the first paint. undefined = not read; the browser reads it itself.
 * The database client is loaded when called, so a page that imports this stays loadable without it. */
export async function readCreatorCommerceSeed(slug: string, locale: "ko" | "en"): Promise<CreatorCommerce | undefined> {
  try {
    const { createFanpageDependencies } = await import("@/server/fanpage/dependencies");
    const parsed = creatorCommerceSchema.safeParse(await createFanpageDependencies().rpc("read_creator_commerce", { p_slug: slug, p_locale: locale, p_actor: null }));
    return parsed.success ? parsed.data : undefined;
  } catch { return undefined; }
}

/** The page's mirrored store for the first paint: the '상품' tab shows only when it has products. undefined = not read. */
export async function readBrandShopSeed(slug: string): Promise<BrandShop | undefined> {
  try {
    const { createFanpageDependencies } = await import("@/server/fanpage/dependencies");
    const value = await createFanpageDependencies().rpc("read_brand_shop", { p_slug: slug });
    if (value === null) return noShop;
    const parsed = brandShopSchema.safeParse(value);
    return parsed.success ? parsed.data : undefined;
  } catch { return undefined; }
}
