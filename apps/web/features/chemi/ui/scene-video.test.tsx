import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SceneVideo } from "./scene-video";

let reduce = false;
beforeEach(() => {
  reduce = false;
  sessionStorage.clear();
  vi.stubGlobal("IntersectionObserver", class {
    constructor(private callback: IntersectionObserverCallback) {}
    observe() { this.callback([{ isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver); }
    disconnect() {}
  });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce") ? reduce : false, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "canPlayType").mockReturnValue("maybe");
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    queueMicrotask(() => this.dispatchEvent(new Event("playing")));
    return Promise.resolve();
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const video = (view: ReturnType<typeof render>) => view.container.querySelector("video")!;

it("plays a once video on the first visit and leaves the still art on a revisit", async () => {
  const first = render(<SceneVideo src="/v/intro" once />);
  await act(async () => {});
  expect(video(first).getAttribute("src")).toBe("/v/intro.mp4");
  expect(video(first)).toHaveAttribute("data-playing");
  first.unmount();
  const again = render(<SceneVideo src="/v/intro" once />);
  await act(async () => {});
  expect(video(again).hasAttribute("src")).toBe(false);
  expect(video(again)).not.toHaveAttribute("data-playing");
});

it("never loads or plays under reduced motion", async () => {
  reduce = true;
  const view = render(<SceneVideo src="/v/loop" />);
  await act(async () => {});
  expect(video(view).hasAttribute("src")).toBe(false);
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
});

it("stops a loop while the banner is resting", async () => {
  const view = render(<SceneVideo src="/v/loop" paused />);
  await act(async () => {});
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  expect(video(view)).not.toHaveAttribute("data-playing");
});

it("gives up a once video that has not started in time: stops it and ignores a late playing event", async () => {
  vi.useFakeTimers();
  try {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => new Promise(() => {}));
    const onSettle = vi.fn();
    const view = render(<SceneVideo src="/v/slow" once onSettle={onSettle} />);
    await act(async () => {});
    expect(onSettle).not.toHaveBeenCalled();
    const pauses = vi.mocked(HTMLMediaElement.prototype.pause).mock.calls.length;
    await act(async () => { vi.advanceTimersByTime(2500); });
    expect(onSettle).toHaveBeenCalledTimes(1);
    expect(vi.mocked(HTMLMediaElement.prototype.pause).mock.calls.length).toBeGreaterThan(pauses);
    await act(async () => { video(view).dispatchEvent(new Event("playing")); });
    expect(video(view)).not.toHaveAttribute("data-playing");
    expect(sessionStorage.getItem("chemi-intro:/v/slow")).toBeNull();
  } finally { vi.useRealTimers(); }
});

it("tells the caller at once when play() is refused, without waiting for the start timer", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => Promise.reject(new DOMException("blocked", "NotAllowedError")));
  const onSettle = vi.fn();
  const view = render(<SceneVideo src="/v/blocked" once onSettle={onSettle} />);
  await act(async () => {});
  expect(onSettle).toHaveBeenCalledTimes(1);
  await act(async () => { video(view).dispatchEvent(new Event("playing")); });
  expect(video(view)).not.toHaveAttribute("data-playing");
});

it("does not settle while a once video is playing in time", async () => {
  vi.useFakeTimers();
  try {
    const onSettle = vi.fn();
    const view = render(<SceneVideo src="/v/fast" once onSettle={onSettle} />);
    await act(async () => {});
    expect(video(view)).toHaveAttribute("data-playing");
    await act(async () => { vi.advanceTimersByTime(10000); });
    expect(onSettle).not.toHaveBeenCalled();
    await act(async () => { video(view).dispatchEvent(new Event("ended")); });
    expect(onSettle).toHaveBeenCalledTimes(1);
  } finally { vi.useRealTimers(); }
});
