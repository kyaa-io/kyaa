// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SceneSound, SCENE_MUSIC } from "./scene-sound";

let allowed = true;
let plays: string[] = [];

beforeEach(() => {
  allowed = true;
  plays = [];
  const paused = new WeakMap<HTMLMediaElement, boolean>();
  vi.spyOn(HTMLMediaElement.prototype, "paused", "get").mockImplementation(function (this: HTMLMediaElement) { return paused.get(this) ?? true; });
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(function (this: HTMLMediaElement) { paused.set(this, true); });
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {});
  vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(function (this: HTMLMediaElement) {
    if (!allowed) return Promise.reject(new DOMException("blocked", "NotAllowedError"));
    paused.set(this, false);
    plays.push(this.getAttribute("src") ?? "");
    return Promise.resolve();
  });
});
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

const button = () => screen.getByRole("button");
const flush = () => act(async () => { await Promise.resolve(); });
const scene = () => render(<><SceneSound content="fortune" locale="ko" reveal={false} /><p>장면</p></>);

describe("장면 배경음", () => {
  it("꺼 둔 채로는 곡을 틀지 않는다", async () => {
    scene();
    await flush();
    expect(plays).toEqual([]);
    expect(button().getAttribute("aria-pressed")).toBe("false");
  });

  it("켜면 그 장면의 곡을 틀고, 끄면 멈춘다", async () => {
    scene();
    await flush();
    fireEvent.click(button());
    await flush();
    expect(plays).toEqual([SCENE_MUSIC.fortune]);
    expect(button().getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button());
    await flush();
    expect(button().getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(screen.getByText("장면"));
    expect(plays).toHaveLength(1);
  });

  it("켜 둔 설정인데 브라우저가 막으면 켜짐으로 보이지 않고, 화면의 첫 터치에서 튼다", async () => {
    localStorage.setItem("chemi.scene.sound", "on");
    allowed = false;
    scene();
    await flush();
    expect(button().getAttribute("aria-pressed")).toBe("false");
    expect(button().textContent).toBe("눌러서 소리 켜기");
    allowed = true;
    fireEvent.click(screen.getByText("장면"));
    await flush();
    expect(plays).toEqual([SCENE_MUSIC.fortune]);
    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(button().textContent).toBe("");
  });

  it("막힌 상태의 소리 버튼은 설정을 끄지 않고 튼다", async () => {
    localStorage.setItem("chemi.scene.sound", "on");
    allowed = false;
    scene();
    await flush();
    allowed = true;
    fireEvent.pointerUp(button());
    fireEvent.click(button());
    await flush();
    expect(plays).toEqual([SCENE_MUSIC.fortune]);
    expect(button().getAttribute("aria-pressed")).toBe("true");
    expect(localStorage.getItem("chemi.scene.sound")).toBe("on");
  });

  it("탭이 가려지면 멈추고 돌아오면 이어서 튼다", async () => {
    localStorage.setItem("chemi.scene.sound", "on");
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
    scene();
    await flush();
    hidden.mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    hidden.mockReturnValue(false);
    fireEvent(document, new Event("visibilitychange"));
    await flush();
    expect(plays).toEqual([SCENE_MUSIC.fortune, SCENE_MUSIC.fortune]);
  });

  it("곡을 못 받으면 켜짐으로 보이지 않고, paused 가 false 로 남아도 다음 터치에서 다시 받는다", async () => {
    localStorage.setItem("chemi.scene.sound", "on");
    scene();
    await flush();
    const song = vi.mocked(HTMLMediaElement.prototype.play).mock.contexts[0] as HTMLAudioElement;
    let broken = true;
    // 못 받은 뒤의 실제 브라우저처럼 오류가 있는데 paused 는 false 로 둔다(jsdom 에는 error 속성이 없어 이 객체에 직접 정의한다).
    Object.defineProperty(song, "error", { configurable: true, get: () => (broken ? { code: 4 } : null) });
    let paused = false;
    Object.defineProperty(song, "paused", { configurable: true, get: () => paused });
    act(() => { song.dispatchEvent(new Event("error")); });
    expect(button().getAttribute("aria-pressed")).toBe("false");
    expect(button().textContent).toBe("눌러서 소리 켜기");
    vi.mocked(HTMLMediaElement.prototype.load).mockImplementation(() => { broken = false; paused = true; });
    fireEvent.click(screen.getByText("장면"));
    await flush();
    expect(HTMLMediaElement.prototype.load).toHaveBeenCalled();
    expect(button().getAttribute("aria-pressed")).toBe("true");
  });

  it("장면을 떠나면 곡이 멈춘다", async () => {
    localStorage.setItem("chemi.scene.sound", "on");
    const view = scene();
    await flush();
    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    view.unmount();
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });
});
