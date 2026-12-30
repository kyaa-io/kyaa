import { dailyTabEnabled } from "@/features/daily/domain/availability";
import { createContentDependencies } from "@/server/fan-posts/dependencies";
import { contentFailure, createContentHandlers } from "@/server/fan-posts/routes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!dailyTabEnabled()) return contentFailure(new Error("FAN_WEB_NOT_FOUND"));
  try { return await createContentHandlers(createContentDependencies()).dailyPosts(request); }
  catch (error) { return contentFailure(error); }
}
