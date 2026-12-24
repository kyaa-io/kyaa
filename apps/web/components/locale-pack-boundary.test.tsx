import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LocaleProvider, useAppLocale } from "./locale-provider";
import { LocalePackBoundary } from "./locale-pack-boundary";
import { messages } from "@/i18n/catalogs/app__not-found";
import { translate } from "@/i18n/messages";

function Heading() {
  const { locale } = useAppLocale();
  return <h1>{translate(locale, messages.m1e9d04c47536, "This page could not be found.")}</h1>;
}

afterEach(() => { (process as { browser?: boolean }).browser = false; });

describe("language pack gate", () => {
  it("renders every language at once where the catalogs are loaded (server, tests)", () => {
    const view = render(<LocaleProvider initialLocale="ja"><Heading /></LocaleProvider>);
    expect(view.getByRole("heading").textContent).toBe("このページが見つかりません。");
  });

  it("keeps the current language when the next one is asked for, then switches when its pack has arrived", async () => {
    (process as { browser?: boolean }).browser = true;
    function Switch() { const { setLocale } = useAppLocale(); return <button type="button" onClick={() => setLocale("ja")}>ja</button>; }
    const view = render(<LocaleProvider initialLocale="en"><LocalePackBoundary locale="en"><Switch /><Heading /></LocalePackBoundary></LocaleProvider>);
    expect(view.getByRole("heading").textContent).toBe("This page could not be found.");
    await act(async () => { fireEvent.click(view.getByRole("button")); });
    await waitFor(() => expect(view.getByRole("heading").textContent).toBe("このページが見つかりません。"), { timeout: 5000 });
  });

  it("shows the page in a language other than ko/en once that language's text has arrived", async () => {
    (process as { browser?: boolean }).browser = true;
    let view!: ReturnType<typeof render>;
    await act(async () => { view = render(<LocaleProvider initialLocale="fr"><LocalePackBoundary locale="fr"><Heading /></LocalePackBoundary></LocaleProvider>); });
    await waitFor(() => expect(view.getByRole("heading").textContent).toBe("Cette page est introuvable."), { timeout: 5000 });
  });
});
