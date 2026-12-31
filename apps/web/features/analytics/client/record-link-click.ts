import type { AdRef } from "../domain/banner-ad";
import type { OutboundProperties } from "../domain/outbound-link";
import { recordProductEventV1 } from "./product-event-client";

// React registers a private follow-up for this native event. Only an eligible outbound
// click reaching the document tracker invokes it, with the same random event ID.
export const outboundFollowups = new WeakMap<Event, (clickId: string) => void>();

/** Use the existing click event so ads keep their reporting history. */
export function recordLinkClick(properties: OutboundProperties, ad?: AdRef | null, event?: Event) {
  try {
    const clickId = crypto.randomUUID();
    void recordProductEventV1({
      eventName: "outbound_link_click", source: "web.outbound", idempotencyKey: `outbound:${clickId}`,
      celebrityId: null, liveEventId: null, missionId: null, benefitId: null,
      properties: ad ? { ...properties, ...ad } : properties,
    });
    if (event) outboundFollowups.get(event)?.(clickId);
  } catch { /* Analytics must never prevent navigation. */ }
}
