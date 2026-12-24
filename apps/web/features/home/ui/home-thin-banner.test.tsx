import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, expect, it } from "vitest";
import type { HomeBanner } from "@/features/home/domain/home-banner";

import { PD_SHORTS_BANNER_ID } from "@/features/home/domain/pd-shorts-banner";

import { ThinBanner } from "./home-thin-banner";

const asset = (w: number, h: number) => ({ id: "22222222-2222-4222-8222-222222222222", url: "/a.webp", width: w, height: h, mimeType: "image/webp", revision: 1 });
const banner = (extra: Partial<HomeBanner>): HomeBanner => ({ id: "11111111-1111-4111-8111-111111111111", kind: "announcement", celebrityId: null, title: "얇은 배너", description: "", ctaLabel: "보기", href: "/events", alt: "배너 그림",
  desktopImage: asset(2720, 240), mobileImage: asset(716, 180), ...extra });
afterEach(cleanup);

it("draws one picture, no words over it, the whole strip as the link, with no frame or fill of its own", () => {
  const { container } = render(<ThinBanner banner={banner({})} locale="ko" />);
  const link = screen.getByRole("link");
  expect(link.getAttribute("href")).toBe("/events?locale=ko");
  expect(link.textContent).toBe("");
  expect(screen.getByAltText("배너 그림")).toHaveAttribute("src", "/a.webp");
  expect(container.querySelector("source")).toHaveAttribute("media", "(min-width: 64rem)");
});

it("marks an advertisement and opens an outside link in a new tab as sponsored", () => {
  render(<ThinBanner banner={banner({ category: "ad", href: "https://example.com/promo" })} locale="ko" />);
  const link = screen.getByRole("link");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link.getAttribute("rel")).toContain("sponsored");
  expect(link).toHaveTextContent("광고");
});

it("draws the home-mid size with the phone artwork under 768 and the wide artwork from 768", () => {
  const mid = { desktopImage: asset(2720, 320), mobileImage: asset(1432, 512) };
  const plain = render(<ThinBanner banner={banner(mid)} locale="ko" size="home-mid" />);
  expect(plain.container.querySelector("[data-home-thin-banner]")).toHaveAttribute("data-banner-size", "home-mid");
  expect(plain.container.querySelector("source")).toHaveAttribute("media", "(min-width: 48rem)");
  expect(plain.container.querySelector("img")).toHaveAttribute("width", "1432");
});

it("sizes the home-mid box by the pictures it shows, so an older taller picture is not cropped", () => {
  const { container } = render(<ThinBanner banner={banner({ desktopImage: asset(2720, 480), mobileImage: asset(1432, 640) })} locale="ko" size="home-mid" />);
  const strip = container.querySelector<HTMLElement>("[data-home-thin-banner]")!;
  expect(strip.style.getPropertyValue("--strip-narrow-ratio")).toBe("1432 / 640");
  expect(strip.style.getPropertyValue("--strip-wide-ratio")).toBe("2720 / 480");
  const thin = render(<ThinBanner banner={banner({})} locale="ko" />);
  expect(thin.container.querySelector<HTMLElement>("[data-home-thin-banner]")!.style.getPropertyValue("--strip-wide-ratio")).toBe("");
});

it("keeps the 덕질배너1 mid box fixed: the home-mid ratio variables never reach it, whatever size its pictures are", () => {
  const { container } = render(<ThinBanner banner={banner({ desktopImage: asset(2720, 320), mobileImage: asset(1432, 512) })} locale="ko" size="mid" />);
  const strip = container.querySelector<HTMLElement>("[data-home-thin-banner]")!;
  expect(strip).toHaveAttribute("data-banner-size", "mid");
  expect(strip.className).toMatch(/stripMid/);
  expect(strip.className).not.toMatch(/stripHomeMid/);
  expect(strip.getAttribute("style")).toBeNull();
});

it("draws the side size with only the PC artwork, loaded from 1280px", () => {
  const { container } = render(<ThinBanner banner={banner({ desktopImage: asset(720, 1200), mobileImage: asset(716, 320) })} locale="ko" size="side" />);
  expect(container.querySelector("[data-home-thin-banner]")).toHaveAttribute("data-banner-size", "side");
  expect(container.querySelector("source")).toHaveAttribute("media", "(min-width: 80rem)");
  expect(container.querySelector("source")).toHaveAttribute("srcset", "/a.webp");
  expect(container.querySelector("img")).not.toHaveAttribute("src");
  expect(container.querySelector("img")).toHaveAttribute("width", "720");
  expect(container.querySelector("img")).toHaveAttribute("height", "1200");
  expect(screen.getByRole("link").getAttribute("href")).toBe("/events?locale=ko");
});

it.each(["https://x.com/kyaa_app/status/2122644458340745250", "/assets/shorts.mp4"])(
  "opens the Korean notice from the sidebar when the banner stores %s",
  href => {
    render(<ThinBanner banner={banner({ id: PD_SHORTS_BANNER_ID, href })} locale="ko" size="sidebar-ad" sponsored adPlacement="groups_sidebar" />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/notices/kyaa-wave-na-pd-video-1117?locale=ko");
    expect(link).toHaveTextContent("영상 보고 댓글 남기기");
    expect(link).not.toHaveAttribute("target");
    expect(link).not.toHaveAttribute("data-outbound-kind");
    // The shared tracker counts the click from these marks (outbound-link-tracker.test: ad to our own screen).
    const strip = link.closest("[data-ad-banner]")!;
    expect(strip).toHaveAttribute("data-ad-banner", PD_SHORTS_BANNER_ID);
    expect(strip).toHaveAttribute("data-ad-placement", "groups_sidebar");
  },
);

it("marks an advertisement with its id and slot, and leaves other banners unmeasured", () => {
  const ad = render(<ThinBanner banner={banner({ category: "ad", placement: "dukjil_side_2" })} locale="ko" size="side" />);
  expect(ad.container.querySelector("[data-ad-banner]")).toHaveAttribute("data-ad-placement", "dukjil_side_2");
  ad.unmount();
  const rail = render(<ThinBanner banner={banner({ category: "ad", placement: "dukjil_side_2" })} locale="ko" size="side" adPlacement="board_side" />);
  expect(rail.container.querySelector("[data-ad-banner]")).toHaveAttribute("data-ad-placement", "board_side");
  rail.unmount();
  const plain = render(<ThinBanner banner={banner({ placement: "dukjil_side" })} locale="ko" size="side" />);
  expect(plain.container.querySelector("[data-ad-banner],[data-ad-placement]")).toBeNull();
});

it("keeps the 광고 가로 배너 tall enough to read the product: 390 358×160 (716/320, min 160), 768+ min 192, artwork anchored right", () => {
  const css = readFileSync(resolve(__dirname, "home-thin-banner.module.css"), "utf8");
  expect(css).toMatch(/\.stripAd \.link \{[^}]*aspect-ratio: 716 \/ 320; min-height: 160px;/);
  expect(css).toMatch(/@media \(min-width: 48rem\) \{\s*\.stripAd \.link \{[^}]*min-height: 192px;/);
  expect(css).toContain(".stripAd .link picture img { object-position: right center; }");
  const { container } = render(<ThinBanner banner={banner({ category: "ad", placement: "home_below_board" })} locale="ko" size="below-ranking-ad" />);
  expect(container.querySelector("[data-banner-size=below-ranking-ad]")).not.toBeNull();
});

it("lays the 광고 가로 배너 out as copy left, one full-bleed product picture right, with one fixed text step and no edge fill or mask", () => {
  const css = readFileSync(resolve(__dirname, "home-thin-banner.module.css"), "utf8");
  const ad = css.slice(css.indexOf(".stripAd {"), css.indexOf(".sidebarAd {"));
  // The artwork is one picture over the whole strip anchored right: scaled evenly, never stretched, never copied sideways.
  expect(ad).toMatch(/\.stripAd picture \{ position: absolute; inset: 0; z-index: -1; \}/);
  expect(ad).not.toMatch(/adFill|border-image|mask-image|ad-edge-fade|ad-fill/);
  // Text steps come from the FanText roles only, so no width changes a font size.
  expect(ad).not.toMatch(/font-size|clamp\(|\dvw/);
  // An explicit width keeps the 160px minimum height from widening the card past a 320px screen through the 716/320 ratio.
  expect(ad).toMatch(/\.stripAd \.link \{[^}]*min-height: 160px; inline-size: 100%;/);
  // 768+: same structure, copy column capped so it never reaches the product.
  expect(ad).toMatch(/@media \(min-width: 48rem\) \{\s*\.stripAd \.link \{[^}]*min-height: 192px;[^}]*\}\s*\.stripAd \.adCopy \{ inline-size: min\(50%, 26rem\);/);
});

it("keeps the 광고 가로 배너 copy to tag, a 2-line title and a description, with the artwork as the only picture", () => {
  const { container } = render(<ThinBanner banner={banner({ category: "ad", placement: "home_below_board", title: "안동 참마 요거트", ctaLabel: "53% 특가 만나보기" })} locale="ko" size="below-ranking-ad" />);
  expect(container.querySelectorAll("picture")).toHaveLength(1);
  expect(container.querySelector("[aria-hidden=true]")).toBeNull();
  expect(container.querySelector("[data-fan-text=item]")).toHaveTextContent("안동 참마 요거트");
  expect(container.querySelector("[data-fan-text=meta]")).toHaveTextContent("53% 특가 만나보기");
});

const art = (id: string, w: number, h: number) => ({ id, url: `/${id}.jpg`, width: w, height: h, mimeType: "image/jpeg", revision: 1 });
const sponsor = (extra: Partial<HomeBanner> = {}) => banner({ category: "ad", href: "https://example.com", title: "칠사 CHILLSA", ctaLabel: "쇼핑하기",
  desktopImage: art("33333333-3333-4333-8333-333333333331", 2720, 384), mobileImage: art("33333333-3333-4333-8333-333333333332", 1432, 640),
  squareImage: art("33333333-3333-4333-8333-333333333333", 1200, 1200), portraitImage: art("33333333-3333-4333-8333-333333333334", 720, 1200), ...extra });

it("fills a borrowed band with the wide picture from 1024 and the landscape picture below, words on the left", () => {
  const { container } = render(<ThinBanner banner={sponsor()} locale="ko" size="borrowed-ad" adPlacement="home_mid" />);
  expect(container.querySelector("[data-home-thin-banner]")).toHaveAttribute("data-banner-art", "band");
  expect(container.querySelector("source")).toHaveAttribute("srcset", "/33333333-3333-4333-8333-333333333331.jpg");
  expect(container.querySelector("source")).toHaveAttribute("media", "(min-width: 64rem)");
  const css = readFileSync(resolve(__dirname, "home-thin-banner.module.css"), "utf8");
  // 768~1023 keeps the landscape picture in the 390 box, so the big product of the wide picture never sits under the copy.
  expect(css).toMatch(/@media \(min-width: 48rem\) and \(max-width: 63\.98rem\) \{ \.stripAd\.borrowedBand \.link \{ aspect-ratio: 716 \/ 320; \} \}/);
  // From 1024 a band narrower than 1360 crops the wide picture around 53%, keeping the product (640-1160 of 1360) right of the 416 copy column.
  expect(css).toMatch(/@media \(min-width: 64rem\) \{ \.stripAd\.borrowedBand \.link picture img \{ object-position: 53% center; \} \}/);
  expect(container.querySelector("img")).toHaveAttribute("src", "/33333333-3333-4333-8333-333333333332.jpg");
  expect(screen.getByRole("link")).toHaveTextContent("칠사 CHILLSA");
});

it("keeps the words-left card for a borrowed ad that only has a tall picture", () => {
  const tall = art("44444444-4444-4444-8444-444444444444", 720, 1200);
  const { container } = render(<ThinBanner banner={banner({ category: "ad", desktopImage: tall, mobileImage: null })} locale="ko" size="borrowed-ad" />);
  expect(container.querySelector("[data-home-thin-banner]")).not.toHaveAttribute("data-banner-art");
  expect(container.querySelector("img")).toHaveAttribute("height", "1200");
});

it("shows the portrait picture in the side column with the copy at its bottom on a dark shade, and the square one in the sidebar card", () => {
  const side = render(<ThinBanner banner={sponsor()} locale="ko" size="side" />);
  expect(side.container.querySelector("source")).toHaveAttribute("srcset", "/33333333-3333-4333-8333-333333333334.jpg");
  expect(side.container.querySelector("[data-home-thin-banner]")).toHaveAttribute("data-banner-art", "side-copy");
  expect(side.getByRole("link")).toHaveTextContent("쇼핑하기");
  const css = readFileSync(resolve(__dirname, "home-thin-banner.module.css"), "utf8");
  const copy = css.slice(css.indexOf(".stripSide .sideCopy {"), css.indexOf(".stripSide .sideCopy > strong"));
  // Full column width (not the 390 band's narrow copy column), bottom-anchored, white words on the shared hero shade; the box stays 3:5.
  expect(copy).toMatch(/inset: auto 0 0;[\s\S]*inline-size: 100%;[\s\S]*var\(--color-home-hero-shade\)[\s\S]*color: var\(--color-surface\);/);
  expect(css).toMatch(/\.stripSide \.link \{ aspect-ratio: 3 \/ 5;/);
  side.unmount();
  const rail = render(<ThinBanner banner={sponsor()} locale="ko" size="sidebar-ad" />);
  expect(rail.container.querySelector("img")).toHaveAttribute("src", "/33333333-3333-4333-8333-333333333333.jpg");
});

it("keeps an older side picture (words drawn in) without copy over it", () => {
  const tall = art("44444444-4444-4444-8444-444444444444", 720, 1200);
  const { container } = render(<ThinBanner banner={banner({ category: "ad", desktopImage: tall, mobileImage: null })} locale="ko" size="side" />);
  expect(container.querySelector("[data-home-thin-banner]")).not.toHaveAttribute("data-banner-art");
  expect(container.querySelector("source")).toHaveAttribute("srcset", "/44444444-4444-4444-8444-444444444444.jpg");
});

it("draws the sponsor's one line as words when its ratio pictures carry none, and leaves older ad cards as they were", () => {
  const band = render(<ThinBanner banner={sponsor({ description: "깊게 쓰는 시그니처 볼캡" })} locale="ko" size="borrowed-ad" />);
  expect(band.getByRole("link")).toHaveTextContent("깊게 쓰는 시그니처 볼캡");
  band.unmount();
  const older = render(<ThinBanner banner={banner({ category: "ad", description: "긴 설명", desktopImage: asset(2720, 320), mobileImage: asset(716, 216) })} locale="ko" size="below-ranking-ad" />);
  expect(older.getByRole("link")).not.toHaveTextContent("긴 설명");
});
