import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PublicItems } from "../domain/post-items";
import { PostItemsProvider, PostItemsSection } from "./post-items";
import { PostLeadMedia } from "./lead-media";

afterEach(() => { cleanup(); vi.useRealTimers(); });
const image = "/api/public/notice-media/0b4d2f6c-6d1e-4c34-9a50-2d3f5f8f9a10";
const items: PublicItems = { items: [{ id: "00000000-0000-4000-8000-000000000003", category: "place", brand: null, name: "루브르 아부다비", region: "아부다비", priceBand: null, linkUrl: null, comment: null, address: null, hours: null, accessNote: null, lat: null, lng: null, isAd: false, sortOrder: 0 }], editedAt: null, editedByKind: "kyaa", sourceUrl: null, sourcePlatform: null };
const draw = (href: string, info: PublicItems | null = items) => render(<PostItemsProvider info={info} locale="ko" hasPhoto={false}><PostLeadMedia lead={{ kind: "cover", href, image }} locale="ko" /></PostItemsProvider>);

describe("the lead video cover", () => {
  it("plays an Instagram video in its own place, in Instagram's embed page, with the place chip over the cover", () => {
    const { container } = draw("https://www.instagram.com/changha/reel/DeAbCdEf123/");
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button", { name: "아이템 1" })).toBeNull();
    expect(screen.getByRole("button", { name: "루브르 아부다비 · 아부다비" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "인스타그램 영상 재생" }));
    const player = container.querySelector("iframe")!;
    expect(player).toHaveAttribute("src", "https://www.instagram.com/p/DeAbCdEf123/embed/");
    expect(player).toHaveFocus();
    expect(container.querySelector("[data-post-items-overlay]")).toBeNull();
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
    const { container } = render(<PostLeadMedia lead={{ kind: "photo", src: "/images/notices/gone.webp", alt: "수첩", width: 1312, height: 1199 }} locale="ko" />);
    fireEvent.error(container.querySelector("img")!);
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(screen.getByRole("img", { name: "수첩" })).toHaveAttribute("src", "/images/notices/gone.webp");
  });
});

describe("the Instagram player in the media column", () => {
  const href = "https://www.instagram.com/changha/reel/DeAbCdEf123/";
  const start = () => { const { container } = draw(href, null); fireEvent.click(screen.getByRole("button", { name: "인스타그램 영상 재생" })); return container; };
  const load = (container: HTMLElement) => fireEvent.load(container.querySelector("iframe")!);
  /** What Instagram's embed page sent when it was opened on 2026-12-29: a live post LOADING, MEASURE, MOUNTED; a deleted one LOADING only. */
  const say = (container: HTMLElement, type: string, origin = "https://www.instagram.com") => act(() => { window.dispatchEvent(new MessageEvent("message", { origin, source: container.querySelector("iframe")!.contentWindow, data: JSON.stringify({ type, details: {} }) })); });
  const state = (container: HTMLElement) => container.querySelector("[data-lead-player]")?.getAttribute("data-lead-player");
  const wait = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  it("keeps the player once its page says it holds the post, whichever of the two comes first", () => {
    vi.useFakeTimers();
    const container = start();
    say(container, "LOADING"); say(container, "MOUNTED"); load(container); wait(20000);
    expect(state(container)).toBe("shown");
    cleanup();
    const later = start();
    load(later); wait(2000); say(later, "MOUNTED"); wait(20000);
    expect(state(later)).toBe("shown");
  });
  it("brings the cover back with retry and the original when the page loads but holds no post", () => {
    vi.useFakeTimers();
    const container = start();
    say(container, "LOADING"); say(container, "MOUNTED", "https://example.com"); load(container);
    expect(state(container)).toBe("arrived");
    wait(3100);
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("img:not([data-media-backdrop])")).toHaveAttribute("src", image);
    expect(screen.getByRole("link", { name: "인스타그램 원본 보기" })).toHaveAttribute("href", href);
    expect(screen.getByRole("button", { name: "다시 시도" })).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(state(container)).toBe("loading");
  });
  it("does the same when the page does not arrive", () => {
    vi.useFakeTimers();
    start(); wait(7900);
    expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
    wait(200);
    expect(screen.getByRole("link", { name: "인스타그램 원본 보기" })).toHaveAttribute("href", href);
  });
  it("shows the way to the original once: over the cover while the video is in trouble, in the details otherwise", () => {
    vi.useFakeTimers();
    // The details name the same post by another address of it.
    const { container } = render(<PostItemsProvider info={{ ...items, sourceUrl: "https://www.instagram.com/p/DeAbCdEf123/", sourcePlatform: "instagram" }} locale="ko" hasPhoto={false}><PostLeadMedia lead={{ kind: "cover", href, image }} locale="ko" /><PostItemsSection sourceHref={null} /></PostItemsProvider>);
    const links = () => screen.getAllByRole("link", { name: /인스타그램 원본 보기/ });
    expect(links()).toHaveLength(1);
    expect(container.querySelector("[data-post-items]")).toContainElement(links()[0]);
    fireEvent.click(screen.getByRole("button", { name: "인스타그램 영상 재생" })); wait(8100);
    expect(links()).toHaveLength(1);
    expect(container.querySelector("[data-lead-trouble]")).toContainElement(links()[0]);
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(links()).toHaveLength(1);
    expect(container.querySelector("[data-post-items]")).toContainElement(links()[0]);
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
  it("brings the cover back at once when TikTok answers that it has had too many requests", () => {
    vi.useFakeTimers();
    const container = start();
    // The three messages TikTok sent for this answer on 2026-12-29.
    answer(container, "onPlayerReady"); answer(container, "onError", 1); answer(container, "onPlayerError", { errorCode: 2005, errorType: "TOO_MANY_REQUESTS" });
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "틱톡 원본 보기" })).toHaveAttribute("href", href);
  });
  it("takes a running clock as playing, and a clock at zero as not yet", () => {
    vi.useFakeTimers();
    const container = start(), player = () => container.querySelector("[data-lead-player]")?.getAttribute("data-lead-player");
    answer(container, "onPlayerReady"); answer(container, "onCurrentTime", { currentTime: 0, duration: 12 });
    expect(player()).toBe("ready");
    answer(container, "onCurrentTime", { currentTime: 0.4, duration: 12 });
    act(() => { vi.advanceTimersByTime(20000); });
    expect(player()).toBe("playing");
  });
  it("asks a ready but silent player to start muted, and brings the cover back when it still does not play", () => {
    vi.useFakeTimers();
    const container = start(), posted = vi.spyOn(container.querySelector("iframe")!.contentWindow!, "postMessage");
    act(() => { vi.advanceTimersByTime(5000); });
    answer(container, "onPlayerReady");
    act(() => { vi.advanceTimersByTime(4100); });
    expect(posted.mock.calls.map(call => (call[0] as { type: string }).type)).toEqual(["mute", "play"]);
    expect(screen.queryByRole("button", { name: "다시 시도" })).toBeNull();
    act(() => { vi.advanceTimersByTime(4000); });
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByRole("button", { name: "다시 시도" })).toHaveFocus();
    expect(screen.getByRole("link", { name: "틱톡 원본 보기" })).toHaveAttribute("href", href);
  });
  it("keeps the player when the muted start plays", () => {
    vi.useFakeTimers();
    const container = start();
    answer(container, "onPlayerReady");
    act(() => { vi.advanceTimersByTime(4100); });
    answer(container, "onStateChange", 1);
    act(() => { vi.advanceTimersByTime(20000); });
    expect(container.querySelector("[data-lead-player]")).toHaveAttribute("data-lead-player", "playing");
  });
  const sent = (container: HTMLElement) => {
    const posted = vi.spyOn(container.querySelector("iframe")!.contentWindow!, "postMessage");
    return () => posted.mock.calls.map(call => (call[0] as { type: string }).type);
  };
  it("turns the sound on once, when the video the visitor started first runs", () => {
    vi.useFakeTimers();
    const container = start(), types = sent(container);
    answer(container, "onPlayerReady"); answer(container, "onMute", true); answer(container, "onStateChange", 3);
    expect(types()).toEqual([]);
    answer(container, "onStateChange", 1); answer(container, "onCurrentTime", { currentTime: 0.4, duration: 12 });
    expect(types()).toEqual(["unMute"]);
  });
  it.each([0, 500, 1100])("leaves the video paused when the visitor pauses it %i ms after the sound came on", after => {
    vi.useFakeTimers();
    const container = start(), types = sent(container);
    answer(container, "onPlayerReady"); answer(container, "onStateChange", 1);
    act(() => { vi.advanceTimersByTime(after); });
    answer(container, "onStateChange", 2);
    act(() => { vi.advanceTimersByTime(20000); });
    expect(types()).toEqual(["unMute"]);
    // Playing again is the visitor's too: nothing more is asked of the player.
    answer(container, "onStateChange", 1);
    expect(types()).toEqual(["unMute"]);
  });
  it("sends nothing to a video nobody started", () => {
    const { container } = draw(href, null);
    expect(container.querySelector("iframe")).toBeNull();
  });
  it("does not ask for sound after the browser made the video start muted", () => {
    vi.useFakeTimers();
    const container = start(), types = sent(container);
    answer(container, "onPlayerReady"); answer(container, "onPlayerError", { errorCode: 3002 }); answer(container, "onStateChange", 1);
    expect(types()).toEqual(["mute", "play"]);
  });
  it("goes back to a muted video when the browser refuses the play with sound", () => {
    vi.useFakeTimers();
    const container = start(), types = sent(container);
    answer(container, "onPlayerReady"); answer(container, "onStateChange", 1);
    answer(container, "onPlayerError", { errorCode: 3002 });
    answer(container, "onStateChange", 1);
    expect(types()).toEqual(["unMute", "mute", "play"]);
    expect(container.querySelector("[data-lead-player]")).toHaveAttribute("data-lead-player", "playing");
  });
});
