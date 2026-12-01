import { withWaveAccess } from "@/server/wave/access";
import { commerceUnavailable, createCommerceRouteHandlers } from "@/server/commerce/dependencies";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
async function waveOriginalGET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try { return await createCommerceRouteHandlers().youtubeLive(request, (await params).slug); } catch { return commerceUnavailable(); }
}
export const GET = withWaveAccess(waveOriginalGET);
