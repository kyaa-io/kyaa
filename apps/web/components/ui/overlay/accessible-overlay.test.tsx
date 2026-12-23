import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibleOverlay } from "./accessible-overlay";

function Harness() {
  const [drawer, setDrawer] = useState(false);
  const [confirm, setConfirm] = useState(false);
  return <div data-testid="application">
    <button type="button" onClick={() => setDrawer(true)}>Open drawer</button>
    {drawer && <AccessibleOverlay open onClose={() => setDrawer(false)} labelledBy="drawer-title" backdropClassName="backdrop" contentClassName="drawer">
      <h2 id="drawer-title">Drawer</h2>
      <button type="button" data-autofocus hidden>Hidden autofocus</button>
      <button type="button" style={{ display: "none" }}>Display none</button>
      <button type="button" aria-hidden="true">Aria hidden</button>
      <button type="button" data-autofocus onClick={() => setConfirm(true)}>Retry</button>
      <button type="button" onClick={() => setDrawer(false)}>Close drawer</button>
    </AccessibleOverlay>}
    {confirm && <AccessibleOverlay open onClose={() => setConfirm(false)} labelledBy="confirm-title" describedBy="confirm-description" role="alertdialog" backdropClassName="backdrop" contentClassName="confirm" contentAs="section" closeOnBackdrop={false}>
      <h2 id="confirm-title">Confirm retry</h2>
      <p id="confirm-description">This cannot duplicate the job.</p>
      <button type="button" data-autofocus onClick={() => setConfirm(false)}>Cancel</button>
      <button type="button">Confirm</button>
    </AccessibleOverlay>}
  </div>;
}

function ForcedStack({ parent, child }: { parent: boolean; child: boolean }) {
  return <div data-testid="forced-app">
    {parent && <AccessibleOverlay open onClose={() => undefined} labelledBy="forced-parent" backdropClassName="backdrop" contentClassName="drawer"><h2 id="forced-parent">Forced parent</h2><button type="button">Parent action</button></AccessibleOverlay>}
    {child && <AccessibleOverlay open onClose={() => undefined} labelledBy="forced-child" role="alertdialog" backdropClassName="backdrop" contentClassName="confirm"><h2 id="forced-child">Forced child</h2><button type="button">Child action</button></AccessibleOverlay>}
  </div>;
}

describe("AccessibleOverlay", () => {
  const scrollTo = vi.fn();
  beforeEach(() => {
    scrollTo.mockClear();
    Object.defineProperty(window, "scrollTo", { configurable: true, value: scrollTo });
  });

  it("carries the fan surface's Korean wrapping into the modal drawn in <body>", async () => {
    const surface = document.createElement("div");
    surface.setAttribute("data-fan-surface", "");
    document.body.append(surface);
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open drawer" }));
    const dialog = await screen.findByRole("dialog", { name: "Drawer" });
    expect(dialog.closest("[data-overlay-root]")).toHaveAttribute("data-fan-surface", "");
    fireEvent.keyDown(document, { key: "Escape" });
    surface.remove();
  });

  it("marks a pointer or automatic open so the first focus ring stays hidden, and a key press brings it back", async () => {
    render(<Harness />);
    fireEvent.pointerDown(screen.getByRole("button", { name: "Open drawer" }));
    fireEvent.click(screen.getByRole("button", { name: "Open drawer" }));
    const dialog = await screen.findByRole("dialog", { name: "Drawer" });
    await waitFor(() => expect(dialog).toHaveAttribute("data-focus-source", "pointer"));
    fireEvent.keyDown(document, { key: "Tab" });
    expect(dialog).toHaveAttribute("data-focus-source", "keyboard");
    fireEvent.keyDown(document, { key: "Escape" });
  });

  it("leaves the shared toast layer live above a modal while the page behind goes inert", async () => {
    const layer = document.createElement("div");
    layer.innerHTML = '<div data-fan-toast-viewport=""><button type="button">Close toast</button></div>';
    document.body.append(layer);
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open drawer" }));
    await screen.findByRole("dialog", { name: "Drawer" });
    expect(screen.getByTestId("application").parentElement).toHaveProperty("inert", true);
    expect(layer.inert).toBe(false);
    expect(layer.hasAttribute("aria-hidden")).toBe(false);
    layer.remove();
  });

  it("isolates and locks the page, traps focus, closes on Escape, and restores its trigger", async () => {
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Open drawer" });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "Drawer" });
    const retry = screen.getByRole("button", { name: "Retry" });
    const close = screen.getByRole("button", { name: "Close drawer" });
    await waitFor(() => expect(retry).toHaveFocus());
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.body.style.position).toBe("fixed");
    expect(document.body.style.width).toBe("100%");
    expect(screen.getByTestId("application").parentElement).toHaveProperty("inert", true);

    close.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(retry).toHaveFocus();
    retry.focus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(close).toHaveFocus();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(document.body.style.overflow).toBe("");
    expect(document.body.style.position).toBe("");
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it("keeps the parent inert while a nested alertdialog is open and restores parent focus", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open drawer" }));
    const retry = await screen.findByRole("button", { name: "Retry" });
    await waitFor(() => expect(retry).toHaveFocus());
    fireEvent.click(retry);
    const alert = await screen.findByRole("alertdialog", { name: "Confirm retry" });
    const cancel = screen.getByRole("button", { name: "Cancel" });
    await waitFor(() => expect(cancel).toHaveFocus());
    expect(screen.getByRole("dialog", { name: "Drawer", hidden: true }).closest("[data-overlay-host]")).toHaveProperty("inert", true);

    fireEvent.pointerDown(alert.parentElement!);
    expect(alert).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(alert).not.toBeInTheDocument());
    await waitFor(() => expect(retry).toHaveFocus());
    expect(screen.getByRole("dialog", { name: "Drawer" })).toBeInTheDocument();
    expect(document.body.style.position).toBe("fixed");
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("restores pre-existing inert, aria-hidden, body styles, and scroll position", async () => {
    const sibling = document.createElement("div");
    sibling.inert = true;
    sibling.setAttribute("aria-hidden", "legacy");
    document.body.append(sibling);
    document.body.style.overflow = "clip";
    document.body.style.position = "relative";
    document.body.style.top = "4px";
    document.body.style.width = "95%";
    Object.defineProperty(window, "scrollY", { configurable: true, value: 240 });

    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Open drawer" }));
    await screen.findByRole("dialog", { name: "Drawer" });
    expect(document.body.style.top).toBe("-240px");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(sibling.inert).toBe(true);
    expect(sibling).toHaveAttribute("aria-hidden", "legacy");
    expect(document.body.style.overflow).toBe("clip");
    expect(document.body.style.position).toBe("relative");
    expect(document.body.style.top).toBe("4px");
    expect(document.body.style.width).toBe("95%");
    expect(scrollTo).toHaveBeenLastCalledWith(0, 240);
    sibling.remove();
    document.body.removeAttribute("style");
    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
  });

  it("retains isolation when a parent unmounts before its nested child", async () => {
    const { rerender } = render(<ForcedStack parent child />);
    await screen.findByRole("alertdialog", { name: "Forced child" });
    rerender(<ForcedStack parent={false} child />);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Forced parent", hidden: true })).not.toBeInTheDocument());
    expect(screen.getByTestId("forced-app").parentElement).toHaveProperty("inert", true);
    expect(document.body.style.position).toBe("fixed");
    rerender(<ForcedStack parent={false} child={false} />);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(screen.getByTestId("forced-app").parentElement?.inert).toBeFalsy();
    expect(document.body.style.position).toBe("");
  });
});

describe("AccessibleOverlay history", () => {
  function Single({ onClose }: { onClose?: () => void }) {
    const [open, setOpen] = useState(false);
    return <div>
      <button type="button" onClick={() => setOpen(true)}>Open language</button>
      <AccessibleOverlay open={open} onClose={() => { onClose?.(); setOpen(false); }} labelledBy="lang-title" backdropClassName="backdrop" contentClassName="sheet">
        <h2 id="lang-title">Language</h2>
        <button type="button" onClick={() => setOpen(false)}>Done</button>
        <a href="/my">My</a>
        <button type="button" data-overlay-navigates="" onClick={() => setOpen(false)}>Français</button>
      </AccessibleOverlay>
    </div>;
  }

  beforeEach(() => {
    Object.defineProperty(window, "scrollTo", { configurable: true, value: vi.fn() });
    window.history.replaceState({ page: "base" }, "");
  });

  it("adds one history entry on open and closes only the overlay on back", async () => {
    const before = window.history.length;
    render(<Single />);
    fireEvent.click(screen.getByRole("button", { name: "Open language" }));
    await screen.findByRole("dialog", { name: "Language" });
    expect(window.history.length).toBe(before + 1);
    expect(window.history.state).toMatchObject({ page: "base", __fanOverlays: [expect.any(String)] });
    const href = window.location.href;

    window.history.back();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(window.location.href).toBe(href);
    expect(window.history.state).toEqual({ page: "base" });
  });

  // A window whose scroll position follows scrollTo, and a browser that restores the 0 saved with the history entry
  // right after popstate has been dispatched (the HTML spec runs "restore persisted state" after the event).
  async function installSafariScroll(startAt: number) {
    // Earlier tests leave their own history traversals in flight; let those popstates land before this test listens.
    await new Promise(resolve => setTimeout(resolve, 100));
    let scrollY = startAt;
    const resets: number[] = [];
    const scrollTo = vi.fn((_x: number, y: number) => { scrollY = y; });
    Object.defineProperty(window, "scrollTo", { configurable: true, value: scrollTo });
    Object.defineProperty(window, "scrollY", { configurable: true, get: () => scrollY });
    const safariReset = () => { window.setTimeout(() => { resets.push(scrollY); scrollY = 0; }, 0); };
    window.addEventListener("popstate", safariReset);
    return {
      resets,
      scrollTo,
      read: () => scrollY,
      restore() {
        window.removeEventListener("popstate", safariReset);
        Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
      },
    };
  }

  it("puts the reader back where they were when the browser resets the scroll after the overlay closes itself", async () => {
    const page = await installSafariScroll(240);
    try {
      render(<Single />);
      fireEvent.click(screen.getByRole("button", { name: "Open language" }));
      await screen.findByRole("dialog", { name: "Language" });
      fireEvent.keyDown(document, { key: "Escape" });
      await waitFor(() => expect(window.history.state).toEqual({ page: "base" }));
      // The browser really did throw the page to the top after the entry was undone ...
      await waitFor(() => expect(page.resets).toEqual([240]));
      // ... and only the traversal fix brings it back (releasing the body lock happens before the reset, so it cannot).
      await waitFor(() => expect(page.read()).toBe(240));
      await new Promise(resolve => setTimeout(resolve, 250));
      expect(page.read()).toBe(240);
    } finally {
      page.restore();
    }
  });

  it("puts the reader back where they were when the browser back button closes the overlay", async () => {
    const page = await installSafariScroll(240);
    try {
      render(<Single />);
      fireEvent.click(screen.getByRole("button", { name: "Open language" }));
      await screen.findByRole("dialog", { name: "Language" });
      window.history.back();
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      await waitFor(() => expect(page.resets.length).toBeGreaterThan(0));
      await waitFor(() => expect(page.read()).toBe(240));
      await new Promise(resolve => setTimeout(resolve, 250));
      expect(page.read()).toBe(240);
    } finally {
      page.restore();
    }
  });

  it("removes its history entry when closed another way", async () => {
    render(<Single />);
    fireEvent.click(screen.getByRole("button", { name: "Open language" }));
    await screen.findByRole("dialog", { name: "Language" });
    const back = vi.spyOn(window.history, "back");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
    await waitFor(() => expect(window.history.state).toEqual({ page: "base" }));
  });

  it("does not go back when a link inside the overlay navigates", async () => {
    render(<Single />);
    fireEvent.click(screen.getByRole("button", { name: "Open language" }));
    await screen.findByRole("dialog", { name: "Language" });
    const back = vi.spyOn(window.history, "back");
    const link = screen.getByRole("link", { name: "My" });
    link.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(link);
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(back).not.toHaveBeenCalled();
    expect(window.history.state).toEqual({ page: "base", __fanOverlays: [] });
    back.mockRestore();
  });
  it("does not go back when a button that navigates in code closes it (language dialog)", async () => {
    render(<Single />);
    fireEvent.click(screen.getByRole("button", { name: "Open language" }));
    await screen.findByRole("dialog", { name: "Language" });
    const back = vi.spyOn(window.history, "back");
    fireEvent.click(screen.getByRole("button", { name: "Français" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(back).not.toHaveBeenCalled();
    expect(window.history.state).toEqual({ page: "base", __fanOverlays: [] });
    back.mockRestore();
  });
  it("removes its entry when the parent stops rendering it, and keeps one entry under StrictMode", async () => {
    function Conditional() {
      const [open, setOpen] = useState(false);
      return <StrictMode><button type="button" onClick={() => setOpen(true)}>Open exchange</button>
        {open ? <AccessibleOverlay open onClose={() => setOpen(false)} labelledBy="ex-title" backdropClassName="backdrop" contentClassName="dialog"><h2 id="ex-title">Exchange</h2></AccessibleOverlay> : null}</StrictMode>;
    }
    const before = window.history.length;
    render(<Conditional />);
    fireEvent.click(screen.getByRole("button", { name: "Open exchange" }));
    await screen.findByRole("dialog", { name: "Exchange" });
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(window.history.length).toBe(before + 1);
    const back = vi.spyOn(window.history, "back");
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(back).toHaveBeenCalledTimes(1));
    back.mockRestore();
  });
});

describe("BottomSheet wheel pull-down", () => {
  function Sheet({ onClose, variant = "bottom-sheet", busy = false }: { onClose: () => void; variant?: "bottom-sheet" | "drawer"; busy?: boolean }) {
    return <AccessibleOverlay open onClose={onClose} labelledBy="sheet-title" backdropClassName="backdrop" contentClassName="sheet" variant={variant} contentAs="section" trackHistory={false} busy={busy}>
      <h2 id="sheet-title">Settings</h2>
      <div data-testid="scroller" style={{ overflowY: "auto" }}><p>Row</p></div>
    </AccessibleOverlay>;
  }

  async function openSheet(props: Parameters<typeof Sheet>[0]) {
    render(<Sheet {...props} />);
    const sheet = await screen.findByRole("dialog", { name: "Settings" });
    sheet.getBoundingClientRect = () => ({ height: 400, width: 390, top: 400, left: 0, bottom: 800, right: 390, x: 0, y: 400, toJSON: () => ({}) });
    return sheet;
  }

  beforeEach(() => {
    Object.defineProperty(window, "scrollTo", { configurable: true, value: vi.fn() });
  });

  it("follows an upward wheel (pull down) at the top and closes past a quarter of its height", async () => {
    const onClose = vi.fn();
    const sheet = await openSheet({ onClose });
    vi.useFakeTimers();
    try {
      fireEvent.wheel(screen.getByText("Row"), { deltaY: -60 });
      expect(sheet.style.transform).toBe("translateY(60px)");
      fireEvent.wheel(screen.getByText("Row"), { deltaY: -60 });
      expect(sheet.style.transform).toBe("translateY(120px)");
      vi.advanceTimersByTime(160);
      expect(sheet.style.transform).toBe("translateY(400px)");
      expect(onClose).not.toHaveBeenCalled();
      vi.advanceTimersByTime(200);
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("springs back without closing when pulled less than a quarter, and a downward wheel takes the pull back first", async () => {
    const onClose = vi.fn();
    const sheet = await openSheet({ onClose });
    vi.useFakeTimers();
    try {
      fireEvent.wheel(sheet, { deltaY: -80 });
      fireEvent.wheel(sheet, { deltaY: 30 });
      expect(sheet.style.transform).toBe("translateY(50px)");
      vi.advanceTimersByTime(600);
      expect(sheet.style.transform).toBe("");
      expect(onClose).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("leaves the wheel to the content while it can still scroll up, for the whole gesture", async () => {
    const onClose = vi.fn();
    const sheet = await openSheet({ onClose });
    const scroller = screen.getByTestId("scroller");
    scroller.scrollTop = 40;
    vi.useFakeTimers();
    try {
      const notCancelled = fireEvent.wheel(scroller, { deltaY: -40 });
      expect(notCancelled).toBe(true);
      // The momentum reaches the top inside the same gesture: the sheet still stays put.
      scroller.scrollTop = 0;
      fireEvent.wheel(scroller, { deltaY: -40 });
      expect(sheet.style.transform).toBe("");
      // A new gesture starting at the top pulls.
      vi.advanceTimersByTime(200);
      fireEvent.wheel(scroller, { deltaY: -40 });
      expect(sheet.style.transform).toBe("translateY(40px)");
    } finally {
      vi.useRealTimers();
    }
  });

  it("ignores the wheel on a drawer and while busy", async () => {
    const onClose = vi.fn();
    const drawer = await openSheet({ onClose, variant: "drawer" });
    fireEvent.wheel(drawer, { deltaY: -300 });
    expect(drawer.style.transform).toBe("");
    cleanup();
    const busy = await openSheet({ onClose, busy: true });
    fireEvent.wheel(busy, { deltaY: -300 });
    expect(busy.style.transform).toBe("");
  });

  it("still closes on Escape", async () => {
    const onClose = vi.fn();
    await openSheet({ onClose });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("BottomSheet touch pull-down", () => {
  function Sheet({ onClose, onRow = () => {} }: { onClose: () => void; onRow?: () => void }) {
    return <AccessibleOverlay open onClose={onClose} labelledBy="sheet-title" backdropClassName="backdrop" contentClassName="sheet" variant="bottom-sheet" contentAs="section" trackHistory={false}>
      <header data-testid="head"><h2 id="sheet-title">Settings</h2></header>
      <div data-testid="scroller" style={{ overflowY: "auto" }}><button type="button" onClick={onRow}>Row</button><input aria-label="Name" /></div>
    </AccessibleOverlay>;
  }

  async function openSheet(props: Parameters<typeof Sheet>[0]) {
    render(<Sheet {...props} />);
    const sheet = await screen.findByRole("dialog", { name: "Settings" });
    sheet.getBoundingClientRect = () => ({ height: 400, width: 390, top: 400, left: 0, bottom: 800, right: 390, x: 0, y: 400, toJSON: () => ({}) });
    return sheet;
  }

  /** jsdom has no PointerEvent: build one with the fields the sheet reads, including a controllable time stamp. */
  function pointer(target: Element, type: string, y: number, t: number, pointerType = "touch") {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperties(event, {
      pointerId: { value: 1 },
      pointerType: { value: pointerType },
      clientY: { value: y },
      timeStamp: { value: t },
    });
    target.dispatchEvent(event);
  }

  beforeEach(() => {
    Object.defineProperty(window, "scrollTo", { configurable: true, value: vi.fn() });
  });

  it("follows the finger 1:1 from the head, dims the backdrop in step, and closes past a quarter of its height", async () => {
    const onClose = vi.fn();
    const sheet = await openSheet({ onClose });
    const head = screen.getByTestId("head");
    vi.useFakeTimers();
    try {
      pointer(head, "pointerdown", 100, 0);
      pointer(head, "pointermove", 110, 200);
      pointer(head, "pointermove", 160, 400);
      expect(sheet.style.transform).toBe("translateY(60px)");
      expect(sheet.parentElement!.style.backgroundColor).toContain("85%");
      pointer(head, "pointermove", 220, 800);
      expect(sheet.style.transform).toBe("translateY(120px)");
      pointer(head, "pointerup", 230, 1000);
      expect(sheet.style.transform).toBe("translateY(400px)");
      vi.advanceTimersByTime(200);
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("springs back on a slow short pull, but a quick flick closes", async () => {
    const onClose = vi.fn();
    const sheet = await openSheet({ onClose });
    const head = screen.getByTestId("head");
    vi.useFakeTimers();
    try {
      pointer(head, "pointerdown", 100, 0);
      pointer(head, "pointermove", 110, 100);
      pointer(head, "pointermove", 150, 600);
      pointer(head, "pointerup", 150, 900);
      expect(sheet.style.transform).toBe("");
      expect(sheet.parentElement!.style.backgroundColor).toBe("");
      vi.advanceTimersByTime(600);
      expect(onClose).not.toHaveBeenCalled();

      // A flick whose lift lands a moment after the last move still counts.
      pointer(head, "pointerdown", 100, 2000);
      pointer(head, "pointermove", 125, 2010);
      pointer(head, "pointermove", 150, 2045);
      pointer(head, "pointerup", 150, 2105);
      expect(sheet.style.transform).toBe("translateY(400px)");
      vi.advanceTimersByTime(200);
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not count a pull that stopped before the lift as a flick", async () => {
    const onClose = vi.fn();
    const sheet = await openSheet({ onClose });
    const head = screen.getByTestId("head");
    pointer(head, "pointerdown", 100, 0);
    pointer(head, "pointermove", 125, 20);
    pointer(head, "pointermove", 150, 40);
    pointer(head, "pointerup", 150, 400);
    expect(sheet.style.transform).toBe("");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("can be caught again while springing back", async () => {
    const onClose = vi.fn();
    const sheet = await openSheet({ onClose });
    const head = screen.getByTestId("head");
    pointer(head, "pointerdown", 100, 0);
    pointer(head, "pointermove", 110, 100);
    pointer(head, "pointermove", 170, 600);
    pointer(head, "pointerup", 170, 900);
    expect(sheet.style.transform).toBe("");
    // Caught right away: the finger keeps the sheet from where it is and moves it with no new slop.
    const computed = window.getComputedStyle;
    const midFlight = vi.spyOn(window, "getComputedStyle").mockImplementation((element, pseudo) => element === sheet
      ? { ...computed(element, pseudo), transform: "matrix(1, 0, 0, 1, 0, 40)" } as CSSStyleDeclaration
      : computed(element, pseudo));
    pointer(head, "pointerdown", 180, 1000);
    midFlight.mockRestore();
    expect(sheet.style.transform).toBe("translateY(40px)");
    pointer(head, "pointermove", 183, 1100);
    expect(sheet.style.transform).toBe("translateY(43px)");
    pointer(head, "pointerup", 183, 1500);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("pulls from the content only when it is at the top, and leaves upward swipes and fields alone", async () => {
    const onClose = vi.fn();
    const onRow = vi.fn();
    const sheet = await openSheet({ onClose, onRow });
    const scroller = screen.getByTestId("scroller");
    const row = screen.getByRole("button", { name: "Row" });
    scroller.scrollTop = 40;
    pointer(row, "pointerdown", 100, 0);
    pointer(row, "pointermove", 200, 100);
    expect(sheet.style.transform).toBe("");
    pointer(row, "pointerup", 200, 200);

    scroller.scrollTop = 0;
    pointer(row, "pointerdown", 300, 300);
    pointer(row, "pointermove", 250, 400);
    expect(sheet.style.transform).toBe("");
    pointer(row, "pointerup", 250, 500);

    pointer(screen.getByRole("textbox", { name: "Name" }), "pointerdown", 100, 600);
    pointer(screen.getByRole("textbox", { name: "Name" }), "pointermove", 200, 700);
    expect(sheet.style.transform).toBe("");
    pointer(screen.getByRole("textbox", { name: "Name" }), "pointerup", 200, 800);

    pointer(row, "pointerdown", 100, 900);
    pointer(row, "pointermove", 104, 950);
    expect(sheet.style.transform).toBe("");
    pointer(row, "pointermove", 130, 1000);
    expect(sheet.style.transform).toBe("translateY(30px)");
    pointer(row, "pointerup", 130, 1500);
    // The lift after a drag is not a tap on the row.
    fireEvent.click(row);
    expect(onRow).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("does not drag with the mouse", async () => {
    const onClose = vi.fn();
    const sheet = await openSheet({ onClose });
    const head = screen.getByTestId("head");
    pointer(head, "pointerdown", 100, 0, "mouse");
    pointer(head, "pointermove", 300, 100, "mouse");
    expect(sheet.style.transform).toBe("");
  });
});
