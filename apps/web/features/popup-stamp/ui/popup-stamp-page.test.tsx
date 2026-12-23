import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import sqlAnswer from "@/server/popup-stamp/popup-stamp-sql-response.json";
import { popupStampStateSchema } from "../domain/popup-stamp";

vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({ ready: true, authenticated: false, getAccessToken: async () => null, user: null }),
}));
vi.mock("@/features/home/ui/home-notice-participation", () => ({ HomeNoticeParticipation: () => null }));
vi.mock("@/features/connect/kyaa-wave-participation-scanner", () => ({ ParticipationScanner: () => null }));
vi.mock("./stamp-burst", () => ({ StampBurst: () => null }));

import { PopupStampPage } from "./popup-stamp-page";

const tour = popupStampStateSchema.parse(sqlAnswer.guest);

describe("pop-up stamp page, signed out", () => {
  it("keeps the booth code through login and shows every booth and prize", () => {
    render(<PopupStampPage initial={tour} locale="ko" initialCode="AB7K" />);
    const login = screen.getAllByRole("link", { name: "로그인하고 출석하기" })[0]!;
    const returnTo = new URL(login.getAttribute("href")!, "https://kyaa.io").searchParams.get("returnTo");
    expect(returnTo).toBe("/events/popup/fleno-holiday-2026?locale=ko&code=AB7K");
    expect(screen.getAllByText("미출석")).toHaveLength(5);
    expect(screen.getByText("Bandana")).toBeTruthy();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("links a booth to its Kyaa fan page only when the booth has one, and every booth with a site to that site", () => {
    render(<PopupStampPage initial={tour} locale="ko" initialCode={null} />);
    const pages = screen.getAllByRole("link", { name: "팬페이지" });
    expect(pages.map(link => link.getAttribute("href"))).toEqual(["/fleno?locale=ko"]);
    expect(screen.getAllByRole("link", { name: /브랜드 보기/ })).toHaveLength(5);
  });

  it.each([["ko", ["네이버 지도", "카카오맵", "Google 지도"]], ["en", ["Google Maps", "Naver Map", "KakaoMap"]]] as const)(
    "opens the map app sheet from the address strip in %s, Google first in English", (locale, order) => {
      render(<PopupStampPage initial={tour} locale={locale} initialCode={null} />);
      fireEvent.click(screen.getByRole("button", { name: new RegExp(locale === "ko" ? "한남대로" : "Hannam") }));
      const sheet = screen.getByRole("dialog");
      expect(within(sheet).getAllByRole("link").map(link => link.textContent)).toEqual(order);
    });
});
