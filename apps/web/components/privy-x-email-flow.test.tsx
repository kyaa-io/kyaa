import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState, useSyncExternalStore } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PrivyBridgeContext, type PrivyBridge } from "@/features/auth/client/privy-bridge";
import { AuthTransitionBoundary } from "./auth-transition-boundary";
import { ByUsSessionProvider } from "./byus-session-provider";
import { LoginPage } from "./login-page";

// An X account that brings no email, with the app's own routing: LoginPage leaves for the destination while the session is
// still being exchanged, the refusal sends the fan back to /login, and the email step finishes the same sign-in.
const router = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = { url: "/login?returnTo=%2Fmy&locale=ko", history: [] as string[] };
  const go = (url: string) => {
    state.url = url; state.history.push(url);
    window.history.replaceState({}, "", url);
    for (const listener of [...listeners]) listener();
  };
  return { state, go, subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; } };
});
const useUrl = () => new URL(useSyncExternalStore(router.subscribe, () => router.state.url), "http://localhost");
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: router.go, push: router.go, back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => useUrl().pathname,
  useSearchParams: () => useUrl().searchParams,
}));
vi.mock("./locale-provider", () => ({ useAppLocale: () => ({ locale: "ko" }), usePageLocale: () => "ko" }));
vi.mock("./fan-shell/fan-language-switch", () => ({ FanLanguageSwitch: () => null }));

const wallet = { type: "wallet", chainType: "ethereum", connectorType: "embedded", walletClientType: "privy" };
let linked: () => void;

function Routes() {
  const pathname = useUrl().pathname;
  return <AuthTransitionBoundary modal={null}>{pathname === "/login" ? <LoginPage appleLoginEnabled /> : <p>destination {pathname}</p>}</AuthTransitionBoundary>;
}

function App() {
  const [accounts, setAccounts] = useState([{ type: "twitter_oauth" }]);
  linked = () => setAccounts([{ type: "twitter_oauth" }, { type: "email" }]);
  const [fixed] = useState(() => ({
    logout: vi.fn(async () => {}), token: vi.fn(async () => "privy-token"),
    refreshUser: vi.fn(async () => ({ id: "did:privy:x-fan", linkedAccounts: [wallet] })),
    createWallet: vi.fn(async () => ({})),
    loginMethodsAvailable: vi.fn(async () => ({ email: true, twitter: true })),
  }));
  const bridge: PrivyBridge = {
    auth: { ready: true, authenticated: true, user: { id: "did:privy:x-fan", linkedAccounts: accounts }, getAccessToken: fixed.token, getPrivyAccessToken: fixed.token, logout: fixed.logout, login: () => {} },
    oauthLoading: false, startOAuth: async () => {}, subscribeOAuth: () => () => {}, loginMethodsAvailable: fixed.loginMethodsAvailable,
    openEmailLogin: () => {}, openEmailLink: () => linked(), openGoogleLogin: () => {}, refreshUser: fixed.refreshUser, createWallet: fixed.createWallet,
  };
  return <PrivyBridgeContext.Provider value={bridge}><ByUsSessionProvider><Routes /></ByUsSessionProvider></PrivyBridgeContext.Provider>;
}

describe("an X sign-in with no email, with the app's routing", () => {
  let refuse = true;
  beforeEach(() => {
    refuse = true;
    router.state.history.length = 0;
    router.go("/login?returnTo=%2Fmy&locale=ko");
    window.sessionStorage.clear();
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url !== "/api/auth/session") return new Response(null, { status: 401 });
      await new Promise((resolve) => setTimeout(resolve, 20));
      return refuse ? Response.json({ error: { code: "VERIFIED_EMAIL_REQUIRED" } }, { status: 403 }) : Response.json({ profile: { completed: true } });
    }));
  });

  it("comes back to the email step after the refusal, then finishes on the destination once the email is added", async () => {
    render(<App />);
    expect(await screen.findByText("이메일을 확인해 주세요.")).toBeInTheDocument();
    expect(router.state.history.some((url) => url.startsWith("/my"))).toBe(true);
    expect(router.state.url.startsWith("/login")).toBe(true);
    refuse = false;
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: "이메일로 계속하기" })); });
    await waitFor(() => expect(screen.getByText("destination /my")).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText("로그인을 마무리하고 있어요.")).toBeNull());
    expect(router.state.url).toBe("/my?locale=ko");
  });
});
