import { readFileSync } from "node:fs";
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { bannerFixture } from "../../e2e/banner-local/fixture";
import { ManagedHomeBanner } from "./managed-home-banner";
import styles from "./managed-home-banner.module.css";
import heroStyles from "./home-hero-banner.module.css";

const css = readFileSync("components/home-entry-cards/managed-home-banner.module.css", "utf8");
afterEach(cleanup);

describe("home banner artwork fit", () => {
  it.each([
    { category: "guide" as const, kind: "art", fit: "contain", guide: true },
    { category: "event" as const, kind: "live", fit: "cover", guide: false },
  ])("renders $category artwork in its $fit slot", ({ category, kind, fit, guide }) => {
    const { container } = render(<ManagedHomeBanner banner={{ ...bannerFixture, category }} locale="ko" />);
    const root = container.querySelector("[data-managed-home-banner]")!;
    const hero = root.querySelector("[data-home-hero-banner]")!;
    const picture = hero.querySelector(`.${heroStyles.fullImage} picture.${styles.artwork}`)!;
    expect(root.hasAttribute("data-guide-art")).toBe(guide);
    expect(hero).toHaveAttribute("data-kind", kind);
    expect(picture).toBeInTheDocument();
    expect(picture.querySelector("img")).toBeInTheDocument();
    // Check the CSS rule that actually selects this rendered image, including the guide override.
    const selector = guide ? "[data-guide-art] :is(.artwork img, .motion video)" : ":is(.artwork img, .motion video)";
    const rule = css.split("}").find((part) => part.includes(selector) && part.includes(`object-fit:${fit}`));
    expect(rule).toBeDefined();
    expect(picture.querySelector("img")!.matches(guide ? `[data-guide-art] .${styles.artwork} img` : `.${styles.artwork} img`)).toBe(true);
  });
});

describe("home banner fills its frame", () => {
  const heroCss = readFileSync("components/home-entry-cards/home-hero-banner.module.css", "utf8");
  const frameCss = readFileSync("components/guest-home.module.css", "utf8");

  it("sets the picture slot flush to the frame edge with no inner gap or box radius", () => {
    const rule = heroCss.split("}").find((part) => part.includes(".image, .fullImage {") && part.includes("position: absolute"))!;
    expect(rule).toContain("inset: 0 0 0 auto");
    expect(rule).not.toMatch(/border-radius|--pic-gap/);
  });

  it("keeps the right picture whole and clear of the next arrow from 768px, filling what is left with its stretched edge", () => {
    const kinds = '.banner:is([data-kind="live"], [data-kind="welcome"], [data-kind="mission"], [data-kind="raffle"]):not([data-full-bleed])';
    const vars = heroCss.split("}").find((part) => part.includes(`${kinds} {`) && part.includes("--art-gutter"))!;
    // 56 = next-arrow circle (14~46 from the edge) + 10, so the circle never lands on the artwork.
    expect(vars).toContain("--art-gutter: calc(var(--space-12) + var(--space-2))");
    expect(vars).toContain("container-type: size");
    expect(heroCss).toContain(`${kinds} :is(.image, .fullImage) { inset: var(--art-band) var(--art-gutter) auto auto; width: var(--art-w); height: var(--art-h); }`);
    const fill = heroCss.split("}").find((part) => part.includes(`${kinds} .mobileBackdrop::before {`))!;
    expect(fill).toMatch(/border-image: var\(--art-src\) 1 fill/);
    expect(vars).toContain("--art-src: var(--art-edge)");
    expect(heroCss).toMatch(/@media \(48rem <= width < 64rem\) \{\n {2}\.banner:is\([^)]*\)\)?:not\(\[data-full-bleed\]\) \{ --pic-w: 56%; --art-share: \.56; \}/);
    // GGGI keeps its green frame around the photo.
    expect(kinds).not.toContain("campaign");
  });

  it("fills the 768-1023 box with a portrait mobile original, sized in container units the stretched-edge border-image can use", () => {
    const tablet = css.split("@media (48rem <= width < 64rem) {")[1]!.split("\n}")[0]!;
    expect(tablet).toContain(".root[data-tablet-mobile] [data-home-hero-banner]:not([data-full-bleed]) { --art-w: calc(100cqw * var(--art-share) - var(--art-gutter)); --art-h: calc(100cqh);");
    expect(tablet).toContain("--art-src: var(--art-edge-alt, var(--art-edge))");
    expect(tablet).toMatch(/object-fit: cover; object-position: 50% 20%;/);
    // --art-h feeds border-image-outset, which rejects percentages: 100% there silently drops the edge fill.
    expect(tablet).not.toMatch(/--art-(h|band): [^;]*%/);
  });

  it("draws one neutral hairline instead of the accent ring", () => {
    const shine = frameCss.split("\n").find((line) => line.startsWith(".heroShine {"))!;
    expect(shine).toContain("var(--color-line)");
    expect(shine).not.toContain("--color-accent");
    expect(heroCss).not.toMatch(/\.banner:not\(\[data-kind="campaign"\]\)::after/);
  });
});

describe("home banner is one link (user 11/29)", () => {
  it("covers the card with a single link and only draws the button", () => {
    const { container } = render(<ManagedHomeBanner banner={{ ...bannerFixture, category: "event" }} locale="ko" />);
    const hero = container.querySelector("[data-home-hero-banner]")!;
    const links = hero.querySelectorAll("a, button");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveClass(heroStyles.cardLink!);
    expect(links[0]).toHaveTextContent(bannerFixture.ctaLabel);
    expect(hero.querySelector("[data-hero-cta]")).toHaveAttribute("aria-hidden", "true");
    const heroCss = readFileSync("components/home-entry-cards/home-hero-banner.module.css", "utf8");
    expect(heroCss).toContain(".cardLink { position: absolute; z-index: 1; inset: 0;");
  });

  it("keeps the whole picture from 768px: contain in the picture column, natural-ratio box when the text overlaps it", () => {
    const heroCss = readFileSync("components/home-entry-cards/home-hero-banner.module.css", "utf8");
    expect(heroCss).toContain("aspect-ratio: var(--art-ratio, 2 / 1);");
    expect(css).toMatch(/@media \(width >= 48rem\) \{\n {2}\.root \[data-home-hero-banner\]:is\([^\n]*\) :is\(\.artwork img, \.motion video\) \{ object-fit: contain; object-position: right center; \}/);
    const { container } = render(<ManagedHomeBanner banner={bannerFixture} locale="ko" />);
    expect(container.querySelector<HTMLElement>("[data-managed-home-banner]")!.style.getPropertyValue("--art-ratio"))
      .toBe(`${bannerFixture.desktopImage.width} / ${bannerFixture.desktopImage.height}`);
  });
});

describe("slot-wide desktop artwork (WAVE-R2-BANNER-FRAMING-R3-1222)", () => {
  const heroCss = readFileSync("components/home-entry-cards/home-hero-banner.module.css", "utf8");
  const wide = { ...bannerFixture, category: "event" as const, desktopImage: { ...bannerFixture.desktopImage, width: 3200, height: 800 } };

  it("fills the whole slot with a 4:1 original and leaves 2:1 originals in the right-column box", () => {
    const { container, rerender } = render(<ManagedHomeBanner banner={wide} locale="ko" />);
    expect(container.querySelector("[data-home-hero-banner]")).toHaveAttribute("data-wide-art", "true");
    expect(container.querySelector("[data-managed-home-banner]")).toHaveAttribute("data-wide-art", "true");
    rerender(<ManagedHomeBanner banner={{ ...wide, desktopImage: { ...wide.desktopImage, width: 1600, height: 810 } }} locale="ko" />);
    expect(container.querySelector("[data-home-hero-banner]")).not.toHaveAttribute("data-wide-art");
    // 3.43:1 (Elle) stays in the box: the threshold sits above it.
    rerender(<ManagedHomeBanner banner={{ ...wide, desktopImage: { ...wide.desktopImage, width: 2400, height: 700 } }} locale="ko" />);
    expect(container.querySelector("[data-home-hero-banner]")).not.toHaveAttribute("data-wide-art");
  });

  it("never wide-fills a full-bleed slide", () => {
    const { container } = render(<ManagedHomeBanner banner={wide} locale="ko" fullBleed />);
    expect(container.querySelector("[data-home-hero-banner]")).not.toHaveAttribute("data-wide-art");
  });

  it("overrides the box rule after it, from 768px, with cover anchored right", () => {
    const rule = '.banner[data-wide-art][data-kind] :is(.image, .fullImage) { inset: 0; width: 100%; height: 100%; }';
    expect(heroCss).toContain(rule);
    expect(heroCss.indexOf(rule)).toBeGreaterThan(heroCss.indexOf(".mobileBackdrop::before {"));
    expect(css).toContain('.root[data-wide-art] [data-home-hero-banner]:is([data-kind="live"], [data-kind="mission"], [data-kind="raffle"]) :is(.artwork img) { object-fit: cover; object-position: right center; }');
  });
});
