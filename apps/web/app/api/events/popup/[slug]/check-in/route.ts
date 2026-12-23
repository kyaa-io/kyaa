import { after } from "next/server";
import { createFanpageDependencies } from "@/server/fanpage/dependencies";
import { createPopupStampHandlers } from "@/server/popup-stamp/routes";
import { drainPopupStampTelegram } from "@/server/popup-stamp/telegram";

export const dynamic = "force-dynamic";
type Context = { params: Promise<{ slug: string }> };
export async function POST(request: Request, { params }: Context) {
  const deps = createFanpageDependencies();
  return createPopupStampHandlers({
    ...deps,
    afterCheckIn: () => after(async () => {
      try { await drainPopupStampTelegram(deps.rpc); } catch { console.error("POPUP_STAMP_TELEGRAM_PROCESS_FAILED"); }
    }),
  }).checkIn(request, (await params).slug);
}
