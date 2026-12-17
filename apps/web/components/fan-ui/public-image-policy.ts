import { resolveCreatorImage } from "./creator-image-config";

/** Only explicitly registered public CMS paths use the shared image optimizer. */
export const publicImageRemotePatterns = ["kyaa.io", "dev.kyaa.io", "staging.kyaa.io"].map((hostname) => ({
  protocol: "https" as const, hostname, port: "", pathname: "/public-assets/cms-assets/**", search: "",
}));

export function bypassImageOptimization(source: string): boolean {
  if (source.startsWith("/")) return false;
  try {
    const url = new URL(source);
    return !publicImageRemotePatterns.some((pattern) =>
      url.protocol === "https:" && url.hostname === pattern.hostname &&
      !url.port && !url.username && !url.password && !url.search && !url.hash &&
      url.pathname.startsWith(pattern.pathname.slice(0, -2)));
  } catch {
    return true;
  }
}

// Compatibility for consumers measuring the standard square profile crop.
export function creatorCropScale(slug: string): number {
  return resolveCreatorImage({ slug, src: undefined }).crop.scale;
}

/** 홈 배너 그림 칸(home-hero-banner.module.css): 1440+ 680px(배너 1360의 50%), 1024~1439 배너 폭의 50%, 768~1023 56%, 모바일은 배너 전체(정사각, 좌우 16). */
export function homeHeroSizes(): string {
  return "(min-width: 1440px) 680px, (min-width: 1024px) calc((100vw - 64px) * 0.5), (min-width: 768px) calc((100vw - 64px) * 0.56), calc(100vw - 32px)";
}

/** GGGI 캠페인 그림도 같은 칸이다. */
export function homeHeroCampaignSizes(): string {
  return homeHeroSizes();
}
