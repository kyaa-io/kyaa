import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useEntryBackstop } from "./entry-backstop";

function Page() { useEntryBackstop("/chemi?locale=ko"); return null; }
afterEach(() => { cleanup(); vi.unstubAllGlobals(); history.replaceState(null, ""); });

it("lays the chemi tab under a page opened directly so going back stays in kyaa", () => {
  vi.stubGlobal("navigation", { currentEntry: { index: 0 } });
  const replace = vi.fn();
  vi.stubGlobal("location", { href: window.location.href, pathname: window.location.pathname, origin: window.location.origin, replace });
  const before = history.length;
  render(<Page />);
  expect(history.length).toBe(before + 1);
  expect(history.state.chemiEntry).toBe("top");
  history.replaceState({ chemiEntry: "base" }, "");
  dispatchEvent(new PopStateEvent("popstate"));
  expect(replace).toHaveBeenCalledWith("/chemi?locale=ko");
});

it("leaves the history alone when the page was reached from inside kyaa", () => {
  vi.stubGlobal("navigation", { currentEntry: { index: 3 } });
  const before = history.length;
  render(<Page />);
  expect(history.length).toBe(before);
  expect(history.state?.chemiEntry).toBeUndefined();
});
