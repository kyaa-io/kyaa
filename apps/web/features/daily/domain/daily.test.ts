import { describe, expect, it } from "vitest";
import type { PublicItem } from "@/features/post-items/domain/post-items";
import { dailyLead } from "./daily";

let id = 0;
const item = (part: Partial<PublicItem> & Pick<PublicItem, "category" | "name">): PublicItem => ({
  id: `00000000-0000-4000-8000-${String(++id).padStart(12, "0")}`, brand: null, priceBand: null, linkUrl: null, comment: null, region: null, address: null, hours: null, accessNote: null, lat: null, lng: null, isAd: false, sortOrder: id, ...part,
});

describe("dailyLead", () => {
  const mixed = [item({ category: "beauty", name: "미스트", brand: "정샘물" }), item({ category: "food", name: "너구리" }), item({ category: "beauty", name: "립" })];

  it("takes the first item of the kind being filtered by and counts every other item", () => {
    expect(dailyLead(mixed, "food")).toEqual({ name: "너구리", isAd: false, more: 2 });
  });
  it("without a filter takes the kind the count tag names first", () => {
    expect(dailyLead(mixed, null)).toEqual({ name: "정샘물 미스트", isAd: false, more: 2 });
    expect(dailyLead([...mixed, item({ category: "place", name: "Ferrari World" })], null)).toMatchObject({ name: "Ferrari World", more: 3 });
  });
  it("writes a brand once when the name already starts with it", () => {
    expect(dailyLead([item({ category: "beauty", name: "LUNA Tip Concealer", brand: "Luna" })], null)).toEqual({ name: "LUNA Tip Concealer", isAd: false, more: 0 });
  });
  it("names a place without its @account or brand", () => {
    expect(dailyLead([item({ category: "place", name: "Desert Rose (@desertrosetourism)", brand: "x" })], null)!.name).toBe("Desert Rose");
    expect(dailyLead([item({ category: "place", name: "사막 장미 @desertrosetourism" })], null)!.name).toBe("사막 장미");
    expect(dailyLead([item({ category: "place", name: "@desertrosetourism" })], null)!.name).toBe("@desertrosetourism");
  });
  it("drops the brand of a long ad so the product stays readable", () => {
    expect(dailyLead([item({ category: "beauty", name: "AMUSE Nu Serum Tint", brand: "AMUSE", isAd: true })], null)).toMatchObject({ name: "Nu Serum Tint", isAd: true });
    expect(dailyLead([item({ category: "food", name: "볶음너구리 큰사발면", brand: "농심", isAd: true })], null)!.name).toBe("볶음너구리 큰사발면");
  });
  it("keeps the brand of a short ad label", () => {
    expect(dailyLead([item({ category: "beauty", name: "립 밤", brand: "AMUSE", isAd: true })], null)!.name).toBe("AMUSE 립 밤");
  });
  it("answers nothing for a post with no item", () => {
    expect(dailyLead([], null)).toBeNull();
    expect(dailyLead(mixed, "fashion")).toBeNull();
  });
});
