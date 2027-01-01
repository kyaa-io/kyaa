import { describe, expect, it } from "vitest";

import {
  CLIENT_PRODUCT_EVENT_NAMES,
  PRODUCT_EVENT_NAMES,
  assertSafeProductEventTime,
  clientProductEventV1Schema,
  productEventV1Schema,
} from "./product-event";

const base = {
  schemaVersion: 1 as const,
  eventName: "creator_page_view" as const,
  appUserId: null,
  anonymousSessionId: "session-0000000000000001",
  celebrityId: "11111111-1111-4111-8111-111111111111",
  liveEventId: null,
  missionId: null,
  benefitId: null,
  source: "creator_page",
  idempotencyKey: "creator-page:session-1",
  occurredAt: "2026-09-03T09:00:00.000Z",
  properties: { locale: "ko", position: 1, promoted: false, campaign: null },
};

describe("ProductEventV1", () => {
  it("freezes the v1 allowlist including Ticket measurement events", () => {
    expect(PRODUCT_EVENT_NAMES).toContain("ticket_credited");
    expect(PRODUCT_EVENT_NAMES).toContain("ticket_debited");
    expect(PRODUCT_EVENT_NAMES).toContain("outbound_link_click");
    expect(PRODUCT_EVENT_NAMES).toContain("ad_impression");
    expect(PRODUCT_EVENT_NAMES).toHaveLength(35);
    expect(productEventV1Schema.parse(base)).toEqual(base);
  });

  it("requires exactly one authenticated or anonymous owner", () => {
    expect(productEventV1Schema.safeParse({ ...base, anonymousSessionId: null }).success).toBe(false);
    expect(productEventV1Schema.safeParse({ ...base, appUserId: crypto.randomUUID() }).success).toBe(false);
    expect(productEventV1Schema.safeParse({ ...base, appUserId: crypto.randomUUID(), anonymousSessionId: null }).success).toBe(true);
  });

  it("rejects unbounded, nested, and oversized properties", () => {
    expect(productEventV1Schema.safeParse({ ...base, properties: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`k${i}`, i])) }).success).toBe(false);
    expect(productEventV1Schema.safeParse({ ...base, properties: { nested: { unsafe: true } } }).success).toBe(false);
    expect(productEventV1Schema.safeParse({ ...base, properties: { body: "x".repeat(2_049) } }).success).toBe(false);
  });

  it("keeps every committed completion event off the public client boundary", () => {
    const client = { ...base } as Record<string, unknown>;
    delete client.appUserId;
    expect(CLIENT_PRODUCT_EVENT_NAMES).toEqual([
      "creator_page_view",
      "live_page_view",
      "live_cta_click",
      "outbound_link_click",
      "ad_impression",
      "browser_handoff",
      "benefit_page_view",
      "signup_guide_view", "signup_guide_cta", "login_started", "login_result",
      "page_view", "share_completed", "chemi_result_next", "creator_first_action_cta",
    ]);
    for (const eventName of PRODUCT_EVENT_NAMES.filter(
      (name) => !CLIENT_PRODUCT_EVENT_NAMES.includes(name as (typeof CLIENT_PRODUCT_EVENT_NAMES)[number]),
    )) {
      expect(clientProductEventV1Schema.safeParse({ ...client, eventName }).success).toBe(false);
    }
  });

  it("accepts the large like of a first SNS visit with the arrival fields only", () => {
    const event = (properties: Record<string, unknown>, extra: Record<string, unknown> = {}) => productEventV1Schema.safeParse({
      ...base, eventName: "creator_first_action_cta", source: "web.creator_first_action", celebrityId: null, liveEventId: null, missionId: null,
      benefitId: null, idempotencyKey: "creator-first:11111111-1111-4111-8111-111111111111", properties, ...extra,
    }).success;
    const arrival = { channel: "social", landing: "creator", browser: "instagram", os: "ios" };
    expect(event(arrival)).toBe(true);
    expect(event({ ...arrival, slug: "elina" })).toBe(false);
    expect(event({ channel: "social" })).toBe(false);
    expect(event(arrival, { celebrityId: "11111111-1111-4111-8111-111111111111" })).toBe(false);
  });

  it("accepts the three steps of the chemi result list and nothing else", () => {
    const event = (properties: Record<string, unknown>, extra: Record<string, unknown> = {}) => productEventV1Schema.safeParse({
      ...base, eventName: "chemi_result_next", source: "web.chemi_result", celebrityId: null, liveEventId: null, missionId: null,
      benefitId: null, idempotencyKey: "chemi-next:11111111-1111-4111-8111-111111111111", properties, ...extra,
    }).success;
    expect(event({ step: "view", from: "fortune" })).toBe(true);
    expect(event({ step: "open", from: "fortune", row: "creator", to: "fortune" })).toBe(true);
    expect(event({ step: "arrive", from: "none", row: "content", to: "run" })).toBe(true);
    expect(event({ step: "open", from: "fortune" })).toBe(false);
    expect(event({ step: "view", from: "fortune", readingId: "x" })).toBe(false);
    expect(event({ step: "arrive", from: "fortune", row: "content", to: "none" })).toBe(false);
    expect(event({ step: "view", from: "fortune" }, { source: "web.share" })).toBe(false);
    // 질문하기 답 끝 활동 행(20270120503000): view 에만 row 'ask' 가 붙을 수 있다.
    expect(event({ step: "view", from: "saju", row: "ask" })).toBe(true);
    expect(event({ step: "open", from: "saju", row: "ask", to: "tarot" })).toBe(true);
    expect(event({ step: "view", from: "saju", row: "content" })).toBe(false);
    expect(event({ step: "open", from: "saju", row: "wallet", to: "tarot" })).toBe(false);
  });

  it("accepts only a bounded client clock skew", () => {
    const now = new Date("2026-09-03T09:00:00.000Z");
    expect(() => assertSafeProductEventTime("2026-09-03T09:05:00.000Z", now)).not.toThrow();
    expect(() => assertSafeProductEventTime("2026-09-02T09:00:00.000Z", now)).not.toThrow();
    expect(() => assertSafeProductEventTime("2026-09-03T09:05:00.001Z", now)).toThrow();
    expect(() => assertSafeProductEventTime("2026-09-02T08:59:59.999Z", now)).toThrow();
  });
});
