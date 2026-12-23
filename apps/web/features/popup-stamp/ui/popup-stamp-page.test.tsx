import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import sqlAnswer from "@/server/popup-stamp/popup-stamp-sql-response.json";
import { popupStampStateSchema } from "../domain/popup-stamp";

const auth = vi.hoisted(() => {
  const guest = { ready: true, authenticated: false, getAccessToken: async () => null, user: null };
  const member = { ready: true, authenticated: true, getAccessToken: async () => "test-token", user: { id: "member-1" } };
  return { guest, member, current: guest as typeof guest | typeof member };
});
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => auth.current }));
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

describe("pop-up stamp page, a check-in that never answers", () => {
  afterEach(() => { auth.current = auth.guest; vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("frees the button and says it failed after 15 seconds, then lets the next try go out", async () => {
    auth.current = auth.member;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const fetchMock = vi.fn((url: string, init?: RequestInit) => init?.method === "POST"
      ? new Promise<Response>(() => undefined)
      : Promise.resolve(Response.json(sqlAnswer.guest)));
    vi.stubGlobal("fetch", fetchMock);
    render(<PopupStampPage initial={tour} locale="ko" initialCode={null} />);

    fireEvent.change(screen.getByLabelText("출석 코드"), { target: { value: "P3PT" } });
    const submit = screen.getByRole("button", { name: "출석하기" });
    fireEvent.click(submit);
    await waitFor(() => expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1));
    await waitFor(() => expect(document.querySelector("[data-loading='true']")).not.toBeNull());

    await vi.advanceTimersByTimeAsync(15_100);
    await waitFor(() => expect(screen.getByText("출석하지 못했어요.")).toBeInTheDocument());
    expect(document.querySelector("[data-loading='true']")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "출석하기" }));
    await waitFor(() => expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(2));
  });
});
