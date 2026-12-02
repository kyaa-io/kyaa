// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
import { formatMileage } from "@/i18n/format-mileage";
import { MileageAmount, MileageText } from "./mileage-amount";
import { spokenText } from "./spoken-text";

afterEach(cleanup);

it.each(APP_LOCALES)("shows the coin and the number only, and says the unit aloud (%s)", (locale) => {
  for (const kind of ["earn", "spend", "price"] as const) {
    const { container, unmount } = render(<MileageAmount value={1243} locale={locale} kind={kind} />);
    const amount = container.firstElementChild!;
    expect(amount.querySelector('img[src*="mileage-coin"]')).not.toBeNull();
    const visible = amount.querySelector("[data-mileage-value]")!.textContent!;
    expect(visible).toBe(`${{ earn: "+", spend: "−", price: "" }[kind]}${(1243).toLocaleString(locale)}`);
    expect(visible).not.toContain(formatMileage(1243, locale, "auto", "unit"));
    expect(spokenText(amount)).toContain(formatMileage(1243, locale, "auto", "unit"));
    unmount();
  }
});

it("earn is a yellow pill and price has no pill, so a gain and a price differ in shape", () => {
  const { container } = render(<><MileageAmount value={5} locale="ko" kind="earn" /><MileageAmount value={5} locale="ko" /></>);
  const [earn, price] = [...container.querySelectorAll("[data-mileage-amount]")];
  expect(earn!.getAttribute("data-mileage-amount")).toBe("earn");
  expect(price!.getAttribute("data-mileage-amount")).toBe("price");
});

it("fills the {slot} of a translated sentence in place and leaves other slots as text", () => {
  const { container } = render(<p><MileageText template="Price {price} · {n} left · {unknown}" locale="en" amounts={{ price: { value: 30 } }} values={{ n: 2 }} /></p>);
  expect(spokenText(container.firstElementChild!)).toBe("Price 30 miles · 2 left · {unknown}");
  expect(container.querySelectorAll("[data-mileage-amount]")).toHaveLength(1);
});
