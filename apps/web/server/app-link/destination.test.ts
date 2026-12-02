import { describe, expect, it } from "vitest";
import { resolveAppLinkDestination, safeAppReturnTo } from "./destination-core";

describe("app-link destination", () => {
  it("accepts exact owned activity destinations and rejects malformed IDs", () => {
    const id = "10000000-0000-4000-8000-000000000001";
    for (const path of [`/support/${id}`, `/activities/${id}`]) {
      expect(resolveAppLinkDestination(path)).toMatchObject({ valid: true, returnTo: path, webReturnTo: "/" });
    }
    expect(resolveAppLinkDestination("/my/community-stamps")).toMatchObject({ valid: true, returnTo: "/my/community-stamps", webReturnTo: "/passports" });
    for (const prefix of ["support", "activities", "stamps"]) {
      expect(safeAppReturnTo(`/${prefix}/------------------------------------`)).toBeNull();
      expect(safeAppReturnTo(`/${prefix}/${id}?token=private`)).toBeNull();
    }
  });
  it("sends social notification links to a safe web page", () => {
    const id = "10000000-0000-4000-8000-000000000001";
    for (const returnTo of [`/messages/${id}`, `/people/${id}/friend-request?favorite=kara`]) {
      expect(resolveAppLinkDestination(returnTo)).toMatchObject({ valid: true, returnTo, webReturnTo: "/" });
    }
    expect(safeAppReturnTo("/messages/------------------------------------")).toBeNull();
    expect(safeAppReturnTo(`/people/${id}/friend-request?favorite=../private`)).toBeNull();
  });
  it.each([
    "/s/0123456789abcdef0123456789abcdef?locale=ko",
    "/c/elina/raffles?locale=en&authIntent=10000000-0000-4000-8000-000000000001",
    "/my?invite=FRIEND24#community-stamps",
    "/fans/profile-links/10000000-0000-4000-8000-000000000001?locale=ko",
    "/participation/events/10000000-0000-4000-8000-000000000001?locale=ko",
    "/participation/spaces/10000000-0000-4000-8000-000000000001",
  ])("preserves an approved same-origin destination byte-for-byte: %s", value => expect(safeAppReturnTo(value)).toBe(value));

  it.each(["https://evil.test/path", "//evil.test/path", "/api/me?token=secret", "/admin", "/open-app?returnTo=/", "/settings/kakao/callback", "/my/inquiries/private-id", "/my?next=public-value", "/my?tab=one&tab=two", "/my?tab=eyJhbGciOiJIUzI1NiJ9.abcdefghijk.signaturevalue", ["/my", "/live/show"]])("rejects external, privileged, looping, private, unknown, duplicate, or credential targets: %j", value => expect(safeAppReturnTo(value)).toBeNull());

  it("falls back home for an unsafe destination", () => {
    expect(resolveAppLinkDestination("/live/kara?locale=ko")).toMatchObject({ returnTo: "/live/kara?locale=ko", valid: true });
    expect(resolveAppLinkDestination("javascript:alert(1)")).toMatchObject({ returnTo: "/", valid: false });
    expect(resolveAppLinkDestination("/participation/events/10000000-0000-4000-8000-000000000001")).toMatchObject({ valid: true, webReturnTo: "/" });
    expect(safeAppReturnTo("/participation/events/------------------------------------")).toBeNull();
    expect(safeAppReturnTo("/participation/contexts/event/10000000-0000-4000-8000-000000000001")).toBeNull();
  });

  it("returns a fan clip link to its creator page", () => {
    expect(resolveAppLinkDestination("/c/artist/clips/10000000-0000-4000-8000-000000000001?locale=ko"))
      .toMatchObject({ valid: true, webReturnTo: "/c/artist", returnTo: "/c/artist/clips/10000000-0000-4000-8000-000000000001?locale=ko" });
  });
});
