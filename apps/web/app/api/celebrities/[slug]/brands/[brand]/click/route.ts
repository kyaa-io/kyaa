import { withWaveAccess } from "@/server/wave/access";
import { commerceUnavailable, createCommerceRouteHandlers } from "@/server/commerce/dependencies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function waveOriginalPOST(request: Request, { params }: { params: Promise<{ slug: string; brand: string }> }) {
  try { const { slug, brand } = await params; return await createCommerceRouteHandlers().click(request, slug, brand); } catch { return commerceUnavailable(); }
}
export const POST = withWaveAccess(waveOriginalPOST);
