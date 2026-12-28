import { describe, expect, it } from "vitest";
import { type Ga4Parameters, ga4PageLocation, ga4Campaign, ga4PageReferrer, ga4Payload, readGa4MeasurementId } from "./ga4";
import { GA4_EVENT_NAME } from "./funnel-event";

describe("GA4 boundary", () => {
  it("accepts only GA4 measurement IDs", () => {
    expect(readGa4MeasurementId("G-WKSF9KP5QW")).toBe("G-WKSF9KP5QW");
    expect(readGa4MeasurementId(" G-HPXFR0PQP0 ")).toBe("G-HPXFR0PQP0");
    for (const value of [undefined, "", "UA-12345-1", "GTM-M7L3HQ7Z", "g-wksf9kp5qw", "G-<script>"]) expect(readGa4MeasurementId(value)).toBe("");
  });

  it.each([
    ["/", "https://kyaa.io/", "home"],
    ["/elina", "https://kyaa.io/elina", "creator"],
    ["/c/elina/verify/questions", "https://kyaa.io/c/elina/verify/questions", "verification"],
    ["/passports/95800000-0000-4000-8000-000000000011", "https://kyaa.io/passports/:id", "passport"],
    ["/s/AbCdEf0123456789xyz", "https://kyaa.io/s/:token", "other"],
    ["/i/abc", "https://kyaa.io/i/:token", "other"],
    ["/c/elina/notices/12345", "https://kyaa.io/c/elina/notices/:id", "creator"],
    ["/my/rewards/Private%20Name", "https://kyaa.io/my/rewards/:id", "my"],
  ])("sends %s as %s", (path, location, kind) => {
    expect(ga4PageLocation("https://kyaa.io", path)?.location).toBe(location);
    if (kind !== "creator") expect(ga4PageLocation("https://kyaa.io", path)?.kind).toBe(kind);
  });

  it("does not send staff or sign-in plumbing screens", () => {
    for (const path of ["/admin/traffic", "/operator", "/api/events", "/auth/callback", "/connect/instagram"]) expect(ga4PageLocation("https://kyaa.io", path)).toBeNull();
  });

  it("keeps only another site's origin as referrer", () => {
    expect(ga4PageReferrer("https://www.instagram.com/p/abc?igshid=123", "https://kyaa.io")).toBe("https://www.instagram.com");
    expect(ga4PageReferrer("https://kyaa.io/login?returnTo=/my", "https://kyaa.io")).toBe("");
    expect(ga4PageReferrer("", "https://kyaa.io")).toBe("");
  });

  it("blanks the referrer on the way back from a sign-in provider, so the return is not a new traffic source", () => {
    for (const referrer of ["https://accounts.google.com/", "https://accounts.google.co.kr/signin", "https://appleid.apple.com/", "https://auth.privy.io/oauth/callback", "https://ACCOUNTS.GOOGLE.COM/"]) {
      expect(ga4PageReferrer(referrer, "https://kyaa.io"), referrer).toBe("");
    }
    expect(ga4PageReferrer("https://www.google.com/", "https://kyaa.io")).toBe("https://www.google.com");
    expect(ga4PageReferrer("https://t.co/abc", "https://kyaa.io")).toBe("https://t.co");
  });

  it("allows only listed parameters and values", () => {
    expect(ga4Payload("share", { method: "copy", content_type: "post" })).not.toBeNull();
    expect(ga4Payload("fan_verification_submit", { outcome: "failed", score: 1 })).not.toBeNull();
    expect(ga4Payload("share", { method: "copy", content_type: "post", url: "https://kyaa.io/x" })).toBeNull();
    expect(ga4Payload("login", { method: "google", email: "a@b.c" })).toBeNull();
    expect(ga4Payload("fan_verification_submit", { outcome: "failed", score: 7 })).toBeNull();
    expect(ga4Payload("post_create", { board: "fan", creator: "elina" })).toBeNull();
    expect(ga4Payload("purchase", {})).toBeNull();
  });

  it("passes only kyaa's reminder campaign to GA4, as fixed values", () => {
    expect(ga4Campaign("?utm_source=email&utm_medium=reminder&utm_campaign=raffle-1125-d1&utm_content=cta&email=a%40b.c"))
      .toEqual({ campaign_source: "email", campaign_medium: "reminder", campaign_name: "raffle-1125-d1" });
    for (const search of ["", "?utm_source=email&utm_medium=reminder&utm_campaign=other", "?utm_source=x&utm_medium=reminder&utm_campaign=raffle-1125-d1", "?utm_source=email&utm_medium=outreach&utm_campaign=raffle-1125-d1"]) {
      expect(ga4Campaign(search), search).toBeNull();
    }
  });

  it("passes a paid ad's source, medium and campaign name to GA4 and nothing else", () => {
    expect(ga4Campaign("?utm_source=google&utm_medium=paid&utm_campaign=raffle-1125_ph&utm_content=123&utm_term=2410&gclid=Cj0KCQiAexample"))
      .toEqual({ campaign_source: "google", campaign_medium: "paid", campaign_name: "raffle-1125_ph" });
    expect(ga4Campaign("?utm_source=X&utm_medium=Paid&utm_campaign=Raffle-X-Ads"))
      .toEqual({ campaign_source: "x", campaign_medium: "paid", campaign_name: "raffle-x-ads" });
    for (const search of [
      "?utm_source=someone&utm_medium=paid&utm_campaign=raffle-1125",
      "?utm_source=x&utm_medium=kol&utm_campaign=raffle-1125",
      "?utm_source=x&utm_medium=paid",
      "?utm_source=x&utm_medium=paid&utm_campaign=a%40b.c",
      "?utm_source=x&utm_medium=paid&utm_campaign=member-821012345678",
      "?gclid=Cj0KCQiAexample",
    ]) expect(ga4Campaign(search), search).toBeNull();
  });

  it("has a parameter list for every GA4 name the self ledger maps to, except comment_create", () => {
    for (const name of Object.values(GA4_EVENT_NAME)) {
      if (name === "comment_create") continue;
      expect(ga4Payload(name, {}), name).not.toBeNull();
    }
  });

  it("accepts the Chemi daypart events with enumerated values only", () => {
    expect(ga4Payload("chemi_daypart_open", { period: "night" })).not.toBeNull();
    expect(ga4Payload("chemi_daypart_open", { period: "dawn" })).toBeNull();
    expect(ga4Payload("chemi_daypart_revisit", { opened: 2 })).not.toBeNull();
    expect(ga4Payload("chemi_daypart_revisit", { opened: 4 })).toBeNull();
    expect(ga4Payload("chemi_daypart_open", { period: "night", character: "elina" })).toBeNull();
  });
});

describe("popup stamp privacy", () => {
  it("attributes only a matching offline booth campaign without copying the query", () => {
    const path = "/events/popup/winter-2026";
    const search = "?code=AB7K&member=private&utm_source=popup_qr&utm_medium=offline&utm_campaign=winter-2026&utm_content=booth5";
    expect(ga4Campaign(search, path)).toEqual({
      campaign_source: "popup_qr", campaign_medium: "offline", campaign_name: "winter-2026", campaign_content: "booth5",
    });
    expect(ga4Campaign(search, "/events/popup/other")).toBeNull();
    for (const invalid of ["AB7K", "booth21", "booth0", "booth5-private"]) {
      expect(ga4Campaign(search.replace("booth5", invalid), path)).toBeNull();
    }
  });

  it("rejects extra fields, identifiers, codes and unknown outcomes", () => {
    const params = { tour: "winter-2026", booth: 2, method: "code", result: "ok" };
    expect(ga4Payload("popup_stamp_checkin", params)?.parameters).toEqual(params);
    expect(ga4Payload("popup_stamp_entry", { tour: params.tour })?.parameters).toEqual({ tour: params.tour });
    const privateFields: Ga4Parameters[] = [
      { code: "AB7K" }, { memberId: "private" }, { tour: "AB7K" }, { tour: "123456789" }, { tour: "a@b.c" },
    ];
    for (const unsafe of privateFields) {
      expect(ga4Payload("popup_stamp_entry", { tour: params.tour, ...unsafe })).toBeNull();
      expect(ga4Payload("popup_stamp_checkin", { ...params, ...unsafe })).toBeNull();
    }
    const invalidFields: Ga4Parameters[] = [{ booth: 21 }, { booth: "AB7K" }, { method: "secret" }, { result: "unknown" }];
    for (const unsafe of invalidFields) {
      expect(ga4Payload("popup_stamp_checkin", { ...params, ...unsafe })).toBeNull();
    }
  });
});
