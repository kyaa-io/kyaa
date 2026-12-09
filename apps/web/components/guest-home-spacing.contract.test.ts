import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  resolve(process.cwd(), "components/guest-home.module.css"),
  "utf8",
);
const heroCarouselSource = readFileSync(
  resolve(process.cwd(), "components/live-hero-carousel.tsx"),
  "utf8",
);
const liveStatusCss = readFileSync(
  resolve(process.cwd(), "components/live-status-indicator.module.css"),
  "utf8",
);

function declarationBlock(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`${escaped}\\s*\\{([^}]+)\\}`));
  if (!match) throw new Error(`Missing CSS selector: ${selector}`);
  return match[1].replace(/\s+/g, " ");
}

describe("guest home compact icon-only action spacing", () => {
  it("keeps adjacent header and social action targets edge-to-edge", () => {
    expect(declarationBlock(".headerActions")).toMatch(/\bgap:\s*0\b/);
    expect(declarationBlock(".socialLinks")).toMatch(/\bgap:\s*0\b/);
  });

  it("keeps social actions accessible while using quiet 20px brand marks", () => {
    const target = declarationBlock(".socialLink");
    const icon = declarationBlock(".socialLink img");

    expect(target).toMatch(/\bwidth:\s*44px\b/);
    expect(target).toMatch(/\bmin-width:\s*44px\b/);
    expect(target).toMatch(/\bheight:\s*44px\b/);
    expect(target).toMatch(/\bmin-height:\s*44px\b/);
    expect(icon).toMatch(/\bwidth:\s*20px\b/);
    expect(icon).toMatch(/\bheight:\s*20px\b/);
  });

  it("keeps identity readable and actions in their own wrapping row", () => {
    expect(declarationBlock(".celebrityInfo h3")).toContain("var(--fan-item-title-size)");
    expect(declarationBlock(".celebrityInfo h3")).not.toContain("nowrap");
    expect(declarationBlock(".celebrityActions")).toContain("flex-wrap: wrap");
    expect(declarationBlock(".celebrityFanLink")).toMatch(/min-height:\s*44px/);
    expect(declarationBlock(".fanCount")).toContain("var(--muted)");
    expect(liveStatusCss).toContain("prefers-reduced-motion: reduce");
  });

  it("keeps the hero status outline visible without adding a filled surface", () => {
    const status = declarationBlock(".liveStatus");

    expect(status).toMatch(
      /\bborder:\s*1px\s+solid\s+color-mix\(in srgb, var\(--color-accent\) 92%, transparent\)/,
    );
    expect(status).not.toMatch(/\bbackground(?:-color)?:/);
  });

  it("uses a quieter hierarchy in the signed-in Passport summary", () => {
    expect(declarationBlock(".signedInGreeting h2")).toMatch(
      /\bfont-weight:\s*var\(--fan-heading-weight\)/,
    );
    expect(declarationBlock(".summarySectionHeader > span")).toMatch(
      /\bfont-weight:\s*var\(--fan-item-title-weight\)/,
    );

    expect(declarationBlock(".ownedPassportPreview")).toMatch(/\bwidth:\s*min\(100%,\s*320px\)/);
    expect(declarationBlock(".ownedPassportLink")).toMatch(/\bwidth:\s*100%/);

    expect(declarationBlock(".summaryTextLink")).toMatch(
      /\bfont-weight:\s*var\(--fan-item-title-weight\)/,
    );
  });

  it("keeps carousel controls touch-safe and removes large sliding motion for reduced motion", () => {
    const controls = declarationBlock(".carouselControls > button");
    expect(controls).toMatch(/\bwidth:\s*44px\b/);
    expect(controls).toMatch(/\bmin-width:\s*44px\b/);
    expect(controls).toMatch(/\bheight:\s*44px\b/);
    expect(declarationBlock(".carouselPrevious")).toContain("left: var(--space-2)");
    expect(declarationBlock(".carouselNext")).toContain("right: var(--space-2)");
    expect(declarationBlock(".carouselProgress")).toMatch(/\bbottom:\s*-22px\b/);
    expect(declarationBlock(".heroViewport")).toMatch(/\btouch-action:\s*pan-y\s+pinch-zoom/);
    expect(declarationBlock(".heroTrack")).not.toMatch(/\btransition:\s*transform/);
    expect(heroCarouselSource).toContain('useEmblaCarousel({');
    expect(heroCarouselSource).toContain('ref={viewportRef}');
    expect(css).toMatch(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.heroCarousel\[data-reduced-motion="true"\]\s+\.heroTrack\s*\{[^}]*transform:\s*none\s*!important/,
    );
    expect(css).toMatch(
      /@media\s*\(min-width:\s*80rem\)[\s\S]*?\.heroContent\s*\{\s*padding:\s*48px\s+48px\s+48px\s+64px/,
    );
  });
});

/* 대표 11/30(196132) "이쪽 화면도 10%만 전체적으로 사이즈 줄여주면": 1024px 이상 홈 첫 화면의 크기가 예전 값으로 되돌아가지 않게 고정한다. */
describe("PC home first screen stays compact", () => {
  const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const pc = (path: string) => {
    const [, ...blocks] = read(path).split("@media (width >= 64rem) {");
    return blocks.join("\n").replace(/\s+/g, " ");
  };

  it("caps the hero at 344px and its title at the 32px token", () => {
    expect(pc("components/guest-home.module.css")).toContain(".heroCarousel:not([data-compact]) .heroViewport { height: clamp(272px, 25vw, 344px); }");
    expect(read("components/fan-ui/fan-hero-title.module.css")).toContain("font-size: clamp(var(--fan-h1-size), 2.25vw, var(--fan-number-size-wide))");
    expect(read("components/home-entry-cards/home-hero-banner.tsx")).toContain("className={titleStyles.title}");
  });

  it("keeps 40px ranking rows with a 44px touch target and 16px card padding", () => {
    const card = pc("features/rankings/ui/home-ranking-card.module.css");
    expect(card).toContain("--rank-row-height: var(--space-10); --rank-avatar-size: var(--space-6);");
    expect(card).toContain("padding: var(--space-4)");
    expect(read("features/rankings/ui/ranking-rows.module.css")).toContain("inset: min(0px, calc((var(--rank-row-height, 48px) - var(--min-target)) / 2)) 0");
  });

  it("shrinks by token steps, never by zooming the page", () => {
    for (const path of ["components/guest-home.module.css", "features/rankings/ui/home-ranking-card.module.css", "features/rankings/ui/ranking-board.module.css"]) {
      expect(pc(path)).not.toMatch(/\bzoom:|scale\(0?\.\d/);
    }
  });
});
