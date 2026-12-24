import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PrivyBridgeContext, type PrivyBridge, type PrivyOAuthListener } from "@/features/auth/client/privy-bridge";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { LoginPage } from "./login-page";
import { LoginStepGate } from "./login-step-gate";
import { ByUsSessionProvider, WALLET_CREATION_TIMEOUT_MS } from "./byus-session-provider";
import { signupFunnelTracker } from "../features/analytics/client/signup-funnel-tracker";
import { AdminLogin } from "./admin/admin-login";

// Privy mode (AUTH_PROVIDER=privy, PRIVY-RESTORE-1115): the page reads Privy only through PrivyBridgeContext.
const navigation = vi.hoisted(() => ({ replace: vi.fn(), back: vi.fn(), query: "returnTo=%2Fmy&locale=ko" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: navigation.replace, back: navigation.back }),
  useSearchParams: () => new URLSearchParams(navigation.query),
  usePathname: () => "/login",
}));

const wallet = { type: "wallet", chainType: "ethereum", connectorType: "embedded", walletClientType: "privy" };
let listeners: Set<PrivyOAuthListener>;
let bridge: PrivyBridge;
let state: { ready: boolean; authenticated: boolean; userId: string | null; linkedAccounts?: Array<{ type: string }> };

function makeBridge(): PrivyBridge {
  return {
    auth: {
      ready: state.ready, authenticated: state.authenticated,
      user: state.authenticated && state.userId ? { id: state.userId, linkedAccounts: state.linkedAccounts ?? [] } : null,
      getAccessToken: vi.fn(async () => "privy-token"), getPrivyAccessToken: vi.fn(async () => "privy-token"), logout: vi.fn(async () => {}), login: vi.fn(),
    },
    oauthLoading: false,
    startOAuth: vi.fn(async () => {}),
    subscribeOAuth: (listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    loginMethodsAvailable: vi.fn(async () => ({ email: true, twitter: true })),
    openEmailLogin: vi.fn(),
    openEmailLink: vi.fn(),
    openGoogleLogin: vi.fn(),
    refreshUser: vi.fn(async () => ({ id: "did:privy:fan", linkedAccounts: [] })),
    createWallet: vi.fn(async () => ({ address: "0x1" })),
  };
}

const withBridge = (children: ReactNode) => <PrivyBridgeContext.Provider value={bridge}>{children}</PrivyBridgeContext.Provider>;
const fetchMock = vi.fn();
// As in the app: LoginStepGate stands between the session and the page.
const loginScreen = () => withBridge(<ByUsSessionProvider><LoginStepGate><LoginPage appleLoginEnabled /></LoginStepGate></ByUsSessionProvider>);

beforeEach(() => {
  listeners = new Set();
  state = { ready: true, authenticated: false, userId: null };
  bridge = makeBridge();
  navigation.query = "returnTo=%2Fmy&locale=ko";
  navigation.replace.mockReset();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => {
    if (url === "/api/auth/session") return new Response(JSON.stringify({ profile: { completed: true } }), { status: 200 });
    return new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED" } }), { status: 401 });
  });
  vi.stubGlobal("fetch", fetchMock);
  window.sessionStorage.clear();
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });

function AuthProbe() {
  const auth = useByUsAuth();
  return <output>{JSON.stringify({ ready: auth.ready, authenticated: auth.authenticated, user: auth.user?.id ?? null })}</output>;
}

describe("privy mode", () => {
  it("useByUsAuth reads the Privy bridge when no Cognito provider is mounted", () => {
    state = { ready: true, authenticated: true, userId: "did:privy:fan" };
    bridge = makeBridge();
    render(withBridge(<AuthProbe />));
    expect(screen.getByRole("status")).toHaveTextContent('{"ready":true,"authenticated":true,"user":"did:privy:fan"}');
  });

  it("starts Google and Apple in Privy, never through the Cognito route, and hides the Cognito-only methods", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign, origin: "http://localhost", href: "http://localhost/login" });
    render(withBridge(<ByUsSessionProvider><LoginPage appleLoginEnabled cognitoKakaoEnabled /></ByUsSessionProvider>));
    expect(screen.queryByRole("button", { name: "카카오로 계속하기" })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: /이메일/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Google로 계속하기/ }));
    await waitFor(() => expect(bridge.startOAuth).toHaveBeenCalledWith("google"));
    // The browser is leaving for Google: a second tap starts nothing.
    expect(screen.getByRole("button", { name: /Apple로 계속하기/ })).toBeDisabled();
    expect(assign).not.toHaveBeenCalled();
  });

  it.each([
    ["iPhone Instagram", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/22B83 Instagram 350.0.2.15.84"],
    ["iPhone X", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/22B83 Twitter for iPhone"],
    ["Android X", "Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A; wv) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36 TwitterAndroid"],
    ["Android TikTok", "Mozilla/5.0 (Linux; Android 14; SM-S918N Build/UP1A; wv) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36 musical_ly_36.5.0"],
    ["Telegram", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/22B83 Telegram"],
  ])("puts email first, then X, then Apple, and no Google button inside %s", async (_name, ua) => {
      const agent = vi.spyOn(navigator,"userAgent","get").mockReturnValue(ua);
      try {
        render(withBridge(<ByUsSessionProvider><LoginPage appleLoginEnabled /></ByUsSessionProvider>));
        const apple = screen.getByRole("button",{name:/Apple로 계속하기/});
        const email = await screen.findByRole("button",{name:/이메일로 계속하기/});
        const x = screen.getByRole("button",{name:/X로 계속하기/});
        expect(Boolean(email.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
        expect(Boolean(x.compareDocumentPosition(apple) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
        expect(screen.queryByRole("button",{name:/Google로 계속하기/})).toBeNull();
        fireEvent.click(email);
        expect(bridge.openEmailLogin).toHaveBeenCalledOnce();
      } finally { agent.mockRestore(); }
    });
  it("keeps email and X off the in-app screen while Privy has them switched off (email answers 403 not allowed)", async () => {
    bridge.loginMethodsAvailable = vi.fn(async () => ({ email: false, twitter: false }));
    const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/22B83 Twitter for iPhone");
    try {
      render(withBridge(<ByUsSessionProvider><LoginPage appleLoginEnabled /></ByUsSessionProvider>));
      await waitFor(() => expect(bridge.loginMethodsAvailable).toHaveBeenCalled());
      expect(screen.queryByRole("button", { name: /이메일로 계속하기/ })).toBeNull();
      expect(screen.queryByRole("button", { name: /X로 계속하기/ })).toBeNull();
      expect(screen.getByRole("button", { name: /Apple로 계속하기/ })).toBeEnabled();
      expect(screen.getByRole("button", { name: "로그인 링크 복사" })).toBeEnabled();
    } finally { agent.mockRestore(); }
  });
  it("orders the ordinary browser Google, email, X, Apple with no browser hint, and starts X in Privy", async () => {
    const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1");
    try {
      render(withBridge(<ByUsSessionProvider><LoginPage appleLoginEnabled /></ByUsSessionProvider>));
      const google = screen.getByRole("button", { name: /Google로 계속하기/ });
      const email = await screen.findByRole("button", { name: /이메일로 계속하기/ });
      const x = screen.getByRole("button", { name: /X로 계속하기/ });
      const apple = screen.getByRole("button", { name: /Apple로 계속하기/ });
      const order = [google, email, x, apple];
      for (let index = 1; index < order.length; index += 1) {
        expect(Boolean(order[index - 1]!.compareDocumentPosition(order[index]!) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
      }
      expect(screen.queryByRole("button", { name: "로그인 링크 복사" })).toBeNull();
      fireEvent.click(x);
      await waitFor(() => expect(bridge.startOAuth).toHaveBeenCalledWith("twitter"));
      fireEvent.click(email);
      expect(bridge.openEmailLogin).not.toHaveBeenCalled(); // the X start is under way
    } finally { agent.mockRestore(); }
  });
  it("asks an X account with no email for an email code, then retries the same login once the address is linked", async () => {
    state = { ready: true, authenticated: true, userId: "did:privy:x-fan", linkedAccounts: [{ type: "twitter_oauth" }] };
    const refreshUser = vi.fn(async () => ({ id: "did:privy:x-fan", linkedAccounts: [wallet] }));
    bridge = { ...makeBridge(), refreshUser };
    fetchMock.mockImplementation(async (url: string) => url === "/api/auth/session"
      ? new Response(JSON.stringify({ error: { code: "VERIFIED_EMAIL_REQUIRED" } }), { status: 403 })
      : new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED" } }), { status: 401 }));
    const view = render(loginScreen());
    const link = await screen.findByRole("button", { name: "이메일로 계속하기" });
    expect(screen.getByText(/X 계정에는 이메일이 없어요/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다른 계정으로 로그인" })).toBeEnabled();
    fireEvent.click(link);
    expect(bridge.openEmailLink).toHaveBeenCalledOnce();
    const sessionCalls = () => fetchMock.mock.calls.filter(([url]) => url === "/api/auth/session").length;
    const before = sessionCalls();
    fetchMock.mockImplementation(async (url: string) => url === "/api/auth/session"
      ? new Response(JSON.stringify({ profile: { completed: true } }), { status: 200 })
      : new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED" } }), { status: 401 }));
    state = { ...state, linkedAccounts: [{ type: "twitter_oauth" }, { type: "email" }] };
    bridge = { ...makeBridge(), refreshUser, openEmailLink: bridge.openEmailLink };
    view.rerender(loginScreen());
    await waitFor(() => expect(sessionCalls()).toBeGreaterThan(before));
  });
  // RAFFLE-FUNNEL-CHECK-1123: inside X the "Google · Safari ↗" link did nothing (X ignores x-safari-https://). It is replaced by
  // the copy-link notice, and the copied sign-in link keeps the raffle's ?enter=1 so entry continues in the browser.
  it("shows the open-in-browser notice and copy link in place of the dead Google link inside X", async () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign, origin: "https://kyaa.io", href: "https://kyaa.io/login" });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText } });
    navigation.query = "returnTo=%2Fs%2Fraffle%3Fenter%3D1&locale=en";
    const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Twitter for iPhone");
    try {
      render(withBridge(<ByUsSessionProvider><LoginPage appleLoginEnabled /></ByUsSessionProvider>));
      expect(screen.queryByRole("button", { name: /Safari/ })).toBeNull();
      expect(screen.getByRole("status")).toHaveTextContent("Open in your browser to log in with Google.");
      fireEvent.click(screen.getByRole("button", { name: "Copy login link" }));
      await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
      const link = new URL(String(writeText.mock.calls[0]?.[0]));
      expect(link.origin + link.pathname).toBe("https://kyaa.io/login");
      const back = new URL(link.searchParams.get("returnTo") ?? "", "https://kyaa.io");
      expect(back.pathname).toBe("/s/raffle");
      expect(back.searchParams.get("enter")).toBe("1");
      expect(assign).not.toHaveBeenCalled();
    } finally { agent.mockRestore(); }
  });
  it("copies the raffle link with its campaign tag on the login address too", async () => {
    vi.stubGlobal("location", { ...window.location, assign: vi.fn(), origin: "https://kyaa.io", href: "https://kyaa.io/login" });
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText } });
    navigation.query = new URLSearchParams({ returnTo: "/s/raffle?utm_source=x&utm_medium=paid&utm_campaign=raffle-1125&utm_content=x-ad-1&enter=1", locale: "en" }).toString();
    const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Twitter for iPhone");
    try {
      render(withBridge(<ByUsSessionProvider><LoginPage appleLoginEnabled /></ByUsSessionProvider>));
      fireEvent.click(screen.getByRole("button", { name: "Copy login link" }));
      await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
      const link = new URL(String(writeText.mock.calls[0]?.[0]));
      expect(Object.fromEntries([...link.searchParams].filter(([key]) => key.startsWith("utm_")))).toEqual({ utm_source: "x", utm_medium: "paid", utm_campaign: "raffle-1125", utm_content: "x-ad-1" });
      const back = new URL(link.searchParams.get("returnTo") ?? "", "https://kyaa.io");
      expect(back.searchParams.get("utm_campaign")).toBe("raffle-1125");
      expect(back.searchParams.get("enter")).toBe("1");
    } finally { agent.mockRestore(); }
  });
  it("keeps the Google hand-off link where it works and adds the notice after a tap", () => {
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign, origin: "https://kyaa.io", href: "https://kyaa.io/login" });
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
    const agent = vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 KAKAOTALK 11.0.0");
    try {
      render(withBridge(<ByUsSessionProvider><LoginPage appleLoginEnabled /></ByUsSessionProvider>));
      expect(screen.getByRole("button", { name: "로그인 링크 복사" })).toBeEnabled();
      fireEvent.click(screen.getByRole("button", { name: /Google · Safari/ }));
      expect(String(assign.mock.calls[0]?.[0])).toMatch(/^kakaotalk:\/\/web\/openExternal\?url=/);
      expect(screen.getByRole("button", { name: "로그인 링크 복사" })).toBeEnabled();
    } finally { agent.mockRestore(); }
  });
  it("starts Apple in Privy", async () => {
    render(withBridge(<ByUsSessionProvider><LoginPage appleLoginEnabled /></ByUsSessionProvider>));
    fireEvent.click(screen.getByRole("button", { name: /Apple로 계속하기/ }));
    await waitFor(() => expect(bridge.startOAuth).toHaveBeenCalledWith("apple"));
  });

  it("shows the login error when Privy reports an OAuth failure", async () => {
    render(withBridge(<ByUsSessionProvider><LoginPage /></ByUsSessionProvider>));
    await waitFor(() => expect(listeners.size).toBe(1));
    act(() => { for (const listener of listeners) listener.onError(); });
    expect(await screen.findByRole("alert")).toHaveTextContent("로그인을 마치지 못했어요. 다시 시도해 주세요.");
  });

  it("shows no error when the fan closes the login window", async () => {
    render(withBridge(<ByUsSessionProvider><LoginPage appleLoginEnabled /></ByUsSessionProvider>));
    await waitFor(() => expect(listeners.size).toBe(1));
    act(() => { for (const listener of listeners) listener.onError("provider_error"); });
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    act(() => { for (const listener of listeners) listener.onError("cancelled"); });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("button", { name: /Apple로 계속하기/ })).toBeEnabled();
  });

  it("on the OAuth return confirms the Privy user, creates the missing embedded wallet, then syncs the session with the Privy token", async () => {
    render(withBridge(<ByUsSessionProvider><LoginPage /></ByUsSessionProvider>));
    await waitFor(() => expect(listeners.size).toBe(1));
    act(() => { for (const listener of listeners) listener.onComplete("did:privy:fan"); });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/auth/session", expect.objectContaining({ method: "POST", headers: expect.objectContaining({ authorization: "Bearer privy-token" }) })));
    expect(bridge.refreshUser).toHaveBeenCalled();
    expect(bridge.createWallet).toHaveBeenCalledTimes(1);
  });

  it("does not create a wallet the Privy user already has", async () => {
    bridge = { ...makeBridge(), refreshUser: vi.fn(async () => ({ id: "did:privy:fan", linkedAccounts: [wallet] })) };
    render(withBridge(<ByUsSessionProvider><LoginPage /></ByUsSessionProvider>));
    await waitFor(() => expect(listeners.size).toBe(1));
    act(() => { for (const listener of listeners) listener.onComplete("did:privy:fan"); });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/auth/session", expect.anything()));
    expect(bridge.createWallet).not.toHaveBeenCalled();
  });

  const sessionCallHeaders = () => fetchMock.mock.calls.filter(([url]) => url === "/api/auth/session")
    .map(([, init]) => (init as RequestInit).headers as Record<string, string>);

  it("asks for the early answer, and when the wallet is still pending asks again without the header", async () => {
    fetchMock.mockImplementation(async (url: string) => url === "/api/auth/session"
      ? new Response(JSON.stringify({ profile: { completed: true }, walletPending: true }), { status: 200 })
      : new Response(null, { status: 401 }));
    render(withBridge(<ByUsSessionProvider><LoginPage /></ByUsSessionProvider>));
    await waitFor(() => expect(listeners.size).toBe(1));
    act(() => { for (const listener of listeners) listener.onComplete("did:privy:fan"); });
    await waitFor(() => expect(sessionCallHeaders()).toHaveLength(2));
    const [first, second] = sessionCallHeaders();
    expect(first).toMatchObject({ "X-Kyaa-Session-Wallet": "deferred", authorization: "Bearer privy-token" });
    expect(second).not.toHaveProperty("X-Kyaa-Session-Wallet");
    expect(second).toMatchObject({ authorization: "Bearer privy-token" });
  });

  it("does not ask again when the wallet was already linked", async () => {
    render(withBridge(<ByUsSessionProvider><LoginPage /></ByUsSessionProvider>));
    await waitFor(() => expect(listeners.size).toBe(1));
    act(() => { for (const listener of listeners) listener.onComplete("did:privy:fan"); });
    await waitFor(() => expect(sessionCallHeaders()).toHaveLength(1));
    await new Promise((done) => setTimeout(done, 50));
    expect(sessionCallHeaders()).toHaveLength(1);
  });

  it("keeps the signed-in state when the background wallet request fails", async () => {
    let calls = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (url !== "/api/auth/session") return new Response(null, { status: 401 });
      calls += 1;
      return calls === 1
        ? new Response(JSON.stringify({ profile: { completed: true }, walletPending: true }), { status: 200 })
        : new Response(JSON.stringify({ error: { code: "INVALID_WALLET" } }), { status: 422 });
    });
    render(withBridge(<ByUsSessionProvider><LoginPage /></ByUsSessionProvider>));
    await waitFor(() => expect(listeners.size).toBe(1));
    act(() => { for (const listener of listeners) listener.onComplete("did:privy:fan"); });
    await waitFor(() => expect(calls).toBe(2));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  const sessionBodies = () => fetchMock.mock.calls.filter(([url]) => url === "/api/auth/session")
    .map(([, init]) => JSON.parse(String((init as RequestInit).body)) as { createMissingWallet?: boolean });
  const completeOAuth = async () => {
    await waitFor(() => expect(listeners.size).toBe(1));
    act(() => { for (const listener of listeners) listener.onComplete("did:privy:fan"); });
  };

  it("finishes the login when the browser wallet never arrives: the server creates it, and a new page drops Privy's stuck window", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const replace = vi.fn();
    vi.stubGlobal("location", { ...window.location, pathname: "/login", search: "?returnTo=%2Fmy&locale=ko", hash: "", replace, assign: vi.fn(), origin: "http://localhost", href: "http://localhost/login?returnTo=%2Fmy&locale=ko" });
    bridge = { ...makeBridge(), createWallet: vi.fn(() => new Promise<never>(() => {})) };
    const result = vi.spyOn(signupFunnelTracker, "result");
    render(withBridge(<ByUsSessionProvider><LoginPage /></ByUsSessionProvider>));
    await completeOAuth();
    await act(async () => { await vi.advanceTimersByTimeAsync(WALLET_CREATION_TIMEOUT_MS - 1000); });
    expect(sessionBodies()).toEqual([]);
    await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/my?locale=ko"));
    expect(sessionBodies()).toEqual([expect.objectContaining({ createMissingWallet: true })]);
    expect(result.mock.calls.map(([, outcome, stage, reason]) => [outcome, stage, reason]))
      .toEqual([["failed", "wallet", "timeout"], ["succeeded", "session", "none"]]);
  });

  it("reloads to /login when a stuck wallet is followed by a step, even from a destination that rewrote its address", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const replace = vi.fn();
    vi.stubGlobal("location", { ...window.location, pathname: "/", search: "", hash: "", replace, assign: vi.fn(), origin: "http://localhost", href: "http://localhost/" });
    bridge = { ...makeBridge(), createWallet: vi.fn(() => new Promise<never>(() => {})) };
    fetchMock.mockImplementation(async (url: string) => url === "/api/auth/session"
      ? new Response(JSON.stringify({ error: { code: "VERIFIED_EMAIL_REQUIRED" } }), { status: 403 })
      : new Response(null, { status: 401 }));
    render(loginScreen());
    await completeOAuth();
    await act(async () => { await vi.advanceTimersByTimeAsync(WALLET_CREATION_TIMEOUT_MS + 1000); });
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/login?returnTo=%2Fmy%3Flocale%3Dko&locale=ko"));
    expect(navigation.replace).not.toHaveBeenCalled();
  });

  it("retries once for an added email: a second refusal stays on the step without a loop", async () => {
    state = { ready: true, authenticated: true, userId: "did:privy:x-fan", linkedAccounts: [{ type: "twitter_oauth" }] };
    const refreshUser = vi.fn(async () => ({ id: "did:privy:x-fan", linkedAccounts: [wallet] }));
    bridge = { ...makeBridge(), refreshUser };
    fetchMock.mockImplementation(async (url: string) => url === "/api/auth/session"
      ? new Response(JSON.stringify({ error: { code: "VERIFIED_EMAIL_REQUIRED" } }), { status: 403 })
      : new Response(null, { status: 401 }));
    const view = render(loginScreen());
    expect(await screen.findByText("이메일을 확인해 주세요.")).toBeInTheDocument();
    const sessionCalls = () => fetchMock.mock.calls.filter(([url]) => url === "/api/auth/session").length;
    expect(sessionCalls()).toBe(1);
    state = { ...state, linkedAccounts: [{ type: "twitter_oauth" }, { type: "email" }] };
    bridge = { ...makeBridge(), refreshUser };
    view.rerender(loginScreen());
    await waitFor(() => expect(sessionCalls()).toBe(2));
    expect(await screen.findByText("이메일을 확인해 주세요.")).toBeInTheDocument();
    await act(() => new Promise<void>((resolve) => { setTimeout(resolve, 200); }));
    expect(sessionCalls()).toBe(2);
  });

  // The other ways in: a failure that is not a step keeps its own screen, and the session provider must not stack a
  // second login over the one already on /login (the move would be taken by @modal/(.)login).
  it.each(["google", "apple", "email"] as const)("a failed %s login still on /login does not move to /login again", async (provider) => {
    signupFunnelTracker.beginLogin(provider, "provider", "ko");
    vi.stubGlobal("location", { ...window.location, pathname: "/login", search: "?returnTo=%2Fmy&locale=ko", hash: "", replace: vi.fn(), assign: vi.fn(), origin: "http://localhost", href: "http://localhost/login?returnTo=%2Fmy&locale=ko" });
    state = { ready: true, authenticated: true, userId: "did:privy:fan" };
    bridge = { ...makeBridge(), refreshUser: vi.fn(async () => ({ id: "did:privy:fan", linkedAccounts: [wallet] })) };
    fetchMock.mockImplementation(async () => new Response(null, { status: 500 }));
    render(loginScreen());
    expect(await screen.findByText("로그인 정보를 안전하게 연결하지 못했어요.")).toBeInTheDocument();
    expect(navigation.replace.mock.calls.filter(([url]) => String(url).startsWith("/login"))).toEqual([]);
  });

  it("does not start a second browser wallet on the page that follows a stuck one", async () => {
    window.sessionStorage.setItem("byus.wallet.gave-up.v1", "did:privy:fan");
    render(withBridge(<ByUsSessionProvider><LoginPage /></ByUsSessionProvider>));
    await completeOAuth();
    await waitFor(() => expect(sessionBodies()).toEqual([expect.objectContaining({ createMissingWallet: true })]));
    expect(bridge.createWallet).not.toHaveBeenCalled();
    await waitFor(() => expect(window.sessionStorage.getItem("byus.wallet.gave-up.v1")).toBeNull());
  });

  it("goes on to the server when the browser wallet call fails outright, without reloading", async () => {
    state = { ready: true, authenticated: true, userId: "did:privy:fan" };
    bridge = { ...makeBridge(), createWallet: vi.fn(async () => { throw new Error("Wallet proxy not initialized"); }) };
    render(withBridge(<ByUsSessionProvider><LoginPage /></ByUsSessionProvider>));
    await waitFor(() => expect(sessionBodies()).toEqual([expect.objectContaining({ createMissingWallet: true })]));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/my?locale=ko"));
  });

  it("keeps the way in on a retry after the redirect, so an X login that adds its email still counts as X", async () => {
    signupFunnelTracker.beginLogin("twitter", "provider", "ko");
    state = { ready: true, authenticated: true, userId: "did:privy:x-fan", linkedAccounts: [{ type: "twitter_oauth" }] };
    const refreshUser = vi.fn(async () => ({ id: "did:privy:x-fan", linkedAccounts: [wallet] }));
    bridge = { ...makeBridge(), refreshUser };
    fetchMock.mockImplementation(async (url: string) => url === "/api/auth/session"
      ? new Response(JSON.stringify({ error: { code: "VERIFIED_EMAIL_REQUIRED" } }), { status: 403 })
      : new Response(null, { status: 401 }));
    const view = render(loginScreen());
    expect(await screen.findByText("이메일을 확인해 주세요.")).toBeInTheDocument();
    const begin = vi.spyOn(signupFunnelTracker, "beginLogin");
    state = { ...state, linkedAccounts: [{ type: "twitter_oauth" }, { type: "email" }] };
    bridge = { ...makeBridge(), refreshUser };
    view.rerender(loginScreen());
    await waitFor(() => expect(begin).toHaveBeenCalledWith("twitter", "retry", "ko"));
  });

  it.each([
    ["apple", "", 1],
    ["email", "", 0],
    ["apple", "&privy_oauth_code=c&privy_oauth_state=s&privy_oauth_provider=apple", 0],
  ] as const)("ends an abandoned %s login when the fan is back on the page (query %s)", async (provider, extra, ended) => {
    signupFunnelTracker.beginLogin(provider, "provider", "ko");
    navigation.query = `returnTo=%2Fmy&locale=ko${extra}`;
    const result = vi.spyOn(signupFunnelTracker, "result");
    render(withBridge(<ByUsSessionProvider><LoginPage appleLoginEnabled /></ByUsSessionProvider>));
    await waitFor(() => expect(listeners.size).toBe(1));
    expect(result.mock.calls.map(([, outcome, stage, reason]) => [outcome, stage, reason]))
      .toEqual(ended ? [["failed", "oauth", "cancelled"]] : []);
  });

  it("waits for Privy to clean its OAuth return parameters before navigating away", async () => {
    navigation.query = "returnTo=%2Fmy&locale=ko&privy_oauth_code=c&privy_oauth_state=s&privy_oauth_provider=google";
    state = { ready: true, authenticated: true, userId: "did:privy:fan" };
    bridge = { ...makeBridge(), refreshUser: vi.fn(async () => ({ id: "did:privy:fan", linkedAccounts: [wallet] })) };
    const view = render(withBridge(<ByUsSessionProvider><LoginPage /></ByUsSessionProvider>));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/auth/session", expect.anything()));
    await act(async () => {});
    expect(navigation.replace).not.toHaveBeenCalled();
    navigation.query = "returnTo=%2Fmy&locale=ko";
    view.rerender(withBridge(<ByUsSessionProvider><LoginPage /></ByUsSessionProvider>));
    await waitFor(() => expect(navigation.replace).toHaveBeenCalledWith("/my?locale=ko"));
  });

  it("opens Privy's Google login for the operator login", () => {
    render(withBridge(<AdminLogin />));
    fireEvent.click(screen.getByRole("button", { name: /Google로 관리자 로그인/ }));
    expect(bridge.openGoogleLogin).toHaveBeenCalledTimes(1);
  });
});
