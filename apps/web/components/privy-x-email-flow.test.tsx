import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve as resolvePath } from "node:path";
import { useEffect, useState, useSyncExternalStore } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PrivyBridgeContext, type PrivyBridge } from "@/features/auth/client/privy-bridge";
import { AuthTransitionBoundary } from "./auth-transition-boundary";
import { ByUsSessionProvider } from "./byus-session-provider";
import { LoginPage } from "./login-page";
import { LoginStepGate } from "./login-step-gate";

// An X account that brings no email, with the app's own routing: LoginPage leaves for the destination while the session is
// still being exchanged, and the refusal asks the fan for an email wherever that navigation has got to.
// The router copies what the app does: destinations rewrite their address, a slow page commits after the refusal, and an
// in-app move to /login is taken by @modal/(.)login, which draws a second LoginPage over the page already there.
const router = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const rewrites: Record<string, string> = { "/?locale=ko": "/", "/my?locale=ko": "/my", "/c/elina?locale=ko": "/elina" };
  const state = { view: { url: "/", page: "/", modal: false }, delay: 0, turn: 0, history: [] as string[] };
  const show = (view: typeof state.view) => {
    state.view = view; state.history.push(view.url);
    window.history.replaceState({}, "", view.url);
    for (const listener of [...listeners]) listener();
  };
  return {
    state,
    /** A new document: the address itself is the page. */
    open: (url: string) => { state.turn += 1; show({ url, page: url, modal: false }); },
    /** router.replace / push. A later move cancels one that has not committed. */
    go: (url: string) => {
      const turn = ++state.turn;
      if (new URL(url, "http://localhost").pathname === "/login") { show({ ...state.view, url, modal: true }); return; }
      const arrived = rewrites[url] ?? url;
      setTimeout(() => { if (turn === state.turn) show({ url: arrived, page: arrived, modal: false }); }, state.delay);
    },
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
});
const useView = () => useSyncExternalStore(router.subscribe, () => router.state.view);
const useUrl = () => new URL(useView().url, "http://localhost");
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: router.go, push: router.go, back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => useUrl().pathname,
  useSearchParams: () => useUrl().searchParams,
}));
vi.mock("./locale-provider", () => ({ useAppLocale: () => ({ locale: "ko" }), usePageLocale: () => "ko" }));
vi.mock("./fan-shell/fan-language-switch", () => ({ FanLanguageSwitch: () => null }));

const wallet = { type: "wallet", chainType: "ethereum", connectorType: "embedded", walletClientType: "privy" };
const SESSION_DELAY_MS = 40;
let linked: () => void;

function Routes() {
  const view = useView();
  const page = new URL(view.page, "http://localhost").pathname;
  return <AuthTransitionBoundary modal={view.modal ? <LoginPage presentation="overlay" appleLoginEnabled /> : null}>
    {page === "/login" ? <LoginPage appleLoginEnabled /> : <p>destination {page}</p>}
  </AuthTransitionBoundary>;
}

function App() {
  const [accounts, setAccounts] = useState([{ type: "twitter_oauth" }]);
  useEffect(() => { linked = () => setAccounts([{ type: "twitter_oauth" }, { type: "email" }]); }, []);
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
  return <PrivyBridgeContext.Provider value={bridge}><ByUsSessionProvider><LoginStepGate><Routes /></LoginStepGate></ByUsSessionProvider></PrivyBridgeContext.Provider>;
}

const STEP_TITLE = "이메일을 확인해 주세요.";
const BANNER = /로그인 연결을 마치지 못했어요/;
const settle = (ms: number) => act(() => new Promise<void>((resolve) => { setTimeout(resolve, ms); }));

describe("an X sign-in with no email, with the app's routing", () => {
  // The table below composes the gate itself, so the app's own wiring is pinned here: outside the page chrome, around the route.
  it("has the step's owner around the whole route in the root layout", () => {
    expect(readFileSync(resolvePath(__dirname, "../app/layout.tsx"), "utf8"))
      .toContain("<LoginStepGate><PersistentFanLayout><AuthTransitionBoundary modal={modal}>{children}</AuthTransitionBoundary></PersistentFanLayout></LoginStepGate>");
  });
  let refuse = true;
  const sessionRequests = vi.fn();
  beforeEach(() => {
    refuse = true;
    sessionRequests.mockClear();
    router.state.history.length = 0;
    window.sessionStorage.clear();
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url !== "/api/auth/session") return new Response(null, { status: 401 });
      sessionRequests();
      await new Promise((resolve) => setTimeout(resolve, SESSION_DELAY_MS));
      return refuse ? Response.json({ error: { code: "VERIFIED_EMAIL_REQUIRED" } }, { status: 403 }) : Response.json({ profile: { completed: true } });
    }));
  });

  // The five destinations of LOGIN-FIX-1128-R3 (captures/route-results.jsonl), each with a page that commits before the
  // refusal and one that commits after it.
  it.each([
    ["/", "/", "before", 0],
    ["/", "/", "after", 120],
    ["/my", "/my", "before", 0],
    ["/my", "/my", "after", 120],
    ["/c/elina", "/elina", "before", 0],
    ["/c/elina", "/elina", "after", 120],
    ["/live", "/live", "before", 0],
    ["/live", "/live", "after", 120],
    ["/goods", "/goods", "before", 0],
    ["/goods", "/goods", "after", 120],
  ])("to %s (arrives at %s, %s the refusal): one email step, no failure banner, then the destination", async (returnTo, arrived, _when, delay) => {
    router.state.delay = delay;
    router.open(`/login?returnTo=${encodeURIComponent(returnTo)}&locale=ko`);
    render(<App />);
    expect(await screen.findByText(STEP_TITLE)).toBeInTheDocument();
    await settle(250); // every pending move has committed by now
    expect(screen.queryAllByText(STEP_TITLE)).toHaveLength(1);
    expect(screen.queryAllByText("이메일로 계속하기")).toHaveLength(1);
    expect(screen.queryByText(BANNER)).toBeNull();
    expect(screen.queryByRole("link", { name: /다시 시도/ })).toBeNull();
    expect(sessionRequests).toHaveBeenCalledTimes(1);

    refuse = false;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "이메일로 계속하기" })); });
    await waitFor(() => expect(screen.getByText(`destination ${arrived}`)).toBeInTheDocument());
    await settle(250);
    expect(screen.queryByText(STEP_TITLE)).toBeNull();
    expect(screen.queryByText(BANNER)).toBeNull();
    expect(screen.queryByText("로그인을 마무리하고 있어요.")).toBeNull();
    expect(new URL(router.state.view.url, "http://localhost").pathname).toBe(arrived);
    expect(sessionRequests).toHaveBeenCalledTimes(2);
  });
});
