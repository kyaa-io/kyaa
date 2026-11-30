import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const worker = readFileSync(resolve(process.cwd(), "public/sw.js"), "utf8");

describe("localized notification service worker", () => {
  it("stores a validated locale with the notification and localizes fallbacks", () => {
    expect(worker).toContain('payload.locale === "en" ? "en" : "ko"');
    expect(worker).toContain('data: { notificationId, locale }');
    expect(worker).toContain('"kyaa notification"');
    expect(worker).toContain('"Review your new notification."');
  });

  it("preserves locale for both id and no-id notification clicks", () => {
    expect(worker).toContain('`/notifications?open=${encodeURIComponent(id)}&locale=${locale}`');
    expect(worker).toContain('`/notifications?locale=${locale}`');
    expect(worker).toContain("client.navigate(target)");
    expect(worker).toContain("clients.openWindow(target)");
  });

  it("shows the server's wording for a digest push and opens it through the click-recording route", () => {
    expect(worker).toContain("payload.digestId");
    expect(worker).toContain("tag: `digest:${digestId}`");
    expect(worker).toContain("`/api/public/web-push/click/${digestId}`");
  });
});
