import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicItems } from "../domain/post-items";
import { PostItemsProvider } from "./post-items";
import { PostLeadMedia } from "./lead-media";

afterEach(() => { cleanup(); vi.useRealTimers(); });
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

describe("a lead picture that does not load", () => {
  it("shows the notice photo's failure and retry instead of a broken cover, then the cover again", () => {
    const { container } = draw("https://www.tiktok.com/@yuna/video/7690854938997558549", null);
    fireEvent.error(container.querySelector("img:not([data-media-backdrop])")!);
    expect(screen.getByRole("status")).toHaveTextContent("사진을 불러오지 못했어요.");
    expect(container.querySelector("img")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(container.querySelector("img:not([data-media-backdrop])")).toHaveAttribute("src", image);
    expect(screen.getByRole("button", { name: "틱톡 영상 재생" })).toBeInTheDocument();
  });
  it("does the same for a first photo at a public address", () => {
    const { container } = render(<PostLeadMedia lead={{ kind: "photo", src: "/images/notices/gone.webp", alt: "수첩", width: 1312, height: 1199 }} locale="ko" newWindowLabel="새 창" />);
    fireEvent.error(container.querySelector("img")!);
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(screen.getByRole("img", { name: "수첩" })).toHaveAttribute("src", "/images/notices/gone.webp");
  });
});

describe("the TikTok player in the media column", () => {
  const href = "https://www.tiktok.com/@yuna/video/7690854938997558549";
  const start = () => { const { container } = draw(href, null); fireEvent.click(screen.getByRole("button", { name: "틱톡 영상 재생" })); return container; };
  const answer = (container: HTMLElement, type: string, value?: unknown) => act(() => { window.dispatchEvent(new MessageEvent("message", { origin: "https://www.tiktok.com", source: container.querySelector("iframe")!.contentWindow, data: { "x-tiktok-player": true, type, value } })); });
  it("offers retry and the original in place when the player does not answer", () => {
    vi.useFakeTimers();
    const container = start();
    act(() => { vi.advanceTimersByTime(7900); });
    expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
    act(() => { vi.advanceTimersByTime(200); });
    expect(screen.getByRole("link", { name: "틱톡 원본 보기" })).toHaveAttribute("href", href);
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("img:not([data-media-backdrop])")).toHaveAttribute("src", image);
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(container.querySelector("iframe")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "틱톡 원본 보기" })).toBeNull();
  });
  it("leaves a playing video alone, and offers both when the player reports an error", () => {
    vi.useFakeTimers();
    const container = start();
    answer(container, "onPlayerReady"); answer(container, "onStateChange", 1);
    act(() => { vi.advanceTimersByTime(20000); });
    expect(container.querySelector("[data-lead-player]")).toHaveAttribute("data-lead-player", "playing");
    expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
    answer(container, "onPlayerError", { errorCode: 1001 });
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
  });
});
