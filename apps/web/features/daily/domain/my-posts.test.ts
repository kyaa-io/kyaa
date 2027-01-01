import { describe, expect, it } from "vitest";
import { mergeLatest, type MyItemValues } from "./my-posts";

const product: MyItemValues = { category: "food", brand: "농심", name: "너구리", linkUrl: "https://a.example", comment: "", region: "", address: "", hours: "", isAd: false };
const place: MyItemValues = { category: "place", brand: "", name: "너구리 식당", linkUrl: "", comment: "", region: "서울", address: "", hours: "", isAd: false };
const none = new Set<keyof MyItemValues>();

describe("mergeLatest", () => {
  it("keeps the creator's edits and takes the newest value elsewhere", () => {
    const merged = mergeLatest([product], none, { ...product, comment: "내 글" }, { ...product, name: "순한 너구리", comment: "남의 글" });
    expect(merged.values).toMatchObject({ name: "순한 너구리", comment: "내 글" });
    expect([...merged.own]).toEqual(["comment"]);
  });
  it("keeps the product while an edited shop address would otherwise be hidden", () => {
    const merged = mergeLatest([product], none, { ...product, linkUrl: "https://b.example" }, place);
    expect(merged.values).toMatchObject({ category: "food", brand: "농심", linkUrl: "https://b.example", name: "너구리 식당" });
    // Read again with nothing typed in between: still the creator's kind.
    expect(mergeLatest([place], merged.own, merged.values, place).values).toMatchObject({ category: "food", brand: "농심", linkUrl: "https://b.example" });
  });
  it("keeps the place while an edited address would otherwise be hidden", () => {
    expect(mergeLatest([place], none, { ...place, address: "새 주소" }, product).values).toMatchObject({ category: "place", region: "서울", address: "새 주소", name: "너구리" });
  });
  it("takes the newest kind when only shared fields were edited", () => {
    expect(mergeLatest([product], none, { ...product, comment: "내 글" }, place).values).toMatchObject({ category: "place", region: "서울", comment: "내 글" });
  });
  it("counts what was typed between two sends as the creator's edit", () => {
    const first = { ...place, region: "" }, now = { ...first, region: "제주" };
    const merged = mergeLatest([first, now], none, now, { ...first, address: "남의 주소" });
    expect(merged.values).toMatchObject({ region: "제주", address: "남의 주소" });
    expect([...merged.own]).toEqual(["region"]);
  });
  it("keeps a field typed away and back while an unanswered save had sent the other value", () => {
    expect(mergeLatest([product, { ...product, name: "순한 너구리" }], none, product, { ...product, name: "순한 너구리" }).values.name).toBe("너구리");
  });
});
