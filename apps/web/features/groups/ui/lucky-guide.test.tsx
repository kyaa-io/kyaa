import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { hasHangul } from "@/i18n/hangul";
import { APP_LOCALES } from "@/i18n/locales";
import { LuckyGuide } from "./lucky-guide";

it("13개 언어 모두 응모 방법 4줄·후보 표 4행이 있고, 채우지 못한 자리표시와 한국어 새어 나옴이 없다", () => {
  for (const locale of APP_LOCALES) {
    const { container, unmount } = render(<LuckyGuide locale={locale} />);
    const text = container.textContent ?? "";
    expect(container.querySelectorAll("li"), locale).toHaveLength(4);
    expect(container.querySelectorAll("tbody tr"), locale).toHaveLength(4);
    expect(text, locale).not.toMatch(/[{}]/);
    expect(text, locale).toContain("10");
    expect(text, locale).toContain("300");
    if (locale !== "ko") expect(hasHangul(text), locale).toBe(false);
    unmount();
  }
});
