import { fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ListScrollReturn } from "./list-scroll-return";

afterEach(() => {
  history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("restores only the matching history entry before delayed rows mount and yields to input", () => {
  vi.useFakeTimers();
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("scrollY", 920);
  history.replaceState({ tree: 1 }, "", "/my?locale=ko");
  const page = render(<main>
    <ListScrollReturn />
    <a href="/chemi" onClick={event => event.preventDefault()}><span>go</span></a>
  </main>);
  fireEvent.click(page.getByText("go"), { ctrlKey: true });
  expect(history.state).toEqual({ tree: 1 });
  fireEvent.click(page.getByText("go"));
  const entry = history.state;
  expect(entry.tree).toBe(1);
  page.unmount();
  history.replaceState(entry, "", "/benefits");
  render(<ListScrollReturn />).unmount();
  expect(window.scrollTo).not.toHaveBeenCalled();
  history.replaceState(entry, "", "/my?locale=ko");
  const back = render(<ListScrollReturn />);
  expect(window.scrollTo).toHaveBeenCalledWith({ top: 920, behavior: "instant" });
  expect(document.documentElement.style.minHeight).toBe("920px");
  fireEvent.wheel(window);
  expect(document.documentElement.style.minHeight).toBe("");
  vi.runAllTimers();
  expect(window.scrollTo).toHaveBeenCalledTimes(1);
  back.unmount();
});

it("leaves explicit passport fragments and fresh visits alone", () => {
  vi.stubGlobal("scrollTo", vi.fn());
  history.replaceState({ listPosition: { path: "/my", y: 920 } }, "", "/my#my-passport");
  render(<ListScrollReturn />).unmount();
  history.pushState(null, "", "/my");
  render(<ListScrollReturn />).unmount();
  expect(window.scrollTo).not.toHaveBeenCalled();
});

it("releases the temporary height even if the list request fails", () => {
  vi.useFakeTimers();
  vi.stubGlobal("scrollTo", vi.fn());
  history.replaceState({ listPosition: { path: "/benefits", y: 1317 } }, "", "/benefits");
  const back = render(<ListScrollReturn />);
  expect(document.documentElement.style.overflowAnchor).toBe("none");
  vi.advanceTimersByTime(5000);
  expect(document.documentElement.style.minHeight).toBe("");
  expect(document.documentElement.style.overflowAnchor).toBe("");
  back.unmount();
});

it("corrects native traversal once when the outgoing page grew after the click", () => {
  vi.useFakeTimers();
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("scrollY", 614);
  history.replaceState({ listPosition: { path: "/benefits", y: 570 } }, "", "/benefits");
  const back = render(<ListScrollReturn />);
  vi.advanceTimersByTime(100);
  expect(window.scrollTo).toHaveBeenCalledTimes(2);
  expect(window.scrollTo).toHaveBeenLastCalledWith({ top: 570, behavior: "instant" });
  back.unmount();
});

it.each(["wheel", "touchstart", "pointerdown", "keydown", "frame"])(
  "consumes the return once even when %s happens first",
  signal => {
    vi.useFakeTimers();
    vi.stubGlobal("scrollTo", vi.fn());
    vi.stubGlobal("scrollY", 444);
    history.replaceState({ tree: 1, listPosition: { path: "/benefits", y: 444 } }, "", "/benefits");
    const back = render(<ListScrollReturn />);
    if (signal === "frame") vi.advanceTimersByTime(50);
    else fireEvent(window, new Event(signal));
    expect(history.state).toEqual({ tree: 1 });
    vi.stubGlobal("scrollY", 944);
    back.unmount();
    render(<ListScrollReturn />).unmount();
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  },
);

it("hands the position from the loading route to the list without clearing a later click", () => {
  vi.useFakeTimers();
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("scrollY", 920);
  history.replaceState({ listPosition: { path: "/my", y: 920 } }, "", "/my");
  const fallback = render(<ListScrollReturn loading />);
  vi.advanceTimersByTime(50);
  fallback.unmount();
  const list = render(<ListScrollReturn />);
  expect(window.scrollTo).toHaveBeenCalledTimes(2);
  const next = { listPosition: { path: "/my", y: 720 } };
  history.replaceState(next, "", "/my");
  vi.advanceTimersByTime(50);
  expect(history.state).toEqual(next);
  list.unmount();
});

it("records the latest position on a navigation outside main and on reload", () => {
  vi.useFakeTimers();
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("scrollY", 444);
  history.replaceState({ tree: 1, listPosition: { path: "/my", y: 444 } }, "", "/my");
  const page = render(<><main><ListScrollReturn /></main>
    <nav><a href="/" onClick={event => event.preventDefault()}>Home</a></nav></>);
  vi.advanceTimersByTime(50);
  vi.stubGlobal("scrollY", 944);
  fireEvent.click(page.getByText("Home"));
  expect(history.state).toEqual({ tree: 1, listPosition: { path: "/my", y: 944 } });
  vi.stubGlobal("scrollY", 720);
  fireEvent(window, new Event("beforeunload"));
  expect(history.state.listPosition.y).toBe(720);
  page.unmount();
  vi.stubGlobal("scrollY", 0);
  fireEvent(window, new Event("beforeunload"));
  expect(history.state.listPosition.y).toBe(720);
});

it("tracks a deeper scroll for Forward without re-saving the automatic restoration", () => {
  vi.useFakeTimers();
  vi.stubGlobal("scrollTo", vi.fn());
  vi.stubGlobal("scrollY", 444);
  history.replaceState({ tree: 1, listPosition: { path: "/benefits", y: 444 } }, "", "/benefits");
  const list = render(<ListScrollReturn />);
  vi.advanceTimersByTime(50);
  fireEvent(document, new Event("scrollend"));
  expect(history.state).toEqual({ tree: 1 });
  fireEvent.wheel(window);
  vi.stubGlobal("scrollY", 944);
  fireEvent(document, new Event("scrollend"));
  expect(history.state).toEqual({ tree: 1, listPosition: { path: "/benefits", y: 944 } });
  history.pushState({ tree: 2 }, "", "/chemi");
  fireEvent(document, new Event("scrollend"));
  expect(history.state).toEqual({ tree: 2 });
  list.unmount();
});
