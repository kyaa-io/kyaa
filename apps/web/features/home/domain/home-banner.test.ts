import { describe, expect, it } from "vitest";
import { bannerFixture } from "../../../e2e/banner-local/fixture";
import { bannerArtFor, bannerPublicationIssues, bannerSlotsByArea, homeBannerCommandSchema, homeBannerSchema, isBannerHref, localizedBannerHref, withHomeGuideBanners, withoutGuideBanners } from "./home-banner";

describe("independent home banner contract", () => {
  it("appends the home guide banners to the discovery slides without repeating any", () => {
    const discovery = [{ id: "d1", category: "event" }, { id: "g1", category: "guide" }];
    const home = [{ id: "h1", category: "announcement" }, { id: "g2", category: "guide" }, { id: "g1", category: "guide" }, { id: "g3", category: "guide" }];
    expect(withHomeGuideBanners(discovery, home).map(row => row.id)).toEqual(["d1", "g1", "g2", "g3"]);
    expect(withHomeGuideBanners([], home.slice(0, 1))).toEqual([]);
    expect(withHomeGuideBanners(discovery, [])).toEqual(discovery);
  });

  it("accepts the guide category and drops only guide banners from card lists", () => {
    expect(homeBannerSchema.shape.category.unwrap().parse("guide")).toBe("guide");
    const list = [{ id: "a", category: "announcement" }, { id: "b", category: "guide" }, { id: "c" }];
    expect(withoutGuideBanners(list).map(banner => banner.id)).toEqual(["a", "c"]);
  });
  it.each(["//evil.test", "/\\evil.test", "javascript:alert(1)", "data:text/html,hello", "http://example.test", "https://user:pass@example.test", "/path\nnext", "https:relative"])("rejects unsafe destination %s", href => {
    expect(isBannerHref(href)).toBe(false);
  });
  it("preserves internal filters and hash while selecting the active language", () => {
    expect(localizedBannerHref("/live/calendar?celebrity=elina&locale=ko#schedule", "en")).toBe("/live/calendar?celebrity=elina&locale=en#schedule");
    expect(localizedBannerHref("https://example.test/?locale=ko", "en")).toBe("https://example.test/?locale=ko");
    expect(isBannerHref("https://www.youtube.com/@elina")).toBe(true);
    expect(isBannerHref("https://www.tiktok.com/@elina")).toBe(true);
    expect(isBannerHref("https://user@example.test")).toBe(false);
  });
  it("requires both languages before publishing and never borrows an image across languages", () => {
    const ready = { title: "Title", description: "", ctaLabel: "Schedule", href: "/live/calendar", alt: "Artwork", desktopImage: bannerFixture.desktopImage, mobileImage: null, desktopVideo: null, mobileVideo: null };
    expect(bannerPublicationIssues({ kind: "regular_live", celebrityId: bannerFixture.celebrityId, localizations: { ko: ready, en: ready } })).toEqual([]);
    expect(bannerPublicationIssues({ kind: "regular_live", celebrityId: bannerFixture.celebrityId, localizations: { ko: ready, en: { ...ready, desktopImage: null } } })).toEqual(["en.desktopImage"]);
  });
  it("permits an incomplete draft but requires a creator for regular broadcasts", () => {
    const blank = { title: "", description: "", ctaLabel: "", href: "", alt: "", desktopAssetId: null, mobileAssetId: null, desktopVideo: null, mobileVideo: null };
    const command = { action: "save", id: null, expectedRevision: 0, kind: "announcement", celebrityId: null, localizations: { ko: blank, en: blank } };
    expect(homeBannerCommandSchema.safeParse(command).success).toBe(true);
    expect(homeBannerCommandSchema.safeParse({ ...command, kind: "regular_live" }).success).toBe(false);
  });
  it("rejects malformed public records and duplicate reorder ids", () => {
    expect(homeBannerSchema.safeParse({ ...bannerFixture, desktopImage: null }).success).toBe(false);
    const item = { id: bannerFixture.id, expectedRevision: 1 };
    expect(homeBannerCommandSchema.safeParse({ action: "reorder", items: [item, item] }).success).toBe(false);
  });
});

it('validates placement and category independently from existing banner kinds',()=>{
 expect(homeBannerSchema.safeParse({...bannerFixture,placement:'groups',category:'event'}).success).toBe(true);
 expect(homeBannerSchema.safeParse({...bannerFixture,placement:'private'}).success).toBe(false);
 expect(homeBannerSchema.safeParse({...bannerFixture,category:'unknown'}).success).toBe(false);
});

it('accepts the mid slots and the side slot as placements and keeps them in their own areas',()=>{
 for(const placement of ['home_mid','dukjil_mid','dukjil_side','dukjil_side_2','dukjil_side_3'])expect(homeBannerSchema.safeParse({...bannerFixture,placement}).success).toBe(true);
 expect(bannerSlotsByArea.home).toContain('home_mid');
 expect(bannerSlotsByArea.dukjil).toEqual(['dukjil_mid','dukjil_side','dukjil_side_2','dukjil_side_3']);
 expect(bannerSlotsByArea.fanpage).not.toContain('dukjil_mid');
 expect(bannerSlotsByArea.fanpage).not.toContain('dukjil_side');
 expect(bannerSlotsByArea.home).not.toContain('dukjil_side');
});

describe("bannerArtFor", () => {
  const art = (id: string, w: number, h: number) => ({ id, url: `/${id}`, width: w, height: h, mimeType: "image/jpeg", revision: 1 });
  const wide = art("00000000-0000-4000-8000-000000000001", 2720, 384);
  const landscape = art("00000000-0000-4000-8000-000000000002", 1432, 640);
  const square = art("00000000-0000-4000-8000-000000000003", 1200, 1200);
  const portrait = art("00000000-0000-4000-8000-000000000004", 720, 1200);
  it("picks the picture closest to the box ratio", () => {
    const all = { desktopImage: wide, mobileImage: landscape, squareImage: square, portraitImage: portrait };
    expect(bannerArtFor(all, 1360 / 192)).toBe(wide);
    expect(bannerArtFor(all, 358 / 160)).toBe(landscape);
    expect(bannerArtFor(all, 1)).toBe(square);
    expect(bannerArtFor(all, 3 / 5)).toBe(portrait);
  });
  it("falls back to the nearest picture there is", () => {
    expect(bannerArtFor({ desktopImage: portrait, mobileImage: null }, 7)).toBe(portrait);
    expect(bannerArtFor({ desktopImage: wide, mobileImage: landscape, squareImage: null, portraitImage: null }, 3 / 5)).toBe(landscape);
  });
});
