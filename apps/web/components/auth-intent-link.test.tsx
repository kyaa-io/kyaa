import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AuthIntentLink,
  resolveAuthIntentDestination,
  resolveAuthIntentHref,
} from "./auth-intent-link";
import { createAuthIntent } from "./auth-intent";
import { takeOverlayTrigger } from "./ui/overlay/focus-return";
import { getSessionStorage } from "../features/reliability/client/session-storage";

const push = vi.fn();
let ready = true;
let authenticated = false;
const session = { ready: true, pending: false, ownerId: null as string | null, generation: 0 };
vi.mock("@/features/auth/client/auth-fallback", () => ({
  usePrivy: () => ({ ready, authenticated }),
}));
vi.mock("./byus-session-provider", () => ({ useByUsSession: () => session }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

describe("AuthIntentLink", () => {
  beforeEach(() => {
    push.mockReset();
    ready = true;
    authenticated = false;
    Object.assign(session, { ready: true, pending: false, ownerId: null, generation: 0 });
    takeOverlayTrigger();
    sessionStorage.clear();
    localStorage.clear();
    vi.spyOn(globalThis.crypto, "randomUUID").mockReturnValue("11111111-1111-4111-8111-111111111111");
  });

  const input = {
    sourcePath: "/c/kara/verify",
    sourceQuery: "?tab=home&locale=ko",
    actionType: "START_FAN_VERIFICATION",
    targetType: "celebrity",
    targetId: "kara",
  } as const;

  it("opens the intended login path even when the sessionStorage getter is blocked", () => {
    const getter = vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new DOMException("Storage blocked", "SecurityError");
    });
    try {
      render(<AuthIntentLink locale="ko" input={input}>팬 인증하기</AuthIntentLink>);
      fireEvent.click(screen.getByRole("link", { name: "팬 인증하기" }));
      expect(push).toHaveBeenCalledWith(expect.stringContaining("returnTo=%2Fc%2Fkara%2Fverify"));
      expect(push).toHaveBeenCalledWith(expect.stringContaining("intent=passport"));
    } finally {
      getter.mockRestore();
      getSessionStorage().removeItem("byus:auth-intent:v1:11111111-1111-4111-8111-111111111111");
    }
  });

  it("resolves pending, guest, and authenticated destinations without duplicating auth state", () => {
    const intent = createAuthIntent(input);

    expect(resolveAuthIntentDestination(intent, "ko", {
      ready: false,
      authenticated: false,
    })).toBeNull();
    expect(resolveAuthIntentHref(input, "ko", {
      ready: false,
      authenticated: false,
    })).toBeUndefined();
    expect(resolveAuthIntentDestination(intent, "ko", {
      ready: true,
      authenticated: false,
    })).toContain("/login?");
    expect(resolveAuthIntentDestination(intent, "ko", {
      ready: true,
      authenticated: true,
    })).toBe(
      "/c/kara/verify?tab=home&locale=ko&authIntent=11111111-1111-4111-8111-111111111111",
    );
    expect(resolveAuthIntentHref(input, "ko", {
      ready: true,
      authenticated: true,
    })).toBe("/c/kara/verify?tab=home&locale=ko");
  });

  it("keeps a safe fallback href and persists a durable exact action before client navigation", () => {
    render(
      <AuthIntentLink
        locale="ko"
        input={{
          sourcePath: "/live/kara-live",
          sourceQuery: "?locale=ko",
          returnAnchor: "#fan-code",
          actionType: "SUBMIT_FAN_CODE",
          targetType: "live_event",
          targetId: "kara-live",
        }}
      >로그인</AuthIntentLink>,
    );
    const link = screen.getByRole("link", { name: "로그인" });
    expect(link).toHaveAttribute("href", "/login?returnTo=%2Flive%2Fkara-live%3Flocale%3Dko%23fan-code&locale=ko&intent=attendance&entity=kara-live");

    fireEvent.click(link);
    expect(takeOverlayTrigger()?.element).toBe(link);
    expect(push).toHaveBeenCalledWith(expect.stringContaining("authIntent=11111111-1111-4111-8111-111111111111"));
    expect(JSON.parse(sessionStorage.getItem("byus:auth-intent:v1:11111111-1111-4111-8111-111111111111")!)).toMatchObject({
      actionType: "SUBMIT_FAN_CODE",
      targetId: "kara-live",
    });
    // A press in this tab keeps its intent in this tab only.
    expect(localStorage).toHaveLength(0);
  });

  it.each([
    ["Cmd", (link: HTMLElement) => fireEvent.click(link, { metaKey: true })],
    ["Ctrl", (link: HTMLElement) => fireEvent.click(link, { ctrlKey: true })],
    ["middle-button", (link: HTMLElement) => fireEvent(link, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }))],
  ])("leaves the intent its address names for the tab a %s press opens", (_name, press) => {
    render(<AuthIntentLink locale="ko" input={input} resumesInNewTab>팬 인증하기</AuthIntentLink>);
    const link = screen.getByRole("link", { name: "팬 인증하기" });
    expect(link.getAttribute("href")).toContain("returnTo=%2Fc%2Fkara%2Fverify%3Ftab%3Dhome%26locale%3Dko%26authIntent%3D");
    expect(press(link)).toBe(true);
    expect(push).not.toHaveBeenCalled();
    expect(sessionStorage).toHaveLength(0);
    expect(localStorage).toHaveLength(1);
    const key = localStorage.key(0)!;
    const left = JSON.parse(localStorage.getItem(key)!) as { id: string };
    expect(key).toBe(`byus:auth-intent:new-tab:v2:${left.id}`);
    expect(left).toMatchObject({ actionType: "START_FAN_VERIFICATION", targetId: "kara" });
    expect(new URL(link.getAttribute("href")!, "https://byus.local").searchParams.get("authIntent")).toBe(left.id);
  });

  it("leaves nothing for a new tab from a right-button press, a download, a signed-in member, or a link that does not resume there", () => {
    render(<AuthIntentLink locale="ko" input={input}>로그인</AuthIntentLink>);
    fireEvent.click(screen.getByRole("link", { name: "로그인" }), { metaKey: true });
    const view = render(<AuthIntentLink locale="ko" input={input} resumesInNewTab>팬 인증하기</AuthIntentLink>);
    const link = screen.getByRole("link", { name: "팬 인증하기" });
    fireEvent(link, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 2 }));
    fireEvent.click(link, { altKey: true });
    authenticated = true;
    view.rerender(<AuthIntentLink locale="ko" input={input} resumesInNewTab>팬 인증하기</AuthIntentLink>);
    fireEvent.click(screen.getByRole("link", { name: "팬 인증하기" }), { metaKey: true });
    expect(localStorage).toHaveLength(0);
  });

  it("provides a native login link while Privy initializes without a known owner", () => {
    ready = false;
    render(
      <AuthIntentLink locale="ko" input={input}>
        팬 인증하기
      </AuthIntentLink>,
    );

    const link = screen.getByRole("link", { name: "팬 인증하기" });
    expect(link).not.toHaveAttribute("aria-disabled");
    expect(link.getAttribute("href")).toMatch(/^\/login\?/);
    expect(push).not.toHaveBeenCalled();
    expect(sessionStorage).toHaveLength(0);
  });

  it("keeps even a safe fallback inert while the destination session is pending", () => {
    Object.assign(session, { ready: false, pending: true, ownerId: "owner-a", generation: 1 });
    render(
      <AuthIntentLink locale="ko" input={input} pendingHref="/c/kara?locale=ko">
        KARA 상세보기
      </AuthIntentLink>,
    );

    const link = screen.getByRole("link", { name: "KARA 상세보기" });
    expect(link).not.toHaveAttribute("href");
    expect(link).toHaveAttribute("aria-busy", "true");
    expect(link).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(link);
    expect(push).not.toHaveBeenCalled();
    expect(sessionStorage).toHaveLength(0);
  });

  it("routes an authenticated action directly with its durable intent", () => {
    authenticated = true;
    render(
      <AuthIntentLink locale="ko" input={input}>
        팬 인증하기
      </AuthIntentLink>,
    );

    const link = screen.getByRole("link", { name: "팬 인증하기" });
    expect(link).toHaveAttribute(
      "href",
      "/c/kara/verify?tab=home&locale=ko",
    );
    fireEvent.click(link);
    expect(push).toHaveBeenCalledWith(
      "/c/kara/verify?tab=home&locale=ko&authIntent=11111111-1111-4111-8111-111111111111",
    );
    expect(push).not.toHaveBeenCalledWith(expect.stringContaining("/login"));
  });

  it("starts a login intent only once across repeated activation", () => {
    vi.useFakeTimers();
    render(<AuthIntentLink locale="ko" input={input}>팬 인증하기</AuthIntentLink>);
    const link = screen.getByRole("link", { name: "팬 인증하기" });
    fireEvent.click(link);
    fireEvent.click(link);
    expect(push).toHaveBeenCalledTimes(1);
    expect(sessionStorage).toHaveLength(1);
    vi.advanceTimersByTime(1_000);
    fireEvent.click(link);
    expect(push).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it("exposes the shared primary emphasis and helper relationship", () => {
    render(
      <>
        <AuthIntentLink
          locale="ko"
          input={input}
          emphasis="primary"
          ariaDescribedBy="fan-action-help"
        >
          로그인하기
        </AuthIntentLink>
        <p id="fan-action-help">LIVE를 예약하려면 먼저 로그인해 주세요.</p>
      </>,
    );

    const link = screen.getByRole("link", { name: "로그인하기" });
    expect(link).toHaveAttribute("data-fan-action-emphasis", "primary");
    expect(link).toHaveAccessibleDescription(
      "LIVE를 예약하려면 먼저 로그인해 주세요.",
    );
  });

  it("reports a press only when it starts the sign-in trip", () => {
    const onBegin = vi.fn();
    const view = render(<AuthIntentLink locale="ko" input={input} onBegin={onBegin}>좋아요</AuthIntentLink>);
    session.ready = false;
    view.rerender(<AuthIntentLink locale="ko" input={input} onBegin={onBegin}>좋아요</AuthIntentLink>);
    fireEvent.click(screen.getByRole("link", { name: "좋아요" }));
    expect(onBegin).not.toHaveBeenCalled();
    session.ready = true;
    view.rerender(<AuthIntentLink locale="ko" input={input} onBegin={onBegin}>좋아요</AuthIntentLink>);
    fireEvent.click(screen.getByRole("link", { name: "좋아요" }));
    fireEvent.click(screen.getByRole("link", { name: "좋아요" }));
    expect(onBegin).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["Cmd", { metaKey: true }],
    ["Ctrl", { ctrlKey: true }],
    ["Shift", { shiftKey: true }],
  ])("reports a %s press that the browser opens in a new tab or window", (_name, keys) => {
    const onBegin = vi.fn();
    render(<AuthIntentLink locale="ko" input={input} onBegin={onBegin}>좋아요</AuthIntentLink>);
    // `true`: the link leaves the browser's own new-tab opening alone.
    expect(fireEvent.click(screen.getByRole("link", { name: "좋아요" }), keys)).toBe(true);
    expect(onBegin).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
  });

  it("reports a middle-button press but not a right-button press or a download", () => {
    const onBegin = vi.fn();
    render(<AuthIntentLink locale="ko" input={input} onBegin={onBegin}>좋아요</AuthIntentLink>);
    const link = screen.getByRole("link", { name: "좋아요" });
    fireEvent(link, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 2 }));
    fireEvent.click(link, { altKey: true });
    expect(onBegin).not.toHaveBeenCalled();
    fireEvent(link, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    expect(onBegin).toHaveBeenCalledTimes(1);
  });

  it("does not report new-tab presses while the session is still being checked", () => {
    const onBegin = vi.fn();
    session.ready = false;
    render(<AuthIntentLink locale="ko" input={input} onBegin={onBegin}>좋아요</AuthIntentLink>);
    const link = screen.getByRole("link", { name: "좋아요" });
    fireEvent.click(link, { metaKey: true });
    fireEvent(link, new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    expect(onBegin).not.toHaveBeenCalled();
  });

  it("reports a press that follows the plain sign-in address before sign-in has loaded", () => {
    ready = false;
    const onBegin = vi.fn();
    render(<AuthIntentLink locale="ko" input={input} onBegin={onBegin}>좋아요</AuthIntentLink>);
    fireEvent.click(screen.getByRole("link", { name: "좋아요" }));
    expect(onBegin).toHaveBeenCalledTimes(1);
  });
});
