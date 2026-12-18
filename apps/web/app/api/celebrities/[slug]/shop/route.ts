import { withWaveAccess } from "@/server/wave/access";
import { createFanpageDependencies } from "@/server/fanpage/dependencies";
import { createBrandShopReadHandler } from "@/server/commerce/brand-shop-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function waveOriginalGET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  return createBrandShopReadHandler((name, args) => createFanpageDependencies().rpc(name, args))(request, (await params).slug);
}
export const GET = withWaveAccess(waveOriginalGET);
