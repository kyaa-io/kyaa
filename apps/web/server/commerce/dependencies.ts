import "server-only";
import { createFanpageDependencies } from "@/server/fanpage/dependencies";
import { createPublishedContentRepositoryFromEnvironment } from "@/server/content/published-content-repository";
import { readYouTubeLiveNow } from "@/server/youtube/youtube-live-now";
import { createCommerceHandlers } from "./routes";

export function createCommerceRouteHandlers() {
  const { rpc, authorize } = createFanpageDependencies();
  return createCommerceHandlers({
    rpc, authorize, liveNow: readYouTubeLiveNow,
    async youtubeChannel(slug) {
      const creator = await createPublishedContentRepositoryFromEnvironment().findBySlug("ko", slug);
      return creator?.socialLinks.find(link => link.platform === "youtube")?.url ?? null;
    },
  });
}

export const commerceUnavailable = () => Response.json({ error: { code: "COMMERCE_UNAVAILABLE" } }, { status: 503, headers: { "cache-control": "private, no-store" } });
