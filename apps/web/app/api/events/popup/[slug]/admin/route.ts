import { createFanpageDependencies } from "@/server/fanpage/dependencies";
import { createPopupStampHandlers } from "@/server/popup-stamp/routes";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ slug: string }> };
export async function GET(request: Request, { params }: Context) {
  return createPopupStampHandlers(createFanpageDependencies()).adminRead(request, (await params).slug);
}
export async function POST(request: Request, { params }: Context) {
  return createPopupStampHandlers(createFanpageDependencies()).adminDraw(request, (await params).slug);
}
