import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ByUsSessionProvider, useByUsSession } from "./byus-session-provider";

import { FanSessionKeeper } from "../features/auth/client/fan-session-keeper";
import { readFanSessionHint } from "../features/auth/client/fan-session";

const mocks = vi.hoisted(() => ({
  auth: { ready: true, authenticated: false, user: null as { id: string } | null, getAccessToken: vi.fn() },
  // The first awaited step of a transition is the access token read; tests hold a transition open through it.
  token: vi.fn(),
  replace: vi.fn(),
  markReady: vi.fn(),
  resetAvatar: vi.fn(),
  result: vi.fn(),
}));
vi.mock("@/features/auth/client/auth-fallback", () => ({
  usePrivy: () => mocks.auth,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock("./avatar-session-bridge", () => ({
  useAvatarSessionReady: () => mocks.markReady,
  useAvatarSessionReset: () => mocks.resetAvatar,
}));
vi.mock("../features/analytics/client/signup-funnel-tracker", () => ({
  signupFunnelTracker: {
    resumeLogin: () => ({ nonce: "safe", provider: "unknown", trigger: "session_restore" }),
    result: (...args: unknown[]) => mocks.result(...args),
    forgetLoginAttempt: vi.fn(),
  },
}));

const wallet = { type: "wallet", chainType: "ethereum", connectorType: "embedded", walletClientType: "privy" };
const context = { returnTo: "/live/kara-nualeaf", locale: "ko" as const, intent: "reserve", entity: null, authIntent: null };

function Monitor() {
  const session = useByUsSession();
  return <output data-testid="session">{JSON.stringify({ ready: session.ready, pending: session.pending, ownerId: session.ownerId, generation: session.generation, destination: session.destination, error: session.error })}</output>;
}

function Starter({ owner = "fan-a", onStart }: { owner?: string; onStart?: () => void }) {
  const session = useByUsSession();
  return <button onClick={() => { void session.beginTransition({ ownerId: owner, ...context }); onStart?.(); }}>start {owner}</button>;
}

function Retry() {
  const session = useByUsSession();
  return <button onClick={() => void session.retryTransition()}>retry</button>;
}

const captureBegin = vi.fn();
function CaptureBegin() {
  const beginTransition = useByUsSession().beginTransition;
  useEffect(() => { captureBegin(beginTransition); }, [beginTransition]);
  return null;
}

function tree(children?: React.ReactNode) {
  return <ByUsSessionProvider><Monitor />{children}</ByUsSessionProvider>;
}

beforeEach(() => {
  window.history.replaceState({}, "", "/login");
  mocks.token.mockReset().mockResolvedValue("token");
  mocks.auth = { ready: true, authenticated: false, user: null, getAccessToken: vi.fn(() => mocks.token()) };
  mocks.replace.mockReset().mockImplementation((path: string) => window.history.replaceState({}, "", path));
  mocks.markReady.mockReset();
  mocks.resetAvatar.mockReset();
  mocks.result.mockReset();
  captureBegin.mockReset();
  vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ profile: { completed: true } }));
  vi.mocked(globalThis.fetch).mockClear();
});

describe("root-owned ByUs session transition", () => {
  it("exchanges the fan session again after recovering a missing draw entrant", async () => {
    const ownerId = "draw-recovery-owner";
    const returnTo = "/draw/test?locale=ko&authIntent=enter#entry";
    window.history.replaceState({}, "", returnTo);
    mocks.auth = { ...mocks.auth, authenticated: true, user: { id: ownerId } };
    const requests: string[] = [];
    vi.mocked(fetch).mockImplementation(async (url) => {
      requests.push(String(url));
      if (url === "/api/auth/session") return Response.json({ profile: { completed: true } });
      return Response.json(requests.length === 1
        ? { session: false, reason: "account_missing" }
        : { session: true, exp: Date.now() + 60000, authenticatedAt: Date.now() });
    });
    render(tree(<><CaptureBegin /><FanSessionKeeper ownerId={ownerId} getPrivyAccessToken={mocks.token} /></>));
    await waitFor(() => expect(window.location.pathname).toBe("/login"));
    const destination = new URLSearchParams(window.location.search).get("returnTo");
    expect(destination).toBe(returnTo);
    await act(async () => {
      captureBegin.mock.lastCall![0]({ ...context, ownerId, returnTo: destination });
    });
    await waitFor(() => expect(readFanSessionHint()?.pid).toBe(ownerId));
    expect(requests).toEqual(["/api/auth/fan-session", "/api/auth/session", "/api/auth/fan-session"]);
    expect(mocks.replace.mock.calls.filter(([url]) => url.startsWith("/login"))).toHaveLength(1);
    expect(JSON.parse(screen.getByTestId("session").textContent!).destination).toBe(returnTo);
  });

  it("returns a missing member to login once with their full destination", () => {
    const id = "missing-owner";
    mocks.auth.authenticated = true;
    mocks.auth.user = { id };
    const destination = "/my?locale=en&tab=about#profile";
    window.history.replaceState({}, "", destination);
    render(tree());
    const notify = (owner: string) => window.dispatchEvent(new CustomEvent("kyaa:fan-account-missing", { detail: owner }));
    notify("previous-owner");
    expect(mocks.replace).not.toHaveBeenCalled();
    notify(id);
    expect(window.location.pathname).toBe("/login");
    expect(new URLSearchParams(window.location.search).get("returnTo")).toBe(destination);
    window.history.replaceState({}, "", destination);
    notify(id);
    expect(mocks.replace).toHaveBeenCalledTimes(1);
  });

  it("preserves the UI locale in navigation while sending the existing content locale", async () => {
    function FrenchStarter() {
      const session = useByUsSession();
      return <button onClick={() => void session.beginTransition({ ownerId: "fan-a", ...context, locale: "fr" })}>start French</button>;
    }
    render(tree(<FrenchStarter />));
    fireEvent.click(screen.getByRole("button", { name: "start French" }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    const request = vi.mocked(fetch).mock.calls[0][1];
    expect(JSON.parse(String(request?.body))).toEqual({ locale: "en" });
    expect(screen.getByTestId("session")).toHaveTextContent("locale=fr");
  });

  it.each(["refresh", "request"])("supersedes changed same-owner context during %s and ignores the old result", async (stage) => {
    mocks.auth = { ...mocks.auth, authenticated: true, user: { id: "fan-a" } };
    let finishOld!: () => void;
    if (stage === "refresh") mocks.token.mockImplementationOnce(() => new Promise(resolve => {
      finishOld = () => resolve({ id: "fan-a", linkedAccounts: [wallet] });
    }));
    else vi.mocked(fetch).mockImplementationOnce(() => new Promise(resolve => {
      finishOld = () => resolve(Response.json({ profile: { completed: true } }));
    }));
    render(tree(<CaptureBegin />));
    const begin = captureBegin.mock.calls.at(-1)![0] as ReturnType<typeof useByUsSession>["beginTransition"];
    await act(async () => { begin({ ownerId: "fan-a", ...context }); });
    await waitFor(() => expect(stage === "refresh" ? mocks.token : fetch).toHaveBeenCalledTimes(1));
    const firstGeneration = JSON.parse(screen.getByTestId("session").textContent!).generation;
    await act(async () => { begin({ ownerId: "fan-a", ...context }); });
    expect(mocks.token).toHaveBeenCalledTimes(1);
    expect(JSON.parse(screen.getByTestId("session").textContent!).generation).toBe(firstGeneration);
    await act(async () => { begin({ ownerId: "fan-a", ...context, returnTo: "/connect/runmusic" }); });
    await waitFor(() => expect(mocks.markReady).toHaveBeenCalledTimes(1));
    expect(JSON.parse(screen.getByTestId("session").textContent!)).toMatchObject({
      ready: true, ownerId: "fan-a", generation: firstGeneration + 1, destination: "/connect/runmusic?locale=ko",
    });
    if (stage === "request") expect(vi.mocked(fetch).mock.calls[0][1]?.signal?.aborted).toBe(true);
    await act(async () => { finishOld(); });
    expect(mocks.markReady).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("session")).toHaveTextContent('"destination":"/connect/runmusic?locale=ko"');
    expect(fetch).toHaveBeenCalledTimes(stage === "refresh" ? 1 : 2);
  });

  it("continues after the source login component unmounts", async () => {
    let finishRefresh!: (value: { id: string; linkedAccounts: typeof wallet[] }) => void;
    mocks.token.mockImplementation(() => new Promise((resolve) => { finishRefresh = resolve; }));
    function Harness() {
      const [showSource, setShowSource] = useState(true);
      return tree(showSource ? <Starter onStart={() => setShowSource(false)} /> : <div>destination</div>);
    }
    const view = render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "start fan-a" }));
    expect(screen.getByText("destination")).toBeInTheDocument();
    expect(screen.getByTestId("session")).toHaveTextContent('"pending":true');
    mocks.auth = { ...mocks.auth, authenticated: true, user: { id: "fan-a" } };
    view.rerender(<Harness />);
    await act(async () => finishRefresh({ id: "fan-a", linkedAccounts: [wallet] }));
    await waitFor(() => expect(mocks.markReady).toHaveBeenCalledWith("fan-a"));
    expect(screen.getByTestId("session")).toHaveTextContent('"ready":true');
  });

  it("cancels ownership when the root provider itself unmounts", async () => {
    let finishRefresh!: (value: { id: string; linkedAccounts: typeof wallet[] }) => void;
    mocks.token.mockImplementation(() => new Promise((resolve) => { finishRefresh = resolve; }));
    const view = render(tree(<Starter />));
    fireEvent.click(screen.getByRole("button", { name: "start fan-a" }));
    view.unmount();
    await act(async () => finishRefresh({ id: "fan-a", linkedAccounts: [wallet] }));
    expect(fetch).not.toHaveBeenCalled();
    expect(mocks.markReady).not.toHaveBeenCalled();
    expect(mocks.replace).not.toHaveBeenCalled();
  });

  it("rejects a stale callback owner already contradicted by the SDK", async () => {
    mocks.auth = { ...mocks.auth, authenticated: true, user: { id: "fan-b" } };
    render(tree(<Starter owner="fan-a" />));
    fireEvent.click(screen.getByRole("button", { name: "start fan-a" }));
    expect(mocks.token).not.toHaveBeenCalled();
    expect(screen.getByTestId("session")).toHaveTextContent('"ownerId":null');
  });

  it("rejects an old callback closure after the SDK has switched owners", async () => {
    const view = render(tree(<CaptureBegin />));
    const oldBegin = captureBegin.mock.calls.at(-1)![0] as ReturnType<typeof useByUsSession>["beginTransition"];
    mocks.auth = { ...mocks.auth, authenticated: true, user: { id: "fan-b" } };
    view.rerender(tree(<CaptureBegin />));
    await act(async () => {});
    await act(async () => { await oldBegin({ ownerId: "fan-a", ...context }); });
    expect(mocks.token).not.toHaveBeenCalled();
    expect(screen.getByTestId("session")).toHaveTextContent('"ownerId":null');
  });

  it("does not let an old A callback cancel B's active transition", async () => {
    let finishB!: (value: { id: string; linkedAccounts: typeof wallet[] }) => void;
    mocks.token.mockImplementation(() => new Promise((resolve) => { finishB = resolve; }));
    const view = render(tree(<><CaptureBegin /><Starter owner="fan-b" /></>));
    const oldBegin = captureBegin.mock.calls.at(-1)![0] as ReturnType<typeof useByUsSession>["beginTransition"];
    mocks.auth = { ...mocks.auth, authenticated: true, user: { id: "fan-b" } };
    view.rerender(tree(<><CaptureBegin /><Starter owner="fan-b" /></>));
    await act(async () => {});
    fireEvent.click(screen.getByRole("button", { name: "start fan-b" }));
    await oldBegin({ ownerId: "fan-a", ...context });
    expect(screen.getByTestId("session")).toHaveTextContent('"ownerId":"fan-b"');
    expect(screen.getByTestId("session")).toHaveTextContent('"pending":true');
    await act(async () => finishB({ id: "fan-b", linkedAccounts: [wallet] }));
    await waitFor(() => expect(mocks.markReady).toHaveBeenCalledWith("fan-b"));
  });

  it("invalidates A immediately on an SDK switch and ignores A's late result while B can start", async () => {
    let finishA!: (value: { id: string; linkedAccounts: typeof wallet[] }) => void;
    mocks.token.mockImplementationOnce(() => new Promise((resolve) => { finishA = resolve; }))
      .mockResolvedValueOnce({ id: "fan-b", linkedAccounts: [wallet] });
    const view = render(tree(<><Starter owner="fan-a" /><Starter owner="fan-b" /></>));
    fireEvent.click(screen.getByRole("button", { name: "start fan-a" }));
    mocks.auth = { ...mocks.auth, authenticated: true, user: { id: "fan-b" } };
    view.rerender(tree(<><Starter owner="fan-a" /><Starter owner="fan-b" /></>));
    await waitFor(() => expect(screen.getByTestId("session")).toHaveTextContent('"ownerId":null'));
    fireEvent.click(screen.getByRole("button", { name: "start fan-b" }));
    await waitFor(() => expect(mocks.markReady).toHaveBeenCalledWith("fan-b"));
    await act(async () => finishA({ id: "fan-a", linkedAccounts: [wallet] }));
    expect(mocks.markReady).not.toHaveBeenCalledWith("fan-a");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("invalidates a pending owner on logout and ignores late SDK work", async () => {
    mocks.auth = { ...mocks.auth, authenticated: true, user: { id: "fan-a" } };
    let finish!: (value: { id: string; linkedAccounts: typeof wallet[] }) => void;
    mocks.token.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    const view = render(tree(<Starter />));
    fireEvent.click(screen.getByRole("button", { name: "start fan-a" }));
    mocks.auth = { ...mocks.auth, authenticated: false, user: null };
    view.rerender(tree(<Starter />));
    await waitFor(() => expect(screen.getByTestId("session")).toHaveTextContent('"ownerId":null'));
    await act(async () => finish({ id: "fan-a", linkedAccounts: [wallet] }));
    expect(fetch).not.toHaveBeenCalled();
    expect(mocks.markReady).not.toHaveBeenCalled();
  });

  // A move to /login from /login itself would be taken by @modal/(.)login and draw a second login over the first.
  it.each([
    ["at the destination, returns to login", "/live/kara-nualeaf?locale=ko", 1],
    ["still on /login, stays there", null, 0],
  ] as const)("keeps errors unready (%s) and retries with the current owner", async (_case, leftFor, moves) => {
    vi.mocked(fetch).mockRejectedValueOnce(new Error("private upstream detail"))
      .mockResolvedValueOnce(Response.json({ profile: { completed: true } }));
    render(tree(<><Starter onStart={() => { if (leftFor) window.history.replaceState({}, "", leftFor); }} /><Retry /></>));
    fireEvent.click(screen.getByRole("button", { name: "start fan-a" }));
    await waitFor(() => expect(screen.getByTestId("session")).toHaveTextContent('"error":"SESSION_SYNCHRONIZATION_FAILED"'));
    expect(screen.getByTestId("session")).toHaveTextContent('"ready":false');
    expect(mocks.replace.mock.calls).toEqual(Array.from({ length: moves }, () => [expect.stringMatching(/^\/login\?/)]));
    fireEvent.click(screen.getByRole("button", { name: "retry" }));
    await waitFor(() => expect(mocks.markReady).toHaveBeenCalledWith("fan-a"));
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("routes incomplete verification onboarding only while still at the provisional destination", async () => {
    let finish!: (value: { id: string; linkedAccounts: typeof wallet[] }) => void;
    mocks.token.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    vi.mocked(fetch).mockResolvedValue(Response.json({ profile: { completed: false } }));
    const verification = { ...context, returnTo: "/c/kara/verify?locale=ko", intent: "passport", entity: "kara" };
    function VerificationStarter() {
      const session = useByUsSession();
      return <button onClick={() => { void session.beginTransition({ ownerId: "fan-a", ...verification }); mocks.replace(verification.returnTo); }}>verify</button>;
    }
    render(tree(<VerificationStarter />));
    fireEvent.click(screen.getByRole("button", { name: "verify" }));
    await act(async () => finish({ id: "fan-a", linkedAccounts: [wallet] }));
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith(expect.stringMatching(/^\/onboarding\/profile\?/)));
  });

  it("does not send a user back after they leave during a delayed successful transition", async () => {
    let finish!: (value: { id: string; linkedAccounts: typeof wallet[] }) => void;
    mocks.token.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    vi.mocked(fetch).mockResolvedValue(Response.json({ profile: { completed: false } }));
    const verification = { ...context, returnTo: "/c/kara/verify?locale=ko", intent: "passport", entity: "kara" };
    function VerificationStarter() {
      const session = useByUsSession();
      return <button onClick={() => { void session.beginTransition({ ownerId: "fan-a", ...verification }); mocks.replace(verification.returnTo); }}>verify</button>;
    }
    render(tree(<VerificationStarter />));
    fireEvent.click(screen.getByRole("button", { name: "verify" }));
    window.history.replaceState({}, "", "/guide?locale=ko");
    mocks.replace.mockClear();
    await act(async () => finish({ id: "fan-a", linkedAccounts: [wallet] }));
    await waitFor(() => expect(mocks.markReady).toHaveBeenCalledWith("fan-a"));
    expect(mocks.replace).not.toHaveBeenCalled();
  });
});

describe("a slow login SDK (prod 2026-11-12 13:11: the Privy token came after the deadline)", () => {
  const advance = async (ms: number) => { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); };
  const sessionState = () => JSON.parse(screen.getByTestId("session").textContent!);

  it("keeps waiting while the token is late and finishes by itself, without ever showing the failure", async () => {
    vi.useFakeTimers();
    try {
      mocks.auth = { ...mocks.auth, authenticated: true, user: { id: "fan-a" } };
      let deliver!: (token: string) => void;
      const late = new Promise<string>((resolve) => { deliver = resolve; });
      mocks.auth.getAccessToken = vi.fn(() => late);
      render(tree(<Starter />));
      fireEvent.click(screen.getByRole("button", { name: "start fan-a" }));
      const errors: unknown[] = [];
      for (let waited = 0; waited < 45_000; waited += 5_000) { await advance(5_000); errors.push(sessionState().error); }
      expect(errors.every((value) => value === null)).toBe(true);
      expect(sessionState()).toMatchObject({ ready: false, pending: true });
      expect(fetch).not.toHaveBeenCalled();
      await act(async () => { deliver("token"); });
      await advance(0);
      expect(sessionState()).toMatchObject({ ready: true, pending: false, error: null });
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(mocks.markReady).toHaveBeenCalledWith("fan-a");
    } finally { vi.useRealTimers(); }
  });

  it("after the waits run out, resumes the exchange by itself when the SDK finishes", async () => {
    vi.useFakeTimers();
    try {
      mocks.auth = { ...mocks.auth, authenticated: true, user: { id: "fan-a" } };
      mocks.auth.getAccessToken = vi.fn(() => new Promise<string>(() => {}));
      const view = render(tree(<Starter />));
      fireEvent.click(screen.getByRole("button", { name: "start fan-a" }));
      await advance(4 * 30_000 + 1_000);
      expect(sessionState()).toMatchObject({ ready: false, error: "SESSION_SYNCHRONIZATION_TIMEOUT" });
      expect(fetch).not.toHaveBeenCalled();
      mocks.auth = { ...mocks.auth, user: { id: "fan-a" }, getAccessToken: vi.fn(async () => "token") };
      view.rerender(tree(<Starter />));
      await advance(0);
      expect(sessionState()).toMatchObject({ ready: true, pending: false, error: null });
      expect(fetch).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it("shows the failure at once when our own session exchange fails", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(Response.json({ error: { code: "X" } }, { status: 500 }));
    render(tree(<Starter />));
    fireEvent.click(screen.getByRole("button", { name: "start fan-a" }));
    await waitFor(() => expect(screen.getByTestId("session")).toHaveTextContent('"error":"SESSION_SYNCHRONIZATION_FAILED"'));
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe("a session exchange the server answers with 401 (prod 2026-12-24: one browser repeated it every 4 seconds)", () => {
  const unauthorized = () => Response.json({ error: { code: "AUTHENTICATION_REQUIRED" } }, { status: 401 });
  const sentTokens = () => vi.mocked(fetch).mock.calls.map(([, init]) => (init?.headers as Record<string, string>).authorization);

  it("asks for a fresh token once, sends it, and signs in", async () => {
    mocks.token.mockResolvedValueOnce("stale").mockResolvedValueOnce("fresh");
    vi.mocked(fetch).mockResolvedValueOnce(unauthorized()).mockResolvedValueOnce(Response.json({ profile: { completed: true } }));
    render(tree(<Starter />));
    fireEvent.click(screen.getByRole("button", { name: "start fan-a" }));
    await waitFor(() => expect(mocks.markReady).toHaveBeenCalledWith("fan-a"));
    expect(sentTokens()).toEqual(["Bearer stale", "Bearer fresh"]);
    expect(screen.getByTestId("session")).toHaveTextContent('"error":null');
  });

  it("stops after a second 401: two requests at most, then the sign-in failure screen, and no repeat by itself", async () => {
    mocks.token.mockResolvedValueOnce("stale").mockResolvedValueOnce("still-bad");
    vi.mocked(fetch).mockImplementation(async () => unauthorized());
    render(tree(<Starter />));
    fireEvent.click(screen.getByRole("button", { name: "start fan-a" }));
    await waitFor(() => expect(screen.getByTestId("session")).toHaveTextContent('"error":"SESSION_SYNCHRONIZATION_FAILED"'));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 200)); });
    expect(sentTokens()).toEqual(["Bearer stale", "Bearer still-bad"]);
    expect(mocks.token).toHaveBeenCalledTimes(2);
    expect(mocks.markReady).not.toHaveBeenCalled();
  });

  it("sends nothing more when no fresh token comes", async () => {
    mocks.token.mockResolvedValueOnce("stale").mockResolvedValueOnce(null);
    vi.mocked(fetch).mockImplementation(async () => unauthorized());
    render(tree(<Starter />));
    fireEvent.click(screen.getByRole("button", { name: "start fan-a" }));
    await waitFor(() => expect(screen.getByTestId("session")).toHaveTextContent('"error":"SESSION_SYNCHRONIZATION_FAILED"'));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("does not ask again for a failure that is not a 401", async () => {
    vi.mocked(fetch).mockImplementation(async () => Response.json({ error: { code: "SESSION_SYNC_FAILED" } }, { status: 503 }));
    render(tree(<Starter />));
    fireEvent.click(screen.getByRole("button", { name: "start fan-a" }));
    await waitFor(() => expect(screen.getByTestId("session")).toHaveTextContent('"error":"SESSION_SYNCHRONIZATION_FAILED"'));
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(mocks.token).toHaveBeenCalledTimes(1);
  });
});

