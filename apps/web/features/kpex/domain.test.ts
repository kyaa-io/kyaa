import { describe, expect, it } from "vitest";
import { isKpexSlug, kpexAlertInputSchema } from "./domain";

describe("KPEX domain", () => {
  it("knows its own slug only", () => {
    expect(isKpexSlug("kpex")).toBe(true);
    expect(isKpexSlug("kpex2")).toBe(false);
    expect(isKpexSlug(null)).toBe(false);
  });
  it("needs consent literally true and a plain address", () => {
    expect(kpexAlertInputSchema.safeParse({ locale: "en", email: " a@b.co ", consent: true }).data?.email).toBe("a@b.co");
    expect(kpexAlertInputSchema.safeParse({ locale: "en", email: "a@b.co", consent: "true" }).success).toBe(false);
    expect(kpexAlertInputSchema.safeParse({ locale: "ko", email: "a@@b.co", consent: true }).success).toBe(false);
  });
});
