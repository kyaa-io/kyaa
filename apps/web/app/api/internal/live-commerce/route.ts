import { createFanpageDependencies } from "@/server/fanpage/dependencies";
import { createLiveCommerceHandler } from "@/server/commerce/live-commerce-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  return createLiveCommerceHandler((name, args) => createFanpageDependencies().rpc(name, args))(request);
}
