import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { PAST_EVENT_AD_IDS } from "../../past-events/domain";
import { PD_SHORTS_BANNER_ID } from "../../home/domain/pd-shorts-banner";
import { clientProductEventV1Schema } from "./product-event";

const base = {
  schemaVersion: 1, anonymousSessionId: "anonymous-session-0001", occurredAt: "2026-11-29T10:00:00.000Z", source: "web.outbound",
  idempotencyKey: "ad-view:test-0001", celebrityId: null, liveEventId: null, benefitId: null, missionId: null,
} as const;
const impression = (properties: Record<string, string>) => clientProductEventV1Schema.safeParse({ ...base, eventName: "ad_impression", properties }).success;
const click = (properties: Record<string, string>) => clientProductEventV1Schema.safeParse({ ...base, eventName: "outbound_link_click",
  properties: { destinationHost: "newbrand.com", campaign: "home", placement: "content", linkKind: "external", ...properties } }).success;

describe("ad event contract", () => {
  const fresh = { adId: "7f0c2b1a-1111-4222-8333-944455566677", advertiser: "newbrand", adSlot: "home_below_board" };
  it("accepts a banner nobody registered, with or without a slot name", () => {
    expect(impression(fresh)).toBe(true);
    expect(click(fresh)).toBe(true);
    expect(impression({ adId: fresh.adId, advertiser: fresh.advertiser })).toBe(true);
  });
  it("rejects shapes the database rejects", () => {
    for (const broken of [{ adId: "not-an-id" }, { adId: fresh.adId.toUpperCase() }, { advertiser: "New Brand" }, { advertiser: "a".repeat(41) }, { adSlot: "Home-Slot" }]) {
      expect(impression({ ...fresh, ...broken }), JSON.stringify(broken)).toBe(false);
    }
    expect(impression({ ...fresh, destinationHost: "newbrand.com" })).toBe(false);
    expect(click({ adSlot: "home_mid" })).toBe(false);
  });
  it("keeps one advertiser name for a banner with report history", () => {
    expect(impression({ adId: "4d095adc-f28d-48d7-96de-14482080363e", advertiser: "localvibe" })).toBe(true);
    expect(impression({ adId: "4d095adc-f28d-48d7-96de-14482080363e", advertiser: "localvibehub" })).toBe(false);
  });
  it("lists every fixed ad card in the admin report function", () => {
    const sql = readFileSync(resolve(__dirname, "../../../../../supabase/migrations/20270117910000_ad_measurement_all_slots.sql"), "utf8");
    for (const id of [PD_SHORTS_BANNER_ID, ...Object.values(PAST_EVENT_AD_IDS)]) expect(sql).toContain(`'${id}'::uuid`);
  });
});
