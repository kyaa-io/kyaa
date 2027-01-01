import "server-only";
import { dailyCreatorInputEnabled } from "@/features/daily/domain/availability";
import { createDailyMineHandlers } from "@/server/daily-mine";
import { createContentDependencies } from "@/server/fan-posts/dependencies";
import { contentFailure } from "@/server/fan-posts/routes";

/** One switch for every /api/daily/mine route: off, they answer as if they did not exist. */
export async function withDailyMine(action: (handlers: ReturnType<typeof createDailyMineHandlers>) => Promise<Response>) {
  if (!dailyCreatorInputEnabled()) return contentFailure(new Error("FAN_WEB_NOT_FOUND"));
  try { return await action(createDailyMineHandlers(createContentDependencies())); }
  catch (error) { return contentFailure(error); }
}
