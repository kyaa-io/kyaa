import type { ChemiNextProperties } from "../domain/funnel-event";
import { recordProductEventV1 } from "./product-event-client";

/**
 * Records one step of the list under a 케미 result for this anonymous tab session. It sends without a login so the
 * request leaves in the same tick as a tap that is about to load another page (`keepalive`).
 */
export function recordChemiResultNext(properties: ChemiNextProperties): void {
  void recordProductEventV1({
    eventName: "chemi_result_next",
    celebrityId: null,
    liveEventId: null,
    missionId: null,
    benefitId: null,
    source: "web.chemi_result",
    idempotencyKey: `chemi-next:${crypto.randomUUID()}`,
    properties,
  });
}
