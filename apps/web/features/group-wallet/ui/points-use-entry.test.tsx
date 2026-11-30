import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { luckyEntryText } from "@/features/groups/ui/lucky-guide-copy";
import { APP_LOCALES } from "@/i18n/locales";
import { PointsUseEntry } from "./points-use-entry";

afterEach(cleanup);

it("모임 홈 오른쪽 칸 카드: 굿즈 안내와 같은 응모 문장을 쓰고, 응모권 교환 환산은 적지 않는다", () => {
  for (const locale of APP_LOCALES) {
    const view = render(<PointsUseEntry locale={locale} />);
    const text = view.container.textContent!;
    expect(text, locale).toContain(luckyEntryText(locale).title);
    expect(text, locale).toContain(luckyEntryText(locale).entry);
    expect(text, locale).not.toMatch(/응모권|[Tt]icket|\b100\b[^)）]*→|→\s*1/);
    expect(view.container.querySelector("a")!.getAttribute("href")).toBe(`/benefits?locale=${locale}`);
    view.unmount();
  }
  expect(luckyEntryText("ko").entry).toBe("1회 10 마일리지(10연속 100 마일리지)로 응모해요.");
});
