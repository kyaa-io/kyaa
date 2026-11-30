import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const auth = vi.hoisted(() => ({ authenticated: true, getAccessToken: vi.fn(async () => "token") }));
const ga4 = vi.hoisted(() => ({ sendGa4Event: vi.fn() }));
const push = vi.hoisted(() => ({ availability: "ready", enable: vi.fn(async () => "subscribed") }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => auth }));
vi.mock("@/features/analytics/client/ga4-client", () => ga4);
vi.mock("./push-subscription", () => ({ webPushAvailability: () => push.availability, enablePushNotifications: push.enable }));
import { WEB_PUSH_PROMPT_SNOOZE_MS, WebPushPrompt } from "./web-push-prompt";
import { webPushPrompt } from "@/i18n/catalogs/web-push-prompt";
import { webPushPromptKeys } from "@/i18n/catalogs/web-push-prompt";

const eligible = (prompt: boolean) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ prompt }), { status: 200 })));
beforeEach(() => { auth.authenticated = true; push.availability = "ready"; push.enable.mockResolvedValue("subscribed"); window.localStorage.clear(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("WebPushPrompt", () => {
  it("draws nothing until the server says this member is asked, and never calls the browser prompt on its own", async () => {
    eligible(false);
    const view = render(<WebPushPrompt locale="ko" source="raffle" />);
    await act(async () => { await Promise.resolve(); });
    expect(view.container.innerHTML).toBe("");
    expect(push.enable).not.toHaveBeenCalled();
  });
  it("asks in our own screen first; the browser permission only comes after pressing the button", async () => {
    eligible(true);
    render(<WebPushPrompt locale="ko" source="raffle" />);
    expect(await screen.findByText("최애 새 글·응모 결과를 알려 드릴까요?")).toBeTruthy();
    expect(push.enable).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "알림 받기" }));
    await screen.findByText("알림을 켰어요");
    expect(push.enable).toHaveBeenCalledWith(auth.getAccessToken, "raffle");
    expect(ga4.sendGa4Event.mock.calls.map((c) => c[1].action)).toEqual(["shown", "accept", "granted"]);
  });
  it("does not ask again for seven days after 'later'", async () => {
    eligible(true);
    const first = render(<WebPushPrompt locale="ko" source="favorite" />);
    fireEvent.click(await screen.findByRole("button", { name: "나중에" }));
    expect(first.container.innerHTML).toBe("");
    const stored = Number(window.localStorage.getItem("kyaa:web-push:snoozed-until"));
    expect(stored - Date.now()).toBeGreaterThan(WEB_PUSH_PROMPT_SNOOZE_MS - 5000);
    cleanup();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const second = render(<WebPushPrompt locale="ko" source="favorite" />);
    await act(async () => { await Promise.resolve(); });
    expect(second.container.innerHTML).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("hides and snoozes when the browser permission is refused", async () => {
    eligible(true);
    push.enable.mockResolvedValue("denied");
    const view = render(<WebPushPrompt locale="en" source="raffle" />);
    fireEvent.click(await screen.findByRole("button", { name: "Turn on" }));
    await waitFor(() => expect(view.container.innerHTML).toBe(""));
    expect(window.localStorage.getItem("kyaa:web-push:snoozed-until")).not.toBeNull();
  });
  it("shows the retry line when subscribing fails", async () => {
    eligible(true);
    push.enable.mockResolvedValue("failed");
    render(<WebPushPrompt locale="ko" source="raffle" />);
    fireEvent.click(await screen.findByRole("button", { name: "알림 받기" }));
    expect((await screen.findByRole("alert")).textContent).toBe("알림을 켜지 못했어요. 다시 시도해 주세요.");
  });
  it("shows only the add-to-home-screen steps on iPhone outside the installed app, and nothing when blocked or unsupported", async () => {
    eligible(true);
    push.availability = "install";
    render(<WebPushPrompt locale="ko" source="raffle" />);
    expect(await screen.findByText(webPushPrompt.ko.install)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "알림 받기" })).toBeNull();
    cleanup();
    for (const availability of ["blocked", "unsupported"]) {
      push.availability = availability;
      const view = render(<WebPushPrompt locale="ko" source="raffle" />);
      await act(async () => { await Promise.resolve(); });
      expect(view.container.innerHTML).toBe("");
      cleanup();
    }
  });
  it("stays hidden when signed out", async () => {
    auth.authenticated = false;
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const view = render(<WebPushPrompt locale="ko" source="raffle" />);
    await act(async () => { await Promise.resolve(); });
    expect(view.container.innerHTML).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("has every line in all 13 languages", () => {
    expect(Object.keys(webPushPrompt)).toHaveLength(13);
    for (const [locale, copy] of Object.entries(webPushPrompt)) for (const key of webPushPromptKeys) expect(copy[key].trim().length, `${locale}.${key}`).toBeGreaterThan(0);
  });
});
