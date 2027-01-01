import { describe, expect, it } from "vitest";
import { mergeLatest, type MyItemValues } from "./my-posts";

const product: MyItemValues = { category: "food", brand: "농심", name: "너구리", linkUrl: "https://a.example", comment: "", region: "", address: "", hours: "", isAd: false };
const place: MyItemValues = { category: "place", brand: "", name: "너구리 식당", linkUrl: "", comment: "", region: "서울", address: "", hours: "", isAd: false };

describe("mergeLatest", () => {
  it("keeps the creator's edits and takes the newest value elsewhere", () => {
    const merged = mergeLatest(product, { ...product, comment: "내 글" }, { ...product, name: "순한 너구리", comment: "남의 글" });
    expect(merged.values).toMatchObject({ name: "순한 너구리", comment: "내 글" });
    expect(merged.original).toMatchObject({ name: "순한 너구리", comment: "" });
  });
  it("keeps the product while an edited shop address would otherwise be hidden", () => {
    const merged = mergeLatest(product, { ...product, linkUrl: "https://b.example" }, place);
    expect(merged.values).toMatchObject({ category: "food", brand: "농심", linkUrl: "https://b.example", name: "너구리 식당" });
    // Read again with nothing typed in between: still the creator's kind.
    expect(mergeLatest(merged.original, merged.values, place).values).toMatchObject({ category: "food", brand: "농심", linkUrl: "https://b.example" });
  });
  it("keeps the place while an edited address would otherwise be hidden", () => {
    expect(mergeLatest(place, { ...place, address: "새 주소" }, product).values).toMatchObject({ category: "place", region: "서울", address: "새 주소", name: "너구리" });
  });
  it("takes the newest kind when only shared fields were edited", () => {
    expect(mergeLatest(product, { ...product, comment: "내 글" }, place).values).toMatchObject({ category: "place", region: "서울", comment: "내 글" });
  });
});
