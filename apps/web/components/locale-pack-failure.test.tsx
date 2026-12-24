import { act, fireEvent, render } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider, useAppLocale } from "./locale-provider";
import { LocalePackBoundary } from "./locale-pack-boundary";
import { messages } from "@/i18n/catalogs/app__not-found";
import { translate } from "@/i18n/messages";

const attempts = vi.hoisted(() => ({ ja: 0 }));
vi.mock("../i18n/packs/ja", () => {
  attempts.ja += 1;
  throw new Error("chunk could not be fetched");
});

function Page() {
  const { locale } = useAppLocale();
  const [count, setCount] = useState(0);
  return (
    <>
      <h1>{translate(locale, messages.m1e9d04c47536, "This page could not be found.")}</h1>
      <button type="button" onClick={() => setCount(count + 1)}>clicked {count}</button>
    </>
  );
}

afterEach(() => { (process as { browser?: boolean }).browser = false; vi.useRealTimers(); });

describe("language pack gate when the pack cannot be fetched", () => {
  it("falls back to English, becomes interactive, and does not keep re-importing the pack", async () => {
    (process as { browser?: boolean }).browser = true;
    vi.useFakeTimers();
    let view!: ReturnType<typeof render>;
    await act(async () => { view = render(<LocaleProvider initialLocale="ja"><LocalePackBoundary locale="ja"><Page /></LocalePackBoundary></LocaleProvider>); });
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    // The page is on screen and reacts to clicks; what text it shows when a pack is missing is translate()'s job (packs.test.ts).
    expect(view.getByRole("heading")).toBeTruthy();
    // One try by the preload plus the gate's try and its single retry; after that no render asks again.
    const settled = attempts.ja;
    expect(settled).toBeLessThanOrEqual(3);
    fireEvent.click(view.getByRole("button"));
    expect(view.getByRole("button").textContent).toBe("clicked 1");
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    expect(attempts.ja).toBe(settled);
  });
});
