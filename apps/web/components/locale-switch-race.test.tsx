import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocaleProvider, useAppLocale } from "./locale-provider";

const pendingLoads = vi.hoisted(() => new Map<string, () => void>());
vi.mock("../i18n/pack-loader", () => ({
  loadLocalePack: (locale: string) => new Promise<void>((resolve) => { pendingLoads.set(locale, resolve); }),
}));

function Switcher() {
  const { locale, setLocale } = useAppLocale();
  return (
    <>
      <output>{locale}</output>
      <button type="button" onClick={() => setLocale("ja")}>ja</button>
      <button type="button" onClick={() => setLocale("fr")}>fr</button>
    </>
  );
}

afterEach(() => { (process as { browser?: boolean }).browser = false; pendingLoads.clear(); });

describe("LocaleProvider switch race", () => {
  it("keeps the last requested language when an earlier pack arrives after a later one", async () => {
    (process as { browser?: boolean }).browser = true;
    const view = render(<LocaleProvider initialLocale="en"><Switcher /></LocaleProvider>);
    fireEvent.click(view.getByText("ja"));
    fireEvent.click(view.getByText("fr"));
    await act(async () => { pendingLoads.get("fr")?.(); });
    expect(view.getByRole("status").textContent).toBe("fr");
    await act(async () => { pendingLoads.get("ja")?.(); });
    expect(view.getByRole("status").textContent).toBe("fr");
  });
});
