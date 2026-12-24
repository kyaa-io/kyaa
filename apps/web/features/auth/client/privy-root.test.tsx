import { act, render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { ByUsAuth } from "./auth-fallback";
const sdk = vi.hoisted(() => ({ ready: true, authenticated: true, user: { id: "did:privy:fan", linkedAccounts: [] }, getAccessToken: vi.fn(async () => "privy"), logout: vi.fn(async () => {}) }));
vi.mock("@/components/locale-provider", () => ({ useAppLocale: () => ({ locale: "ko" }) }));
const oauth = vi.hoisted(() => ({ callbacks: undefined as { onError(code: string): void } | undefined, state: { status: "initial" } as { status: string; error?: unknown } }));
vi.mock("./privy-backend.island", () => ({ AuthBootProvider: ({ children }: { children: ReactNode }) => children, usePrivy: () => sdk, useUser: () => ({ refreshUser: vi.fn() }), useCreateWallet: () => ({ createWallet: vi.fn() }), useLogin: () => ({ login: vi.fn() }), useLoginWithOAuth: (callbacks: typeof oauth.callbacks) => { oauth.callbacks = callbacks; return { initOAuth: vi.fn(), loading: false, state: oauth.state }; } }));
vi.mock("@/features/auth/client/privy-provider-boundary", () => ({ IslandPrivyProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock("./privy-mirrors", () => ({ PrivyMirrors: () => null }));
vi.mock("./privy-avatar-session-bridge", () => ({ PrivyAvatarSessionBridge: ({ children }: { children: ReactNode }) => children }));
vi.mock("./fan-session-keeper", () => ({ FanSessionKeeper: () => null }));
import Root from "./privy-root.island";
import { useByUsAuth } from "./cognito-auth";
import { usePrivyBridge } from "./privy-bridge";
import { renewFanSession, resetFanAccountWaitForTest } from "./fan-session";
let bridge: ReturnType<typeof usePrivyBridge>;
let auth: ByUsAuth;
function Consumer() { auth = useByUsAuth(); bridge = usePrivyBridge(); return null; }
const mount = () => render(<Root appId="app" appleLoginEnabled={false} testAccountLoginEnabled={false}><Consumer /></Root>);
const hint = (pid = sdk.user.id) => localStorage.setItem("kyaa:fan-session", JSON.stringify({ pid, exp: Date.now() + 3600_000, at: Date.now() }));
// What the keeper (mocked here) would have learned from its first exchange: the server's answer about this Privy user's account.
async function serverAnswers(body: unknown) {
  resetFanAccountWaitForTest();
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(body)));
  try { await renewFanSession(async () => "privy", sdk.user.id); } finally { vi.unstubAllGlobals(); }
  sdk.getAccessToken.mockClear();
}
beforeEach(async () => { localStorage.clear(); sdk.getAccessToken.mockClear(); oauth.state = { status: "initial" }; await serverAnswers({ session: false }); });
it("asks Privy for the token when there is no session hint, and keeps the sign-in getter as it was", async () => { mount(); await expect(auth.getAccessToken()).resolves.toBe("privy"); expect(sdk.getAccessToken).toHaveBeenCalledOnce(); expect(auth.getPrivyAccessToken).toBe(sdk.getAccessToken); });
it("ends a Privy token request that never answers instead of waiting for ever", async () => {
  vi.useFakeTimers();
  try {
    sdk.getAccessToken.mockImplementationOnce(() => new Promise(() => {}));
    mount();
    const pending = expect(auth.getAccessToken()).rejects.toMatchObject({ name: "RequestTimeoutError" });
    await vi.advanceTimersByTimeAsync(8_001);
    await pending;
  } finally { vi.useRealTimers(); }
});
it("returns the cookie marker immediately without asking Privy", async () => { hint(); mount(); await expect(auth.getAccessToken()).resolves.toBe("kyaa-session"); expect(sdk.getAccessToken).not.toHaveBeenCalled(); await expect(auth.getPrivyAccessToken()).resolves.toBe("privy"); });
it("ignores another account's hint", async () => { hint("did:privy:someone-else"); mount(); await expect(auth.getAccessToken()).resolves.toBe("privy"); expect(sdk.getAccessToken).toHaveBeenCalledOnce(); });
it("updates the getter after the keeper issues a hint", async () => { mount(); act(() => { hint(); window.dispatchEvent(new Event("kyaa:fan-session-changed")); }); await expect(auth.getAccessToken()).resolves.toBe("kyaa-session"); expect(sdk.getAccessToken).not.toHaveBeenCalled(); });

it("distinguishes explicit login cancellation from provider failures", () => {
  mount();
  const onError = vi.fn();
  const unsubscribe = bridge!.subscribeOAuth({ onComplete: vi.fn(), onError });
  oauth.callbacks!.onError("exited_auth_flow");
  oauth.callbacks!.onError("oauth_user_denied");
  oauth.callbacks!.onError("oauth_unexpected");
  expect(onError.mock.calls).toEqual([["cancelled"], ["cancelled"], ["provider_error"]]);
  // A wrong email code is retried inside Privy's own window: no failure and no page error.
  oauth.callbacks!.onError("invalid_credentials");
  expect(onError).toHaveBeenCalledTimes(3);
  unsubscribe();
});

it("reports a failed provider return that only shows in the OAuth state, once, even before anyone listens", () => {
  oauth.state = { status: "error", error: { privyErrorCode: "oauth_unexpected_state" } };
  const view = mount();
  const first = vi.fn(), second = vi.fn();
  bridge!.subscribeOAuth({ onComplete: vi.fn(), onError: first });
  view.rerender(<Root appId="app" appleLoginEnabled={false} testAccountLoginEnabled={false}><Consumer /></Root>);
  bridge!.subscribeOAuth({ onComplete: vi.fn(), onError: second });
  expect(first.mock.calls).toEqual([["provider_error"]]);
  expect(second).not.toHaveBeenCalled();
});

it("reports email and X login only when the Privy app has them switched on, and treats a failed lookup as off", async () => {
  const answers: Record<string, Response | Error> = { "on-app": Response.json({ email_auth: true, twitter_oauth: true }), "off-app": Response.json({ email_auth: false, twitter_oauth: false }), "email-app": Response.json({ email_auth: true }), "down-app": new Error("offline"), "denied-app": new Response(null, { status: 403 }) };
  const fetchMock = vi.fn(async (url: string) => { const answer = answers[new URL(url).pathname.split("/").at(-1)!]!; if (answer instanceof Error) throw answer; return answer; });
  vi.stubGlobal("fetch", fetchMock);
  try {
    const results: Record<string, unknown> = {};
    for (const appId of Object.keys(answers)) {
      render(<Root appId={appId} appleLoginEnabled={false} testAccountLoginEnabled={false}><Consumer /></Root>);
      results[appId] = await bridge!.loginMethodsAvailable();
      await bridge!.loginMethodsAvailable();
    }
    const off = { email: false, twitter: false };
    expect(results).toEqual({ "on-app": { email: true, twitter: true }, "off-app": off, "email-app": { email: true, twitter: false }, "down-app": off, "denied-app": off });
    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(fetchMock).toHaveBeenCalledWith("https://auth.privy.io/api/v1/apps/on-app", { headers: { "privy-app-id": "on-app" } });
  } finally { vi.unstubAllGlobals(); }
});

it("holds a new member's protected calls while the server has no account row for the Privy token, then sends the cookie marker once the session exists (2026-12-24 user_missing burst)", async () => {
  await serverAnswers({ session: false, reason: "account_missing" });
  mount();
  const calls = Array.from({ length: 19 }, () => auth.getAccessToken());
  let settled = 0; calls.forEach((call) => void call.then(() => { settled += 1; }));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
  expect(settled).toBe(0);
  expect(sdk.getAccessToken).not.toHaveBeenCalled();
  act(() => { hint(); window.dispatchEvent(new Event("kyaa:fan-session-changed")); });
  await expect(Promise.all(calls)).resolves.toEqual(Array(19).fill("kyaa-session"));
  expect(sdk.getAccessToken).not.toHaveBeenCalled();
});
it("goes on with the Privy token after the wait limit when the account never appears", async () => {
  await serverAnswers({ session: false, reason: "account_missing" });
  vi.useFakeTimers();
  try {
    mount();
    const call = auth.getAccessToken();
    await vi.advanceTimersByTimeAsync(4_501);
    await expect(call).resolves.toBe("privy");
  } finally { vi.useRealTimers(); }
});
