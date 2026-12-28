import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { PublicItems } from "../domain/post-items";
import { PostItemsProvider } from "./post-items";
import { PostLeadMedia } from "./lead-media";

afterEach(cleanup);
const image = "/api/public/notice-media/0b4d2f6c-6d1e-4c34-9a50-2d3f5f8f9a10";
const items: PublicItems = { items: [{ id: "00000000-0000-4000-8000-000000000003", category: "place", brand: null, name: "루브르 아부다비", region: "아부다비", priceBand: null, linkUrl: null, comment: null, address: null, hours: null, accessNote: null, lat: null, lng: null, isAd: false, sortOrder: 0 }], editedAt: null, editedByKind: "kyaa", sourceUrl: null, sourcePlatform: null };
const draw = (href: string, info: PublicItems | null = items) => render(<PostItemsProvider info={info} locale="ko" hasPhoto={false}><PostLeadMedia lead={{ kind: "cover", href, image }} locale="ko" newWindowLabel="새 창" /></PostItemsProvider>);

describe("the lead video cover", () => {
  it("opens an Instagram video on Instagram, with the item pills over the cover", () => {
    draw("https://www.instagram.com/changha/reel/DeAbCdEf123/");
    expect(screen.getByRole("link", { name: "인스타그램 원본 보기, 새 창" })).toHaveAttribute("href", "https://www.instagram.com/changha/reel/DeAbCdEf123/");
    expect(screen.getByRole("button", { name: "아이템 1" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "루브르 아부다비 · 아부다비" })).toBeInTheDocument();
  });
  it("plays a TikTok video in its own place", () => {
    const { container } = draw("https://www.tiktok.com/@yuna/video/7690854938997558549", null);
    fireEvent.click(screen.getByRole("button", { name: "틱톡 영상 재생" }));
    expect(container.querySelector("iframe")).toHaveAttribute("src", "https://www.tiktok.com/player/v1/7690854938997558549?autoplay=1");
  });
  it("shows a 9:16 cover whole in a 3:4 frame and fills the sides with its own colours", () => {
    const { container } = draw("https://www.instagram.com/changha/reel/DeAbCdEf123/", null);
    expect((container.querySelector("figure") as HTMLElement).style.getPropertyValue("--lead-ratio")).toBe("0.75");
    expect(container.querySelector("[data-media-backdrop]")).toHaveAttribute("src", image);
    expect(container.querySelector("[data-post-items-overlay]")).toBeNull();
  });
});
