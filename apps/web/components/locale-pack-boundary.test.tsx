import { act, fireEvent, render, waitFor } from "@testing-library/react";
import { use, useEffect } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToPipeableStream, renderToString } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import type { AppLocale } from "@/i18n/locales";
import { LocaleProvider, useAppLocale } from "./locale-provider";
import { LocalePackBoundary } from "./locale-pack-boundary";
import { messages } from "@/i18n/catalogs/app__not-found";
import { translate } from "@/i18n/messages";
import { earlyReads } from "@/i18n/pack-registry";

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

describe("status code of pages that are not found", () => {
  /** A page whose content arrives after the first render pass (a server component that awaits data), then reports "not found". */
  function LateNotFoundPage({ data }: { data: Promise<unknown> }): never {
    use(data);
    throw new Error("unreachable");
  }

  /** Next picks the status from whether the first chunk could be sent: an error before the shell is ready still gives 404, one inside a Suspense boundary is too late. */
  function shellOutcome(locale: AppLocale): Promise<"shell-error" | "shell-sent"> {
    const data = new Promise((_, reject) => setTimeout(() => reject(new Error("NEXT_NOT_FOUND")), 20));
    data.catch(() => undefined);
    return new Promise((resolve) => {
      const stream = renderToPipeableStream(
        <LocalePackBoundary locale={locale}><LateNotFoundPage data={data} /></LocalePackBoundary>,
        {
          onShellError: () => resolve("shell-error"),
          onShellReady: () => { resolve("shell-sent"); stream.abort(); },
          onError: () => undefined,
        },
      );
    });
  }

  it.each(["ko", "en", "ja", "zh-Hans", "fr"] as const)("lets %s report a missing page before the first bytes are sent", async (locale) => {
    expect(await shellOutcome(locale)).toBe("shell-error");
  });
});

describe("page tree when the language changes", () => {
  it("keeps the page mounted (same wrapper shape) when the server renders the layout with another language", () => {
    const mounts = { count: 0 };
    function Probe() {
      useEffect(() => { mounts.count += 1; }, []);
      return <p>page</p>;
    }
    const view = render(<LocaleProvider initialLocale="en"><LocalePackBoundary locale="en"><Probe /></LocalePackBoundary></LocaleProvider>);
    expect(mounts.count).toBe(1);
    for (const locale of ["ja", "fr", "ko", "en"] as const) {
      view.rerender(<LocaleProvider initialLocale="en"><LocalePackBoundary locale={locale}><Probe /></LocalePackBoundary></LocaleProvider>);
    }
    expect(mounts.count).toBe(1);
  });
});

describe("hydrating a page in a language that needs a pack", () => {
  it("keeps the server HTML, does not render the page before its text has arrived, and reports no hydration error", async () => {
    const tree = <LocaleProvider initialLocale="ja"><LocalePackBoundary locale="ja"><Heading /></LocalePackBoundary></LocaleProvider>;
    const container = document.createElement("div");
    document.body.appendChild(container);
    container.innerHTML = renderToString(tree);
    expect(container.querySelector("h1")?.textContent).toBe("このページが見つかりません。");
    earlyReads.clear();
    (process as { browser?: boolean }).browser = true;
    const recoverable: unknown[] = [];
    const h1Before = container.querySelector("h1");
    await act(async () => { hydrateRoot(container, tree, { onRecoverableError: (error) => recoverable.push(error) }); });
    await waitFor(() => expect(earlyReads.size).toBe(0), { timeout: 5000 });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 300)); });
    expect(container.querySelector("h1")?.textContent).toBe("このページが見つかりません。");
    expect(container.querySelector("h1")).toBe(h1Before);
    expect(recoverable).toEqual([]);
    expect(earlyReads.size).toBe(0);
    container.remove();
  });
});
