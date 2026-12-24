import { act, render, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { ByUsAuth } from "./auth-fallback";
import { privySdkWantedByServer } from "./privy-sdk-demand";
// IMPROVE-PERF-PRIVY-DEFER-1224: a visitor with no sign-in trace does not load the Privy SDK island; every trace, page and call that needs it does.
const sdk = vi.hoisted(() => ({ ready: true, authenticated: false, user: null as { id: string; linkedAccounts: never[] } | null, getAccessToken: vi.fn(async () => "privy-token" as string | null), logout: vi.fn(async () => {}), linkEmail: vi.fn() }));
const nav = vi.hoisted(() => ({ path: "/" }));
const island = vi.hoisted(() => ({ mounts: 0, unmounts: 0 }));
const calls = vi.hoisted(() => ({ initOAuth: vi.fn(async () => {}), login: vi.fn(), refreshUser: vi.fn(async () => {}), createWallet: vi.fn(async () => {}) }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
vi.mock("@/components/locale-provider", () => ({ useAppLocale: () => ({ locale: "ko" }) }));
vi.mock("./privy-backend.island", () => ({ AuthBootProvider: ({ children }: { children: ReactNode }) => children, usePrivy: () => sdk, useUser: () => ({ refreshUser: calls.refreshUser }), useCreateWallet: () => ({ createWallet: calls.createWallet }), useLogin: () => ({ login: calls.login }), useLoginWithOAuth: () => ({ initOAuth: calls.initOAuth, loading: false, state: { status: "initial" } }) }));
vi.mock("./privy-sdk-island", async () => {
  const { useEffect: effect } = await import("react");
  const Island = () => { effect(() => { island.mounts += 1; return () => { island.unmounts += 1; }; }, []); return null; };
  return { default: Island, PrivyIsland: Island };
});
vi.mock("./privy-avatar-session-bridge", () => ({ PrivyAvatarSessionBridge: ({ children }: { children: ReactNode }) => children }));
vi.mock("./fan-session-keeper", () => ({ FanSessionKeeper: () => null }));
import Root from "./privy-root.island";
import RootWithSdk from "./privy-root-with-sdk.island";
import { useByUsAuth } from "./cognito-auth";
import { usePrivyBridge } from "./privy-bridge";

const seen: { renders: ByUsAuth[]; bridge: ReturnType<typeof usePrivyBridge> } = { renders: [], bridge: null };
function Consumer() { const current = useByUsAuth(), bridge = usePrivyBridge(); useEffect(() => { seen.bridge = bridge; seen.renders.push(current); }); return null; }
const auth = () => seen.renders.at(-1)!;
const mount = (props: { sdkWanted?: boolean } = { sdkWanted: false }) => render(<Root appId="app" appleLoginEnabled={false} testAccountLoginEnabled={false} {...props}><Consumer /></Root>);
let cookie = "";
beforeEach(() => {
  localStorage.clear(); nav.path = "/"; cookie = ""; island.mounts = 0; island.unmounts = 0; seen.renders = [];
  sdk.ready = true; sdk.authenticated = false; sdk.user = null; sdk.getAccessToken.mockClear(); sdk.logout.mockClear(); calls.initOAuth.mockClear(); calls.login.mockClear(); calls.refreshUser.mockClear(); calls.createWallet.mockClear(); sdk.linkEmail.mockClear();
  window.history.replaceState({}, "", "/");
  vi.spyOn(document, "cookie", "get").mockImplementation(() => cookie);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("gives a guest with no sign-in trace a ready, signed-out page and never mounts the SDK", async () => {
  mount();
  await waitFor(() => expect(auth().ready).toBe(true));
  expect(auth().authenticated).toBe(false);
  expect(island.mounts).toBe(0);
  await expect(auth().getAccessToken()).resolves.toBeNull();
  await expect(auth().getPrivyAccessToken()).resolves.toBeNull();
  expect(sdk.getAccessToken).not.toHaveBeenCalled();
});

it("is not ready on the first render, so a screen that sends guests away cannot act before the traces were looked at", () => {
  mount();
  expect(seen.renders[0]!.ready).toBe(false);
});

it.each([
  ["Privy's own token", () => localStorage.setItem("privy:token", "t")],
  ["kyaa's session hint", () => localStorage.setItem("kyaa:session-hint", "1")],
  ["the fan session hint", () => localStorage.setItem("kyaa:fan-session", JSON.stringify({ pid: "did:privy:fan", exp: Date.now() + 3600_000, at: Date.now() }))],
  ["the presence cookie", () => { cookie = "__Host-kyaa-fan-session-present=1"; }],
  ["an OAuth return in the address", () => window.history.replaceState({}, "", "/?privy_oauth_code=x&privy_oauth_state=y&privy_oauth_provider=google")],
])("mounts the SDK when %s is there, and is not ready until the SDK says so", async (_name, leave) => {
  leave();
  sdk.ready = false;
  mount();
  await waitFor(() => expect(island.mounts).toBe(1));
  expect(auth().ready).toBe(false);
  sdk.ready = true;
  mount();
  await waitFor(() => expect(auth().ready).toBe(true));
});

it.each(["/login", "/login/email", "/admin", "/admin/members"])("mounts the SDK on %s even with no trace", async (path) => {
  nav.path = path;
  mount();
  await waitFor(() => expect(island.mounts).toBe(1));
});

it("keeps the SDK of a page the server asked for, with no trace in the browser", async () => {
  mount({ sdkWanted: true });
  await waitFor(() => expect(island.mounts).toBe(1));
});

it("runs the SDK from the first render for the entry the server picks for a member, with nothing in the browser", () => {
  render(<RootWithSdk appId="app" appleLoginEnabled={false} testAccountLoginEnabled={false}><Consumer /></RootWithSdk>);
  expect(island.mounts).toBe(1);
});

it("keeps a member signed in when the cookie is gone but Privy's own storage still holds the sign-in", async () => {
  localStorage.setItem("privy:token", "t");
  sdk.authenticated = true; sdk.user = { id: "did:privy:fan", linkedAccounts: [] };
  mount();
  await waitFor(() => expect(auth().authenticated).toBe(true));
  expect(auth().ready).toBe(true);
  expect(seen.renders.filter((entry) => entry.ready && !entry.authenticated)).toEqual([]);
});

it("does not show the signed-out screen to a member whose only trace is the cookie", async () => {
  cookie = "__Host-kyaa-fan-session-present=1";
  sdk.ready = false;
  mount();
  await waitFor(() => expect(island.mounts).toBe(1));
  expect(seen.renders.every((entry) => !entry.ready)).toBe(true);
});

it("mounts the SDK when another tab signs in, and then keeps it", async () => {
  mount();
  await waitFor(() => expect(auth().ready).toBe(true));
  expect(island.mounts).toBe(0);
  act(() => { localStorage.setItem("privy:token", "t"); window.dispatchEvent(new Event("storage")); });
  await waitFor(() => expect(island.mounts).toBe(1));
  act(() => { localStorage.removeItem("privy:token"); window.dispatchEvent(new Event("storage")); });
  expect(island.unmounts).toBe(0);
});

it("keeps the SDK after the visitor moves from the login page to another page", async () => {
  nav.path = "/login";
  const view = mount();
  await waitFor(() => expect(island.mounts).toBe(1));
  nav.path = "/";
  view.rerender(<Root appId="app" appleLoginEnabled={false} testAccountLoginEnabled={false} sdkWanted={false}><Consumer /></Root>);
  expect(island.unmounts).toBe(0);
});

it("mounts the SDK for a guest who starts a sign-in, and passes the call on", async () => {
  mount();
  await waitFor(() => expect(auth().ready).toBe(true));
  await act(async () => { await seen.bridge!.startOAuth("google"); });
  expect(calls.initOAuth).toHaveBeenCalledWith({ provider: "google" });
  await waitFor(() => expect(island.mounts).toBe(1));
  act(() => { seen.bridge!.openEmailLogin(); });
  expect(calls.login).toHaveBeenCalledWith({ loginMethods: ["email"] });
});

it.each([
  ["the admin Google sign-in", () => seen.bridge!.openGoogleLogin(), () => expect(calls.login).toHaveBeenCalledWith({ loginMethods: ["google"] })],
  ["linking an email after sign-in", () => seen.bridge!.openEmailLink(), () => expect(sdk.linkEmail).toHaveBeenCalledTimes(1)],
  ["refreshing the user", () => seen.bridge!.refreshUser(), () => expect(calls.refreshUser).toHaveBeenCalledTimes(1)],
  ["creating a wallet", () => seen.bridge!.createWallet(), () => expect(calls.createWallet).toHaveBeenCalledWith({ createAdditional: false })],
  ["signing out", () => auth().logout(), () => expect(sdk.logout).toHaveBeenCalledTimes(1)],
])("mounts the SDK for a guest page that asks for %s, and passes the call on", async (_name, call, passedOn) => {
  mount();
  await waitFor(() => expect(auth().ready).toBe(true));
  expect(island.mounts).toBe(0);
  await act(async () => { await call(); });
  await waitFor(() => expect(island.mounts).toBe(1));
  passedOn();
});

it("decides on the server: the cookie, the login and admin pages, or the switch", () => {
  const ask = (pathname: string, cookiePresent: boolean, env: Record<string, string> = {}) => privySdkWantedByServer({ pathname, cookiePresent, env });
  expect(ask("/", false)).toBe(false);
  expect(ask("/some-fanpage", false)).toBe(false);
  expect(ask("/", true)).toBe(true);
  expect(ask("/login", false)).toBe(true);
  expect(ask("/admin/members", false)).toBe(true);
  expect(ask("/loginx", false)).toBe(false);
  expect(ask("/", false, { KYAA_PRIVY_SDK_ALWAYS: "true" })).toBe(true);
  expect(ask("", false)).toBe(false);
});
