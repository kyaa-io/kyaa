import { describe, expect, it } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
import { fanPageReturnLabel } from "./fanpage-return-copy";

describe("fan page return label", () => {
  it.each(APP_LOCALES)("names the creator in %s", (locale) => {
    const label = fanPageReturnLabel(locale, "Aya Mohammed");
    expect(label).toContain("Aya Mohammed");
    expect(label).not.toMatch(/\{|undefined/);
  });
  it("reads as the product copy in Korean and English", () => {
    expect(fanPageReturnLabel("ko", "KARA")).toBe("KARA 팬페이지로");
    expect(fanPageReturnLabel("en", "KARA")).toBe("Back to KARA fan page");
  });
});
