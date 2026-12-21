import { createG6AnalyticsRouteDependencies } from "../../../../../server/g6/analytics-route-dependencies";
import { createGetDesignScreenLintHandler } from "../../../../../server/admin/design-screen-lint-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let handler: ReturnType<typeof createGetDesignScreenLintHandler> | null = null;
export async function GET(request: Request) {
  // The handler keeps the GitHub answer for 15 minutes, so it lives as long as the server process.
  handler ??= createGetDesignScreenLintHandler({ authorize: createG6AnalyticsRouteDependencies().authorize });
  return handler(request);
}
