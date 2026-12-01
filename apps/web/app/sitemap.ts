import type { MetadataRoute } from "next";
import { loadSitemapContent } from "@/server/seo/sitemap-content";
import { buildSitemap } from "@/seo/sitemap";
import { groupsEnabled } from "@/features/groups/domain/availability";
import { signupRaffleEnabled } from "@/server/config/feature-flags";
import { RAFFLE_SITEMAP_PAGES } from "@/seo/raffle";

// Query on each request so draft/unpublish changes disappear without a redeploy.
// A failed read must fail the response, never publish a misleading partial sitemap.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const content = await loadSitemapContent();
  return buildSitemap(signupRaffleEnabled() ? [...content, ...RAFFLE_SITEMAP_PAGES] : content, groupsEnabled() ? "/pages/groups" : "/celebrities");
}
