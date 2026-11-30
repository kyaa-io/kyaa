import { withWaveAccess } from "@/server/wave/access";
import { createContentDependencies } from "@/server/fan-posts/dependencies";
import { contentFailure, createContentHandlers } from "@/server/fan-posts/routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function handle(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    return await createContentHandlers(createContentDependencies(request)).boardPosition(request, (await context.params).id);
  } catch (error) { return contentFailure(error); }
}

export const GET = withWaveAccess(handle);
