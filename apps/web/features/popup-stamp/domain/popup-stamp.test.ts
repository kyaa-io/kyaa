import { describe, expect, it } from "vitest";
import { popupStampCodeFromQr, popupStampCodeSchema } from "./popup-stamp";

const origin = "https://kyaa.io";
describe("pop-up stamp codes", () => {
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
