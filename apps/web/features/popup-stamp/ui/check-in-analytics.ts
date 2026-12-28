import { sendGa4EventSoon } from "@/features/analytics/client/ga4-client";
import type { PopupStampCheckIn } from "../domain/popup-stamp";

export type CheckInOutcome = PopupStampCheckIn | "error" | "login_required" | "rate_limited";

export function trackCheckIn(tour: string, method: "qr" | "code", outcome: CheckInOutcome) {
  const status = typeof outcome === "string" ? outcome : outcome.status;
  // A rejection may have no matching booth. Never derive its number from what the visitor typed.
  const booth = typeof outcome === "object" && "position" in outcome ? outcome.position : 0;
  sendGa4EventSoon("popup_stamp_checkin", { tour, booth, method, result: status === "checked_in" ? "ok" : status });
  if (typeof outcome === "object" && outcome.status === "checked_in" && outcome.newlyEntered) {
    sendGa4EventSoon("popup_stamp_entry", { tour });
  }
}
