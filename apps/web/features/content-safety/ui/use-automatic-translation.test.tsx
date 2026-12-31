import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetTranslationUnavailableForTest, TranslatedText } from "./use-automatic-translation";

const context = vi.hoisted(() => ({
  auth: { ready: true, authenticated: true, user: { id: "reader" }, getAccessToken: vi.fn(async () => "token") },
  session: { ready: true, ownerId: "reader", generation: 100 },
}));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => context.auth }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => context.session }));
beforeEach(() => {
  context.auth.authenticated = true; context.auth.user = { id: "reader" }; context.auth.getAccessToken.mockResolvedValue("token");
  context.session.ownerId = "reader"; context.session.generation += 1;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); resetTranslationUnavailableForTest(); });

describe("automatic display translation", () => {
  it("keeps manual translation available when visibility cannot be observed", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    const fetcher = vi.fn().mockResolvedValue(Response.json({ translatedText: "Manual fallback", cached: false })); vi.stubGlobal("fetch", fetcher);
    render(<TranslatedText text="수동 번역 대상" locale="en" />);
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Translate" }));
    await screen.findByText("Manual fallback");
  });
  it("waits for visibility and rechecks visibility after a source change", async () => {
    const observers: Array<IntersectionObserverCallback> = [];
    vi.stubGlobal("IntersectionObserver", class { constructor(callback: IntersectionObserverCallback) { observers.push(callback); } observe() {} disconnect() {} });
    const fetcher = vi.fn().mockImplementation(async () => Response.json({ translatedText: "Translated", cached: false })); vi.stubGlobal("fetch", fetcher);
    const { rerender } = render(<TranslatedText text="한국어 게시글" locale="en" />);
    expect(fetcher).not.toHaveBeenCalled();
    await act(async () => observers.at(-1)!([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    await screen.findByText("Translated"); expect(fetcher).toHaveBeenCalledTimes(1);
    rerender(<TranslatedText text="새로운 한국어 게시글" locale="en" />);
    await act(async () => {}); expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => observers.at(-1)!([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver));
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(2));
  });
  it("coalesces identical visible requests and keeps original view selected", async () => {
    const fetcher = vi.fn().mockImplementation(async () => Response.json({ translatedText: "Translated caption", cached: true })); vi.stubGlobal("fetch", fetcher);
    const view = () => <><TranslatedText text="같은 외부 캡션" locale="en" /><TranslatedText text="같은 외부 캡션" locale="en" /></>;
    const { rerender } = render(view());
    await screen.findAllByText("Translated caption"); expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getAllByRole("button", { name: "Show original" })[0]); rerender(view());
    await act(async () => {}); expect(screen.getByText("같은 외부 캡션")).toBeInTheDocument(); expect(fetcher).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Translate" }));
    expect(screen.getAllByText("Translated caption")).toHaveLength(2); expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("does not apply a previous account response to the next account", async () => {
    let resolveOld!: (response: Response) => void;
    const fetcher = vi.fn().mockImplementationOnce(() => new Promise<Response>(resolve => { resolveOld = resolve; }))
      .mockResolvedValue(Response.json({ translatedText: "Current account result", cached: false })); vi.stubGlobal("fetch", fetcher);
    const view = () => <TranslatedText text="계정 전환 중의 게시글" locale="en" />;
    const { rerender } = render(view()); await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    context.auth.user = { id: "reader-2" }; context.session.ownerId = "reader-2"; context.session.generation += 1;
    context.auth.getAccessToken.mockResolvedValue("new-token"); rerender(view());
    await screen.findByText("Current account result");
    await act(async () => resolveOld(Response.json({ translatedText: "Previous private result", cached: false })));
    expect(screen.queryByText("Previous private result")).not.toBeInTheDocument();
    expect(fetcher.mock.calls[1][1].headers.Authorization).toBe("Bearer new-token");
  });
  it("allows a guest to translate already displayed text without a bearer", async () => {
    context.auth.authenticated = false;
    const fetcher = vi.fn().mockImplementation(async () => Response.json({ translatedText: "Public translation", cached: true })); vi.stubGlobal("fetch", fetcher);
    render(<TranslatedText text="공개된 외부 소식" locale="en" />);
    await screen.findByText("Public translation");
    expect(fetcher.mock.calls[0][0]).toBe("/api/display-translations");
    expect(fetcher.mock.calls[0][1].headers).not.toHaveProperty("Authorization");
    expect(JSON.parse(fetcher.mock.calls[0][1].body)).toEqual({ text: "공개된 외부 소식", targetLocale: "en" });
  });
  it("renders a linked title without a nested translation button", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => Response.json({ translatedText: "Translated title", cached: true })));
    const { container } = render(<a href="/original"><TranslatedText text="번역할 제목" locale="en" controls={false} /></a>);
    await screen.findByText("Translated title"); expect(container.querySelector("a button")).toBeNull();
    expect(screen.getByText("Translated title")).toHaveAttribute("title", "번역할 제목");
  });
  it("does not keep the source shown while another request is still translating, and asks again on the next view", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(Response.json({ translatedText: "아부다비", cached: false, fallback: true, pending: true }))
      .mockResolvedValue(Response.json({ translatedText: "Abu Dhabi", cached: true })); vi.stubGlobal("fetch", fetcher);
    const first = render(<TranslatedText text="아부다비" locale="en" />);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    await act(async () => {}); first.unmount();
    render(<TranslatedText text="아부다비" locale="en" />);
    await screen.findByText("Abu Dhabi"); expect(fetcher).toHaveBeenCalledTimes(2);
  });
  const held = () => Response.json({ translatedText: "사디야트", cached: false, fallback: true, pending: true });
  it("updates a text already on screen when another view of the same text gets the translation", async () => {
    vi.useFakeTimers();
    try {
      const fetcher = vi.fn().mockImplementationOnce(async () => held())
        .mockImplementation(async () => Response.json({ translatedText: "Sadiyat", cached: true })); vi.stubGlobal("fetch", fetcher);
      const view = (card: boolean) => <><div data-testid="chip"><TranslatedText text="사디야트" locale="en" controls={false} /></div>{card && <TranslatedText text="사디야트" locale="en" controls={false} />}</>;
      const { rerender } = render(view(false));
      await wait(0);
      expect(screen.getByTestId("chip")).toHaveTextContent("사디야트");
      rerender(view(true));
      await wait(0);
      expect(fetcher).toHaveBeenCalledTimes(1);
      await wait(5_000);
      expect(screen.getAllByText("Sadiyat")).toHaveLength(2);
      rerender(view(false));
      expect(screen.getByTestId("chip")).toHaveTextContent("Sadiyat"); expect(fetcher).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
  });
  it("asks again by itself while the text stays on screen, until the translation is stored", async () => {
    vi.useFakeTimers();
    try {
      const fetcher = vi.fn().mockImplementationOnce(async () => held()).mockImplementationOnce(async () => held())
        .mockImplementation(async () => Response.json({ translatedText: "Sadiyat", cached: true })); vi.stubGlobal("fetch", fetcher);
      render(<TranslatedText text="사디야트" locale="en" controls={false} />);
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); }); expect(fetcher).toHaveBeenCalledTimes(2);
      expect(screen.getByText("사디야트")).toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(15_000); });
      expect(screen.getByText("Sadiyat")).toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(600_000); }); expect(fetcher).toHaveBeenCalledTimes(3);
    } finally { vi.useRealTimers(); }
  });
  it("stops asking once a claim must have expired, and as soon as the text leaves the screen", async () => {
    vi.useFakeTimers();
    try {
      const fetcher = vi.fn().mockImplementation(async () => held()); vi.stubGlobal("fetch", fetcher);
      const first = render(<TranslatedText text="사디야트" locale="en" controls={false} />);
      await act(async () => { await vi.advanceTimersByTimeAsync(300_000); }); expect(fetcher).toHaveBeenCalledTimes(6);
      await act(async () => { await vi.advanceTimersByTimeAsync(900_000); }); expect(fetcher).toHaveBeenCalledTimes(7);
      first.unmount(); fetcher.mockClear();
      const second = render(<TranslatedText text="사디야트" locale="en" controls={false} />);
      await act(async () => {}); second.unmount();
      await act(async () => { await vi.advanceTimersByTimeAsync(900_000); }); expect(fetcher).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });
  /** An observer the test moves itself: `scroll(visible, copy)` reports every observed copy, or one of them, as on or off screen. */
  function scrollableScreen() {
    const watched = new Map<object, IntersectionObserverCallback>();
    vi.stubGlobal("IntersectionObserver", class {
      constructor(private readonly callback: IntersectionObserverCallback) {}
      observe() { watched.set(this, this.callback); }
      disconnect() { watched.delete(this); }
    });
    return (visible: boolean, copy?: number) => act(async () => {
      [...watched.values()].filter((_, index) => copy === undefined || index === copy)
        .forEach(callback => callback([{ isIntersecting: visible } as IntersectionObserverEntry], {} as IntersectionObserver));
    });
  }
  const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  it("asks nothing while a mounted text is scrolled away, and continues the same schedule when it is back", async () => {
    vi.useFakeTimers();
    try {
      const scroll = scrollableScreen();
      const fetcher = vi.fn().mockImplementation(async () => held()); vi.stubGlobal("fetch", fetcher);
      render(<TranslatedText text="사디야트" locale="en" controls={false} />);
      await scroll(true); await wait(0); expect(fetcher).toHaveBeenCalledTimes(1);
      await scroll(false); await wait(900_000); expect(fetcher).toHaveBeenCalledTimes(1);
      await scroll(true); await wait(0); expect(fetcher).toHaveBeenCalledTimes(2);
      // The second pause (15s) follows, not the first one again, and time already waited counts.
      await wait(10_000); await scroll(false); await wait(2_000); await scroll(true);
      await wait(2_999); expect(fetcher).toHaveBeenCalledTimes(2);
      await wait(1); expect(fetcher).toHaveBeenCalledTimes(3);
      await wait(900_000); expect(fetcher).toHaveBeenCalledTimes(7);
      await scroll(false); await scroll(true); await wait(900_000); expect(fetcher).toHaveBeenCalledTimes(7);
    } finally { vi.useRealTimers(); }
  });
  it("asks once for all copies of a text, as long as any one of them is on screen", async () => {
    vi.useFakeTimers();
    try {
      const scroll = scrollableScreen();
      const fetcher = vi.fn().mockImplementation(async () => held()); vi.stubGlobal("fetch", fetcher);
      render(<><TranslatedText text="사디야트" locale="en" controls={false} /><TranslatedText text="사디야트" locale="en" controls={false} /></>);
      await scroll(true, 0); await wait(1_000); await scroll(true, 1); await wait(0);
      expect(fetcher).toHaveBeenCalledTimes(1);
      await wait(3_999); expect(fetcher).toHaveBeenCalledTimes(1);
      await wait(1); expect(fetcher).toHaveBeenCalledTimes(2);
      await scroll(false, 0); await wait(15_000); expect(fetcher).toHaveBeenCalledTimes(3);
      await scroll(false, 1); await wait(900_000); expect(fetcher).toHaveBeenCalledTimes(3);
      fetcher.mockImplementation(async () => Response.json({ translatedText: "Sadiyat", cached: true }));
      await scroll(true, 1); await wait(0); expect(fetcher).toHaveBeenCalledTimes(4);
      expect(screen.getAllByText("Sadiyat")).toHaveLength(2);
    } finally { vi.useRealTimers(); }
  });
  it("shares all six retry steps across three copies that take turns on screen", async () => {
    vi.useFakeTimers();
    try {
      const scroll = scrollableScreen();
      const fetcher = vi.fn().mockImplementation(async () => held()); vi.stubGlobal("fetch", fetcher);
      render(<>{[0, 1, 2].map(copy => <TranslatedText key={copy} text="사디야트" locale="en" controls={false} />)}</>);
      await scroll(true, 0); await wait(0);
      expect(fetcher).toHaveBeenCalledTimes(1);

      const delays = [5_000, 15_000, 30_000, 60_000, 90_000, 120_000];
      for (const [step, delay] of delays.entries()) {
        await wait(delay - 1);
        await scroll(false, step % 3);
        await scroll(true, (step + 1) % 3);
        expect(fetcher).toHaveBeenCalledTimes(step + 1);
        await wait(1);
        expect(fetcher).toHaveBeenCalledTimes(step + 2);
      }
      await scroll(false);
      await scroll(true, 1);
      await wait(900_000);
      expect(fetcher).toHaveBeenCalledTimes(7);
    } finally { vi.useRealTimers(); }
  });
  it("falls back to the original text on a 503, shows no error, and stops asking for the next texts", async () => {
    context.auth.authenticated = false;
    const fetcher = vi.fn().mockImplementation(async () => Response.json({ error: { code: "TRANSLATION_UNAVAILABLE" } }, { status: 503 })); vi.stubGlobal("fetch", fetcher);
    const first = render(<TranslatedText text="첫 번째 외부 소식" locale="en" />);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    expect(first.container.textContent).toContain("첫 번째 외부 소식");
    expect(screen.queryByRole("alert")).toBeNull();
    first.unmount();
    render(<><TranslatedText text="두 번째 외부 소식" locale="en" /><TranslatedText text="세 번째 외부 소식" locale="en" /></>);
    await act(async () => { await Promise.resolve(); });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(screen.getByText("두 번째 외부 소식")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
  it("remembers the pause after a reload of the tab: a new page makes no automatic request", async () => {
    context.auth.authenticated = false;
    const fetcher = vi.fn().mockImplementation(async () => Response.json({ error: { code: "TRANSLATION_UNAVAILABLE" } }, { status: 503 })); vi.stubGlobal("fetch", fetcher);
    const first = render(<TranslatedText text="새로고침 전 소식" locale="en" />);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    first.unmount();
    expect(Number(window.sessionStorage.getItem("kyaa:display-translation-unavailable-until"))).toBeGreaterThan(Date.now());
    render(<TranslatedText text="새로고침 뒤 소식" locale="en" />);
    await act(async () => { await Promise.resolve(); });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("still lets the reader press translate while automatic attempts are paused", async () => {
    context.auth.authenticated = false;
    const fetcher = vi.fn()
      .mockResolvedValueOnce(Response.json({ error: { code: "TRANSLATION_UNAVAILABLE" } }, { status: 503 }))
      .mockResolvedValue(Response.json({ translatedText: "Pressed translation", cached: false })); vi.stubGlobal("fetch", fetcher);
    render(<TranslatedText text="눌러서 번역할 소식" locale="en" />);
    await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByRole("button", { name: "Translate" }));
    await screen.findByText("Pressed translation");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
