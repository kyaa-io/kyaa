import { youtubeSettingsSchema } from "@/features/commerce/domain/commerce";

/** A page's own YouTube gallery size. Any failed read keeps the usual gallery rather than losing it. */
export async function readYouTubeGalleryLimit(slug: string): Promise<number | undefined> {
  try {
    const { createFanpageDependencies } = await import("@/server/fanpage/dependencies");
    const parsed = youtubeSettingsSchema.safeParse(await createFanpageDependencies().rpc("read_creator_commerce_settings", { p_slug: slug }));
    return parsed.success ? parsed.data.youtubeGalleryLimit : undefined;
  } catch { return undefined; }
}
