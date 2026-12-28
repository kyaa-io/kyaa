import { describe, expect, it } from "vitest";
import { popupStampCodeFromQr, popupStampCodeSchema, popupStampQrUrl } from "./popup-stamp";

const origin = "https://kyaa.io";
describe("pop-up stamp codes", () => {
  it("keeps the code for scanners and uses only the public position in the tags", () => {
    const url = popupStampQrUrl(origin, "holiday-2026", { position: 5, code: "AB7K" });
    expect(popupStampCodeFromQr(url, origin, "holiday-2026")).toBe("AB7K");
    expect(Object.fromEntries(new URL(url).searchParams)).toEqual({
      code: "AB7K", utm_source: "popup_qr", utm_medium: "offline", utm_campaign: "holiday-2026", utm_content: "booth5",
    });
  });
  it("reads the code from a booth QR of this site and tour", () => {
    expect(popupStampCodeFromQr("https://kyaa.io/events/popup/fleno-holiday-2026?code=ab7k", origin, "fleno-holiday-2026")).toBe("AB7K");
    expect(popupStampCodeFromQr("https://kyaa.io/events/popup/fleno-holiday-2026/?locale=ko&code=AB7K", origin, "fleno-holiday-2026")).toBe("AB7K");
  });
  it.each([
    "https://evil.example/events/popup/fleno-holiday-2026?code=AB7K",
    "https://kyaa.io/events/popup/other-tour?code=AB7K",
    "https://kyaa.io/events/popup/fleno-holiday-2026?code=AB0K",
    "AB7K",
  ])("ignores %s", value => {
    expect(popupStampCodeFromQr(value, origin, "fleno-holiday-2026")).toBeNull();
  });
  it("leaves out letters people confuse (0 O 1 I)", () => {
    for (const code of ["O123", "AB1C", "ABIC", "AB0C"]) expect(popupStampCodeSchema.safeParse(code).success).toBe(false);
    expect(popupStampCodeSchema.parse("x9zq")).toBe("X9ZQ");
  });
});
