import { creatorImageSizes } from "./creator-image-config";
import { describe, expect, it } from "vitest";
import { bypassImageOptimization, creatorCropScale, homeHeroSizes, publicImageRemotePatterns } from "./public-image-policy";

describe("public image delivery boundary", () => {
  const host = "https://gmrykvmtmuaeswpajteq.supabase.co";
  it("optimizes only local assets and the exact public CMS buckets, never the retired Supabase hosts", () => {
    expect(bypassImageOptimization("/images/profile.webp")).toBe(false);
    for (const pattern of publicImageRemotePatterns) {
      expect(bypassImageOptimization(`https://${pattern.hostname}${pattern.pathname.slice(0, -2)}celebrities/xin/image.jpg`)).toBe(false);
      expect(pattern.search).toBe("");
    }
    for (const source of [
      `${host}/storage/v1/object/sign/fan-avatars/photo.webp?token=private`,
      `${host}/storage/v1/object/public/fan-avatars/photo.webp`,
      `${host}/storage/v1/object/public/cms-assets/image.jpg`,
      `${host}/storage/v1/object/public/cms-assets/image.jpg?token=private`,
      "https://other.example/image.jpg",
      "https://kyaa.io/public-assets/fan-avatars/private.webp",
      "https://staging.kyaa.io/public-assets/cms-assets/image.jpg?signature=private",
      "https://kyaa.io.evil.example/public-assets/cms-assets/image.jpg",
      "https://gmrykvmtmuaeswpajteq.supabase.co.evil.example/storage/v1/object/public/cms-assets/image.jpg",
      "https://user:pass@gmrykvmtmuaeswpajteq.supabase.co/storage/v1/object/public/cms-assets/image.jpg",
    ]) expect(bypassImageOptimization(source)).toBe(true);
  });

  it("accounts for existing crop magnification without multiplying by device DPR", () => {
    expect(creatorCropScale("xin")).toBe(1.6);
    expect(creatorCropScale("park-myungho")).toBe(2.3);
    // Approved natural-scale portrait; DPR must not restore the retired 2.45 crop.
    expect(creatorCropScale("ifewknow")).toBe(1);
    expect(creatorImageSizes("100px", creatorCropScale("ifewknow"))).toBe("100px");
    expect(creatorImageSizes("100px", creatorCropScale("xin"))).toBe("160px");
    expect(creatorCropScale("jenny-jeong")).toBe(1);
    expect(homeHeroSizes()).toContain("680px");
    expect(homeHeroSizes()).toMatch(/calc\(100vw - 32px\)$/);
  });
});
