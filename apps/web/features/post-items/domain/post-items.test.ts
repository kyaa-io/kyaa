import { describe, expect, it } from "vitest";
import { adminItemInputSchema, itemPhotoSrc, publicItemsSchema } from "./post-items";
import { hasPhoto, splitSourceLine } from "./source-line";

const base = { category: "fashion", name: "코듀로이 재킷", isPublic: false, isAd: false, creatorConfirmed: false } as const;
const sourceUrl = "https://www.instagram.com/elina/p/Cabc123/";
const link = (href: string) => ({ type: "paragraph", content: [{ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] }] });

describe("post items input", () => {
  it("turns empty text into null", () => {
    expect(adminItemInputSchema.parse({ ...base, brand: "  ", priceBand: "" })).toMatchObject({ brand: null, priceBand: null, linkUrl: null, lat: null });
  });
  it("needs the creator's confirmation before an item is public", () => {
    expect(adminItemInputSchema.safeParse({ ...base, isPublic: true }).success).toBe(false);
    expect(adminItemInputSchema.safeParse({ ...base, isPublic: true, creatorConfirmed: true }).success).toBe(true);
  });
  it("keeps place fields to a place and the coordinates together", () => {
    expect(adminItemInputSchema.safeParse({ ...base, address: "서울" }).success).toBe(false);
    expect(adminItemInputSchema.safeParse({ ...base, category: "place", address: "서울", lat: 37.5 }).success).toBe(false);
    expect(adminItemInputSchema.safeParse({ ...base, category: "place", address: "서울", lat: 37.5, lng: 127 }).success).toBe(true);
  });
  it("accepts only https shop links", () => {
    expect(adminItemInputSchema.safeParse({ ...base, linkUrl: "http://shop.example/a" }).success).toBe(false);
    expect(adminItemInputSchema.safeParse({ ...base, linkUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(adminItemInputSchema.safeParse({ ...base, linkUrl: "https://shop.example/a" }).success).toBe(true);
  });
});

describe("post items read", () => {
  it("accepts a post with no item and the read of a post with items", () => {
    expect(publicItemsSchema.parse({ items: [], editedAt: null, editedByKind: null, sourceUrl: null, sourcePlatform: null }).items).toEqual([]);
    const item = { id: crypto.randomUUID(), category: "place", brand: null, name: "카페", priceBand: null, linkUrl: null, comment: null, region: "성수동", address: "서울", hours: null, accessNote: null, lat: 37.5, lng: 127, isAd: false, sortOrder: 0 };
    expect(publicItemsSchema.parse({ items: [item], editedAt: "2026-12-23T19:52:15.331861+09:00", editedByKind: "kyaa", sourceUrl, sourcePlatform: "instagram" }).items).toHaveLength(1);
  });
  it("rejects a field the reader must not get", () => {
    expect(publicItemsSchema.safeParse({ items: [], editedAt: null, editedByKind: null, sourceUrl: null, sourcePlatform: null, creatorConfirmedNote: "x" }).success).toBe(false);
  });
});

describe("source line", () => {
  it("takes the address line at the end of a collected post", () => {
    const document = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "가을 산책" }] }, link(sourceUrl)] };
    const split = splitSourceLine(document);
    expect(split?.href).toBe(sourceUrl);
    expect(split?.rest.content).toHaveLength(1);
    expect(document.content).toHaveLength(2);
  });
  it("leaves a post whose last line is not a social address", () => {
    expect(splitSourceLine({ type: "doc", content: [link("https://example.com/a")] })).toBeNull();
    expect(splitSourceLine({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "끝" }] }] })).toBeNull();
  });
  it("finds a photo anywhere in the post", () => {
    expect(hasPhoto({ type: "doc", content: [{ type: "paragraph" }, { type: "image", attrs: { src: "/a.webp" } }] })).toBe(true);
    expect(hasPhoto({ type: "doc", content: [{ type: "paragraph" }] })).toBe(false);
  });
});

describe("item photo address", () => {
  it("asks Cider's image server for a small copy and leaves every other address as stored", () => {
    expect(itemPhotoSrc("https://img1.shopcider.com/product/a.jpg")).toBe("https://img1.shopcider.com/product/a.jpg?x-oss-process=image/resize,w_288");
    for (const url of ["https://img1.shopcider.com/product/a.jpg?v=2", "https://img1.shopcider.com.example/a.jpg", "https://shop.example/a.jpg", undefined]) expect(itemPhotoSrc(url)).toBe(url);
  });
});
