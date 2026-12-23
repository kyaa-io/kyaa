import { withWaveAccess } from "@/server/wave/access";
import { createContentDependencies } from "@/server/fan-posts/dependencies";
import { contentFailure, createContentHandlers } from "@/server/fan-posts/routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handle(request: Request, context: { params: Promise<{ slug: string; noticeSlug: string }> }) {
  try {
    const params = await context.params;
    return await createContentHandlers(createContentDependencies()).noticeItems(request, params.slug, params.noticeSlug);
  } catch (error) { return contentFailure(error); }
}

export const GET = withWaveAccess(handle);
