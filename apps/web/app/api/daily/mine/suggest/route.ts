import { withDailyMine } from "@/server/daily-mine-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = (request: Request) => withDailyMine(handlers => handlers.suggest(request));
