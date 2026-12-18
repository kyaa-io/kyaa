import { createFanpageDependencies } from "@/server/fanpage/dependencies";
import { createBrandShopCollectHandler } from "@/server/commerce/brand-shop-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;
export async function POST(request: Request) {
  return createBrandShopCollectHandler((name, args) => createFanpageDependencies().rpc(name, args), fetch)(request);
}
