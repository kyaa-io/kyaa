import { withDailyMine } from "@/server/daily-mine-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ itemId: string }> };
export const GET = async (request: Request, { params }: Context) => { const { itemId } = await params; return withDailyMine(handlers => handlers.item(request, itemId)); };
export const PATCH = async (request: Request, { params }: Context) => { const { itemId } = await params; return withDailyMine(handlers => handlers.change(request, itemId)); };
