import { fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ListScrollReturn } from "./list-scroll-return";

let contentHeight = 0;
let resized: (() => void)[] = [];
const root = document.documentElement;

function grow(height: number) {
  contentHeight = height;
  for (const notify of [...resized]) notify();
}
function scrollToY(y: number) {
  vi.stubGlobal("scrollY", y);
  fireEvent.scroll(window);
}
const entry = (y: number, height = 3000, path = "/my") => ({ tree: 1, listPosition: { path, y, height } });

// jsdom has no layout: keep the page inside its content or the reserved height.
function layOut(y: number) {
  let top = y;
  vi.stubGlobal("scrollY", 0);
  Object.defineProperty(window, "scrollY", {
    configurable: true,
    get: () => (top = Math.min(top, Math.max(contentHeight, parseInt(root.style.minHeight) || 0) - 800)),
    set: value => { top = value; },
  });
  vi.spyOn(root, "clientHeight", "get").mockReturnValue(800);
  vi.stubGlobal("scrollTo", vi.fn((to: { top: number }) => { top = to.top; }));
}

beforeEach(() => {
  vi.useFakeTimers();
  contentHeight = 3000;
  resized = [];
  vi.spyOn(document.body, "offsetHeight", "get").mockImplementation(() => contentHeight);
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("scrollY", 0);
  vi.stubGlobal("ResizeObserver", class {
    notify: () => void;
    constructor(notify: () => void) { this.notify = notify; }
    observe() { resized.push(this.notify); }
    disconnect() { resized = resized.filter(item => item !== this.notify); }
  });
});
afterEach(() => {
  document.body.removeAttribute("style");
  history.replaceState(null, "", "/");
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("restores only the matching history entry", () => {
  history.replaceState({ tree: 1 }, "", "/my?locale=ko");
  const page = render(<main>
    <ListScrollReturn />
    <a href="/chemi" onClick={event => event.preventDefault()}><span>go</span></a>
  </main>);
  vi.stubGlobal("scrollY", 920);
  fireEvent.click(page.getByText("go"), { ctrlKey: true });
  expect(history.state).toEqual({ tree: 1 });
  fireEvent.click(page.getByText("go"));
  const state = history.state;
  expect(state).toEqual(entry(920));
  page.unmount();
  history.replaceState(state, "", "/benefits");
  render(<ListScrollReturn />).unmount();
  expect(window.scrollTo).not.toHaveBeenCalled();
  history.replaceState(state, "", "/my?locale=ko");
  render(<ListScrollReturn />).unmount();
  expect(window.scrollTo).toHaveBeenCalledWith({ top: 920, behavior: "instant" });
});

it("leaves explicit passport fragments and fresh visits alone", () => {
  history.replaceState(entry(920), "", "/my#my-passport");
  render(<ListScrollReturn />).unmount();
  history.pushState(null, "", "/my");
  render(<ListScrollReturn />).unmount();
  expect(window.scrollTo).not.toHaveBeenCalled();
});

it("keeps the height reserved until a slow list has grown back and settled", () => {
  contentHeight = 1562;
  history.replaceState(entry(1290), "", "/my");
  const back = render(<><ListScrollReturn /><div aria-busy="true" /></>);
  vi.stubGlobal("scrollY", 1290);
  vi.advanceTimersByTime(12000);
  expect(root.style.minHeight).toBe("1290px");
  grow(2494);
  vi.advanceTimersByTime(7000);
  expect(root.style.overflowAnchor).toBe("none");
  grow(3000);
  vi.advanceTimersByTime(2000);
  grow(3025);
  vi.advanceTimersByTime(2999);
  expect(root.style.overflowAnchor).toBe("none");
  vi.advanceTimersByTime(1);
  expect(root.style.minHeight).toBe("");
  expect(root.style.overflowAnchor).toBe("");
  back.unmount();
});

it("releases the reserved height eventually if the list never finishes loading", () => {
  contentHeight = 800;
  history.replaceState(entry(1317), "", "/my");
  const back = render(<><ListScrollReturn /><div aria-busy="true" /></>);
  vi.advanceTimersByTime(29999);
  expect(root.style.minHeight).toBe("1317px");
  vi.advanceTimersByTime(1);
  expect(root.style.minHeight).toBe("");
  back.unmount();
});

it("shows the real end when the list comes back shorter", async () => {
  contentHeight = 1562;
  layOut(0);
  history.replaceState(entry(1900), "", "/my");
  const view = (loading: boolean) => <><ListScrollReturn /><div aria-busy={loading} /></>;
  const back = render(view(true));
  vi.advanceTimersByTime(5000);
  expect(window.scrollY).toBe(1900);
  contentHeight = 1400;
  back.rerender(view(false));
  await vi.advanceTimersByTimeAsync(500);
  expect(root.style.minHeight).toBe("");
  expect(window.scrollY).toBe(600);
  // The user did not choose this place, so the entry keeps the one they left.
  fireEvent.scroll(window);
  vi.advanceTimersByTime(150);
  expect(history.state).toEqual(entry(1900));
  // A section without a skeleton arrives late.
  grow(3000);
  expect(window.scrollY).toBe(1900);
  back.unmount();
});

it("corrects native traversal once, unless the user has taken over", () => {
  history.replaceState(entry(570), "", "/my");
  const back = render(<ListScrollReturn />);
  vi.stubGlobal("scrollY", 614);
  vi.advanceTimersByTime(100);
  expect(window.scrollTo).toHaveBeenCalledTimes(2);
  back.unmount();
  const again = render(<ListScrollReturn />);
  fireEvent.wheel(window);
  vi.advanceTimersByTime(100);
  expect(window.scrollTo).toHaveBeenCalledTimes(3);
  again.unmount();
});

it.each(["wheel", "touchstart", "pointerdown", "keydown"])(
  "gives the page back at once when %s arrives before the list",
  signal => {
    contentHeight = 1562;
    layOut(0);
    history.replaceState(entry(1700), "", "/my");
    const back = render(<><ListScrollReturn /><div aria-busy="true" /></>);
    expect(window.scrollY).toBe(1700);
    fireEvent(window, new Event(signal));
    expect(root.style.minHeight).toBe("");
    expect(root.style.overflowAnchor).toBe("");
    expect(window.scrollY).toBe(762);
    // Leaving right away keeps the place; the list growing no longer moves it.
    fireEvent(window, new Event("beforeunload"));
    expect(history.state).toEqual(entry(1700));
    grow(3000);
    vi.advanceTimersByTime(31000);
    expect(window.scrollY).toBe(762);
    fireEvent(window, new Event("beforeunload"));
    expect(history.state).toEqual(entry(762));
    back.unmount();
  },
);

it("returns to the latest position, not the one first clicked", () => {
  history.replaceState(entry(444), "", "/my");
  const page = render(<><main><ListScrollReturn /></main>
    <nav><a href="/" onClick={event => event.preventDefault()}>Home</a></nav></>);
  vi.advanceTimersByTime(3000);
  // Forward and system gestures leave without a click on the page.
  scrollToY(944);
  vi.advanceTimersByTime(150);
  expect(history.state).toEqual(entry(944));
  vi.stubGlobal("scrollY", 1100);
  fireEvent.click(page.getByText("Home"));
  expect(history.state).toEqual(entry(1100));
  vi.stubGlobal("scrollY", 720);
  fireEvent(window, new Event("beforeunload"));
  expect(history.state).toEqual(entry(720));
  page.unmount();
  vi.stubGlobal("scrollY", 0);
  fireEvent(window, new Event("beforeunload"));
  expect(history.state).toEqual(entry(720));
});

it("keeps saving after the app drops the locale from the address", () => {
  history.replaceState({ tree: 1 }, "", "/my?locale=ko");
  const list = render(<ListScrollReturn />);
  history.replaceState(history.state, "", "/my");
  scrollToY(775);
  vi.advanceTimersByTime(150);
  expect(history.state).toEqual(entry(775));
  list.unmount();
});

it("hands the position and a scroll in progress from the loading route to the list", () => {
  contentHeight = 1562;
  history.replaceState(entry(920), "", "/my");
  const fallback = render(<ListScrollReturn />);
  scrollToY(1000);
  fallback.unmount();
  // The height of the skeleton must not replace the height of the list.
  expect(history.state).toEqual(entry(1000));
  const list = render(<ListScrollReturn />);
  expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1000, behavior: "instant" });
  list.unmount();
});

it("never writes to the destination entry or while a dialog pins the page", () => {
  history.replaceState(entry(444), "", "/my");
  const list = render(<ListScrollReturn />);
  document.body.style.position = "fixed";
  scrollToY(0);
  vi.advanceTimersByTime(150);
  expect(history.state).toEqual(entry(444));
  document.body.style.position = "";
  scrollToY(600);
  history.pushState({ tree: 2 }, "", "/chemi");
  vi.advanceTimersByTime(150);
  list.unmount();
  expect(history.state).toEqual({ tree: 2 });
});

// Next rewrites the entry it returns to without keys it does not know.
function goBackTo(state: unknown, path = "/my") {
  history.replaceState(state, "", path);
  fireEvent.popState(window);
  history.replaceState({ tree: 1 }, "", path);
}

it("restores the same visit after the router drops the position, once", () => {
  contentHeight = 1562;
  goBackTo(entry(1900));
  const loading = render(<ListScrollReturn />);
  expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 1900, behavior: "instant" });
  expect(root.style.minHeight).toBe("1900px");
  // The loading route hands over to the list through the entry.
  expect(history.state).toEqual(entry(1900));
  loading.unmount();
  history.replaceState({ tree: 1 }, "", "/my");
  vi.mocked(window.scrollTo).mockClear();
  render(<ListScrollReturn />).unmount();
  expect(window.scrollTo).not.toHaveBeenCalled();
});

it.each([
  ["a new visit to the same address", () => history.pushState({ tree: 2 }, "", "/my")],
  ["another entry of the same address", () => goBackTo({ tree: 2 })],
  ["another list", () => history.replaceState({ tree: 1 }, "", "/benefits")],
  ...["wheel", "touchstart", "pointerdown", "keydown"].map(name =>
    [name, () => { fireEvent(window, new Event(name)); }] as const),
] as const)("forgets the dropped position on %s", (_name, leave) => {
  goBackTo(entry(1900));
  leave();
  const list = render(<ListScrollReturn />);
  expect(window.scrollTo).not.toHaveBeenCalled();
  expect(root.style.minHeight).toBe("");
  // The user's own move to the top is still saved.
  scrollToY(0);
  vi.advanceTimersByTime(150);
  expect(history.state.listPosition.y).toBe(0);
  list.unmount();
});
