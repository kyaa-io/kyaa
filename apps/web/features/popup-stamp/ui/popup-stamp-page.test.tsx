import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import sqlAnswer from "@/server/popup-stamp/popup-stamp-sql-response.json";
import { popupStampStateSchema } from "../domain/popup-stamp";

const sendGa4EventSoon = vi.hoisted(() => vi.fn());
vi.mock("@/features/analytics/client/ga4-client", () => ({ sendGa4EventSoon }));
afterEach(() => { sendGa4EventSoon.mockClear(); });

const auth = vi.hoisted(() => {
  const getAccessToken = async () => "test-token";
  const guest = { ready: true, authenticated: false, getAccessToken: async () => null, user: null };
  const member = { ready: true, authenticated: true, getAccessToken, user: { id: "member-1" } };
  return { guest, member, current: guest as typeof guest | typeof member };
});
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => auth.current }));
// The sign-in synchronization (ByUsSessionProvider) is what creates a new member's account row.
const session = vi.hoisted(() => ({ current: { ready: true } }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => session.current }));
// Privy mode: a sign-in that came back onto this page is only trusted once the server confirmed the account (fan-session hint) or this page's synchronization ended.
const privy = vi.hoisted(() => ({ bridge: null as object | null, hint: null as { pid: string } | null }));
vi.mock("@/features/auth/client/privy-bridge", () => ({ usePrivyBridge: () => privy.bridge }));
vi.mock("@/features/auth/client/fan-session", async (importOriginal) => ({ ...(await importOriginal<object>()), readFanSessionHint: () => privy.hint }));
vi.mock("@/features/home/ui/home-notice-participation", () => ({ HomeNoticeParticipation: () => null }));
vi.mock("@/features/connect/kyaa-wave-participation-scanner", () => ({ ParticipationScanner: () => null }));
vi.mock("./stamp-burst", () => ({ StampBurst: () => null }));

import { PopupStampPage } from "./popup-stamp-page";

const tour = popupStampStateSchema.parse(sqlAnswer.guest);

describe("pop-up stamp page, signed out", () => {
  it("keeps the booth code through login and shows every booth and prize", () => {
    render(<PopupStampPage initial={tour} locale="ko" initialCode="AB7K" />);
    expect(sendGa4EventSoon.mock.calls).toEqual([["popup_stamp_checkin", { tour: tour.slug, booth: 0, method: "qr", result: "login_required" }]]);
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

describe("pop-up stamp page, back from login with a booth code", () => {
  afterEach(() => { auth.current = auth.guest; session.current = { ready: true }; privy.bridge = null; privy.hint = null; vi.useRealTimers(); vi.unstubAllGlobals(); window.sessionStorage.clear(); window.history.replaceState(null, "", "/"); });

  it.each([
    [200, { ...sqlAnswer.checkIn, status: "checked_in", newlyEntered: true }, "ok", 1, true],
    [200, { ...sqlAnswer.checkIn, status: "checked_in", newlyEntered: false }, "ok", 1, false],
    [200, sqlAnswer.checkIn, "already", 1, false],
    [200, { status: "wrong_code", attemptsLeft: 2 }, "wrong_code", 0, false],
    [200, { status: "closed" }, "closed", 0, false],
    [200, { status: "rate_limited" }, "rate_limited", 0, false],
    [401, {}, "login_required", 0, false],
    [429, {}, "rate_limited", 0, false],
    [503, {}, "error", 0, false],
    [200, {}, "error", 0, false],
  ] as const)("reports only the final outcome for HTTP %i %j", async (status, body, result, booth, entered) => {
    auth.current = auth.member;
    Element.prototype.scrollIntoView = vi.fn();
    vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) =>
      init?.method === "POST" ? Response.json(body, { status }) : Response.json(sqlAnswer.member));
    render(<PopupStampPage initial={tour} locale="ko" initialCode="AB7K" />);
    await waitFor(() => expect(sendGa4EventSoon.mock.calls).toEqual([
      ["popup_stamp_checkin", { tour: tour.slug, booth, method: "qr", result }],
      ...(entered ? [["popup_stamp_entry", { tour: tour.slug }]] : []),
    ]));
  });

  it("checks in once with the QR code and drops the code from the address", async () => {
    auth.current = auth.member;
    // jsdom has no layout, so it has no scrollIntoView; the page scrolls to the stamp board before checking in.
    Element.prototype.scrollIntoView = vi.fn();
    window.history.replaceState(null, "", "/events/popup/fleno-holiday-2026?locale=ko&code=P3PT");
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) =>
      Response.json(init?.method === "POST" ? sqlAnswer.checkIn : sqlAnswer.member));
    vi.stubGlobal("fetch", fetchMock);

    render(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);

    await waitFor(() => expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1));
    const [url, init] = fetchMock.mock.calls.find(([, call]) => call?.method === "POST")!;
    expect(url).toBe("/api/events/popup/fleno-holiday-2026/check-in");
    expect(JSON.parse(String(init?.body))).toEqual({ code: "P3PT", method: "qr" });
    expect(window.location.search).not.toContain("code=");
    expect(window.location.search).toContain("locale=ko");
    await waitFor(() => expect(screen.getAllByText(/FLENO/).length).toBeGreaterThan(0));
    expect(fetchMock.mock.calls.filter(([, call]) => call?.method === "POST")).toHaveLength(1);
  });

  it("waits for the sign-in synchronization before the first automatic check-in (new member, account row not made yet)", async () => {
    auth.current = auth.member;
    session.current = { ready: false };
    Element.prototype.scrollIntoView = vi.fn();
    window.history.replaceState(null, "", "/events/popup/fleno-holiday-2026?locale=ko&code=P3PT");
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      Response.json(init?.method === "POST" ? sqlAnswer.checkIn : sqlAnswer.member));
    vi.stubGlobal("fetch", fetchMock);

    const view = render(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(window.location.search).toContain("code=P3PT");

    session.current = { ready: true };
    view.rerender(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);
    await waitFor(() => expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1));
    expect(window.location.search).not.toContain("code=");
  });

  // 2026-12-24 production: the Privy sign-in came back onto this page, the session provider (idle, ready:true) had not started any
  // synchronization, and the check-in, the state read and an analytics event went out together and got 403 user_missing.
  it("sends nothing on the first render of a Privy sign-in that the server has not confirmed yet, then checks in once it has", async () => {
    auth.current = auth.member;
    privy.bridge = {};
    Element.prototype.scrollIntoView = vi.fn();
    window.history.replaceState(null, "", "/events/popup/fleno-holiday-2026?locale=ko&code=P3PT");
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      Response.json(init?.method === "POST" ? sqlAnswer.checkIn : sqlAnswer.member));
    vi.stubGlobal("fetch", fetchMock);

    render(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);
    await new Promise(resolve => setTimeout(resolve, 50));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(window.location.search).toContain("code=P3PT");

    privy.hint = { pid: "member-1" };
    act(() => { window.dispatchEvent(new Event("kyaa:fan-session-changed")); });
    await waitFor(() => expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1));
    expect(window.location.search).not.toContain("code=");
  });

  it("while the synchronization runs, keeps asking past the usual limit and asks again the moment it ends", async () => {
    auth.current = auth.member;
    session.current = { ready: true };
    Element.prototype.scrollIntoView = vi.fn();
    window.history.replaceState(null, "", "/events/popup/fleno-holiday-2026?locale=ko&code=P3PT");
    let posts = 0, accountExists = false;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json(sqlAnswer.member);
      posts += 1;
      return accountExists ? Response.json(sqlAnswer.checkIn) : Response.json({ error: { code: "POPUP_STAMP_FORBIDDEN" } }, { status: 403 });
    }));
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const view = render(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);
    await waitFor(() => expect(posts).toBe(1));
    session.current = { ready: false };
    view.rerender(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(posts).toBe(9);
    expect(screen.queryByText("출석하지 못했어요.")).toBeNull();

    accountExists = true;
    await act(async () => { window.dispatchEvent(new Event("kyaa:login-synchronized")); });
    await waitFor(() => expect(posts).toBe(10));
    await waitFor(() => expect(screen.getAllByText(/FLENO/).length).toBeGreaterThan(0));
    expect(screen.queryByText("출석하지 못했어요.")).toBeNull();
  });

  it("gives up after a minute even when the synchronization never ends", async () => {
    auth.current = auth.member;
    Element.prototype.scrollIntoView = vi.fn();
    window.history.replaceState(null, "", "/events/popup/fleno-holiday-2026?locale=ko&code=P3PT");
    let posts = 0;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json(sqlAnswer.member);
      posts += 1;
      return Response.json({ error: { code: "POPUP_STAMP_FORBIDDEN" } }, { status: 403 });
    }));
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const view = render(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);
    await waitFor(() => expect(posts).toBe(1));
    session.current = { ready: false };
    view.rerender(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);
    await vi.advanceTimersByTimeAsync(70_000);
    await waitFor(() => expect(screen.getByText("출석하지 못했어요.")).toBeTruthy());
    expect(posts).toBe(25);
  });

  it("answers a 403 (account row not there yet) by asking again, and never shows a failure for it", async () => {
    auth.current = auth.member;
    Element.prototype.scrollIntoView = vi.fn();
    window.history.replaceState(null, "", "/events/popup/fleno-holiday-2026?locale=ko&code=P3PT");
    let posts = 0;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json(sqlAnswer.member);
      posts += 1;
      return posts === 1 ? Response.json({ error: { code: "POPUP_STAMP_FORBIDDEN" } }, { status: 403 }) : Response.json(sqlAnswer.checkIn);
    });
    vi.stubGlobal("fetch", fetchMock);
    vi.useFakeTimers({ shouldAdvanceTime: true });

    render(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);
    await waitFor(() => expect(posts).toBe(1));
    expect(screen.queryByText("출석하지 못했어요.")).toBeNull();
    await vi.advanceTimersByTimeAsync(3_000);
    await waitFor(() => expect(posts).toBe(2));
    await waitFor(() => expect(screen.getAllByText(/FLENO/).length).toBeGreaterThan(0));
    expect(sendGa4EventSoon.mock.calls).toEqual([["popup_stamp_checkin", { tour: tour.slug, booth: 1, method: "qr", result: "already" }]]);
    expect(screen.queryByText("출석하지 못했어요.")).toBeNull();
  });

  it("shows the failure only after the 403 has not cleared on the last try", async () => {
    auth.current = auth.member;
    Element.prototype.scrollIntoView = vi.fn();
    window.history.replaceState(null, "", "/events/popup/fleno-holiday-2026?locale=ko&code=P3PT");
    let posts = 0;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json(sqlAnswer.member);
      posts += 1;
      return Response.json({ error: { code: "POPUP_STAMP_FORBIDDEN" } }, { status: 403 });
    }));
    vi.useFakeTimers({ shouldAdvanceTime: true });

    render(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);
    await vi.advanceTimersByTimeAsync(20_000);
    await waitFor(() => expect(screen.getByText("출석하지 못했어요.")).toBeTruthy());
    expect(posts).toBe(4);
  });
});

describe("pop-up stamp page, back and forward", () => {
  afterEach(() => { auth.current = auth.guest; vi.unstubAllGlobals(); window.sessionStorage.clear(); window.history.replaceState(null, "", "/"); });

  it("sends the booth QR code once; coming back to the same address does not send it again", async () => {
    auth.current = auth.member;
    Element.prototype.scrollIntoView = vi.fn();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => Response.json(init?.method === "POST" ? sqlAnswer.checkIn : sqlAnswer.member));
    vi.stubGlobal("fetch", fetchMock);
    const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").length;

    window.history.replaceState(null, "", "/events/popup/fleno-holiday-2026?locale=ko&code=P3PT");
    const first = render(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);
    await waitFor(() => expect(posts()).toBe(1));
    first.unmount();

    // The router brings the first address back from its cache with the same code.
    window.history.replaceState(null, "", "/events/popup/fleno-holiday-2026?locale=ko&code=P3PT");
    render(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);
    await waitFor(() => expect(fetchMock.mock.calls.length).toBeGreaterThan(1));
    expect(posts()).toBe(1);
    expect(window.location.search).not.toContain("code=");
  });

  it("lets a QR that did not go through be scanned again", async () => {
    auth.current = auth.member;
    Element.prototype.scrollIntoView = vi.fn();
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => init?.method === "POST" ? new Response("{}", { status: 500 }) : Response.json(sqlAnswer.member));
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState(null, "", "/events/popup/fleno-holiday-2026?locale=ko&code=P3PT");
    const first = render(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);
    await screen.findByText("출석하지 못했어요.");
    first.unmount();
    window.history.replaceState(null, "", "/events/popup/fleno-holiday-2026?locale=ko&code=P3PT");
    render(<PopupStampPage initial={tour} locale="ko" initialCode="P3PT" />);
    await waitFor(() => expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(2));
  });
});

describe("pop-up stamp page, the signed-in board before the stamps are read", () => {
  afterEach(() => { auth.current = auth.guest; vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("says it is loading instead of showing 0 stamps, then shows the person's own board", async () => {
    auth.current = auth.member;
    let answer!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => { answer = resolve; })));
    render(<PopupStampPage initial={tour} locale="ko" initialCode={null} />);
    await screen.findByText("내 출석 기록을 불러오는 중이에요.");
    expect(document.querySelector("[data-stamps-loading]")).not.toBeNull();
    answer(Response.json(sqlAnswer.member));
    await waitFor(() => expect(screen.queryByText("내 출석 기록을 불러오는 중이에요.")).toBeNull());
    expect(document.querySelector("[data-stamps-loading]")).toBeNull();
  });

  it("lets the floating message button step aside while the stamp board is on screen", () => {
    render(<PopupStampPage initial={tour} locale="ko" initialCode={null} />);
    expect(document.querySelector("#stamps [data-floating-dm-avoid]")).not.toBeNull();
  });

  it("shows no loading line to a signed-out visitor", () => {
    render(<PopupStampPage initial={tour} locale="ko" initialCode={null} />);
    expect(screen.queryByText("내 출석 기록을 불러오는 중이에요.")).toBeNull();
  });
});

// The fixture is the real SQL answer of the FLENO tour (open 12/23 – 12/27 19:00 KST). Tests that type a code pin the clock inside those hours,
// so they keep passing after the tour has ended; the closed board is measured on its own below.
const duringTour = Date.parse(tour.startsAt) + 60 * 60_000;

describe("pop-up stamp page, outside the check-in hours", () => {
  afterEach(() => { auth.current = auth.guest; vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("keeps the code and the button closed and says when check-in opens, before the tour starts", () => {
    auth.current = auth.member;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.parse(tour.startsAt) - 60_000);
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    render(<PopupStampPage initial={tour} locale="ko" initialCode={null} />);
    expect(screen.getByText(/^출석은 .+부터 받아요\.$/)).toBeInTheDocument();
    expect(screen.queryByText("출석이 끝났어요.")).toBeNull();
    expect(screen.getByRole("button", { name: "출석하기" })).toBeDisabled();
  });

  it("keeps the code and the button closed and says check-in has ended, from the moment the tour ends", () => {
    auth.current = auth.member;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.parse(tour.endsAt));
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    render(<PopupStampPage initial={tour} locale="ko" initialCode={null} />);
    expect(screen.getByText("출석이 끝났어요.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "출석하기" })).toBeDisabled();
  });

  it("opens the button for a valid code inside the hours", () => {
    auth.current = auth.member;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(duringTour);
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    render(<PopupStampPage initial={tour} locale="ko" initialCode={null} />);
    fireEvent.change(screen.getByLabelText("출석 코드"), { target: { value: "P3PT" } });
    expect(screen.getByRole("button", { name: "출석하기" })).toBeEnabled();
    expect(screen.queryByText("출석이 끝났어요.")).toBeNull();
  });
});

describe("pop-up stamp page, a check-in that never answers", () => {
  afterEach(() => { auth.current = auth.guest; vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("frees the button and says the connection is slow after 8 seconds, then lets the next try go out", async () => {
    auth.current = auth.member;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(duringTour);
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

    await vi.advanceTimersByTimeAsync(8_100);
    await waitFor(() => expect(screen.getByText("연결이 늦어요. 다시 시도해 주세요.")).toBeInTheDocument());
    expect(document.querySelector("[data-loading='true']")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "출석하기" }));
    await waitFor(() => expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(2));
  });

  it("frees the button and says the connection is slow when the login token never comes", async () => {
    auth.current = { ...auth.member, getAccessToken: () => new Promise<string>(() => undefined) };
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(duringTour);
    const fetchMock = vi.fn((_url: string, _init?: RequestInit) => Promise.resolve(Response.json(sqlAnswer.guest)));
    vi.stubGlobal("fetch", fetchMock);
    render(<PopupStampPage initial={tour} locale="ko" initialCode={null} />);

    fireEvent.change(screen.getByLabelText("출석 코드"), { target: { value: "P3PT" } });
    fireEvent.click(screen.getByRole("button", { name: "출석하기" }));
    await waitFor(() => expect(document.querySelector("[data-loading='true']")).not.toBeNull());
    await vi.advanceTimersByTimeAsync(8_100);
    await waitFor(() => expect(screen.getByText("연결이 늦어요. 다시 시도해 주세요.")).toBeInTheDocument());
    expect(document.querySelector("[data-loading='true']")).toBeNull();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  });

  it("shows the stamp from the answer at once and keeps the success when the state read never comes back", async () => {
    auth.current = auth.member;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(duringTour);
    const fetchMock = vi.fn((url: string, init?: RequestInit) => init?.method === "POST"
      ? Promise.resolve(Response.json({ ...sqlAnswer.checkIn, status: "checked_in", stamped: 1, entered: false }))
      : new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", fetchMock);
    render(<PopupStampPage initial={tour} locale="ko" initialCode={null} />);

    fireEvent.change(screen.getByLabelText("출석 코드"), { target: { value: "P3PT" } });
    fireEvent.click(screen.getByRole("button", { name: "출석하기" }));
    await waitFor(() => expect(screen.getByText("FLENO 출석 완료")).toBeInTheDocument());
    expect(document.querySelector("[data-loading='true']")).toBeNull();
    expect(screen.getAllByText("미출석")).toHaveLength(tour.booths.length - 1);
    await vi.advanceTimersByTimeAsync(8_100);
    expect(screen.queryByText("출석하지 못했어요.")).toBeNull();
    expect(screen.queryByText("연결이 늦어요. 다시 시도해 주세요.")).toBeNull();
  });
});

describe("pop-up stamp page, the header balance after a payout", () => {
  afterEach(() => { auth.current = auth.guest; vi.useRealTimers(); vi.unstubAllGlobals(); });

  async function checkInWith(reward: { points: number; stamps: number; skippedReason?: "daily_limit" } | undefined) {
    auth.current = auth.member;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(duringTour);
    const changed = vi.fn();
    window.addEventListener("kyaa:group-wallet-changed", changed);
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => Response.json(init?.method === "POST" ? { ...sqlAnswer.checkIn, status: "checked_in", stamped: 1, entered: false, reward } : sqlAnswer.member));
    vi.stubGlobal("fetch", fetchMock);
    render(<PopupStampPage initial={tour} locale="ko" initialCode={null} />);
    fireEvent.change(screen.getByLabelText("출석 코드"), { target: { value: "P3PT" } });
    fireEvent.click(screen.getByRole("button", { name: "출석하기" }));
    await waitFor(() => expect(screen.getByText("FLENO 출석 완료")).toBeInTheDocument());
    window.removeEventListener("kyaa:group-wallet-changed", changed);
    return changed;
  }

  it("tells the header to read the balance again when the server paid points", async () => {
    expect(await checkInWith({ points: 5, stamps: 0 })).toHaveBeenCalledTimes(1);
  });

  it("leaves the header alone when nothing was paid", async () => {
    expect(await checkInWith({ points: 0, stamps: 0, skippedReason: "daily_limit" })).not.toHaveBeenCalled();
  });
});
