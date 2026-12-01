import { creatorCommerceSchema, type CreatorCommerce } from "@/features/commerce/domain/commerce";

/** The signed-out read of a page's brands and broadcasts for the first paint. undefined = not read; the browser reads it itself.
 * The database client is loaded when called, so a page that imports this stays loadable without it. */
export async function readCreatorCommerceSeed(slug: string, locale: "ko" | "en"): Promise<CreatorCommerce | undefined> {
  try {
    const { createFanpageDependencies } = await import("@/server/fanpage/dependencies");
    const parsed = creatorCommerceSchema.safeParse(await createFanpageDependencies().rpc("read_creator_commerce", { p_slug: slug, p_locale: locale, p_actor: null }));
    return parsed.success ? parsed.data : undefined;
  } catch { return undefined; }
}
