import { act, render, waitFor } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { ByUsAuth } from "./auth-fallback";
// Privy's own sign-in is gone (refresh token ran out, or Safari cleared its storage after 7 days) while the server's session cookie lives.
const sdk = vi.hoisted(() => ({ ready: true, authenticated: false, user: null as { id: string; linkedAccounts: never[] } | null, getAccessToken: vi.fn(async () => null as string | null), logout: vi.fn(async () => {}) }));
const nav = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
vi.mock("@/components/locale-provider", () => ({ useAppLocale: () => ({ locale: "ko" }) }));
vi.mock("./privy-backend.island", () => ({ AuthBootProvider: ({ children }: { children: ReactNode }) => children, usePrivy: () => sdk, useUser: () => ({ refreshUser: vi.fn() }), useCreateWallet: () => ({ createWallet: vi.fn() }), useLogin: () => ({ login: vi.fn() }), useLoginWithOAuth: () => ({ initOAuth: vi.fn(), loading: false, state: { status: "initial" } }) }));
vi.mock("@/features/auth/client/privy-provider-boundary", () => ({ IslandPrivyProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock("./privy-mirrors", () => ({ PrivyMirrors: () => null }));
vi.mock("./privy-avatar-session-bridge", () => ({ PrivyAvatarSessionBridge: ({ children }: { children: ReactNode }) => children }));
vi.mock("./fan-session-keeper", () => ({ FanSessionKeeper: () => null }));
import Root from "./privy-root.island";
import { useByUsAuth } from "./cognito-auth";
import { clearFanSession, readFanSessionHint } from "./fan-session";
const seen: { auth: ByUsAuth | null } = { auth: null };
function Consumer() { const current = useByUsAuth(); useEffect(() => { seen.auth = current; }); return null; }
const auth = () => seen.auth!;
const mount = () => render(<Root appId="app" appleLoginEnabled={false} testAccountLoginEnabled={false}><Consumer /></Root>);
const PID = "did:privy:fan";
const answer = () => Response.json({ session: true, exp: Date.now() + 30 * 86400_000, authenticatedAt: Date.now() - 20 * 86400_000, pid: PID });
const fetcher = vi.fn();
let marker = true;
beforeEach(async () => {
  localStorage.clear(); nav.path = "/"; marker = true;
  vi.stubGlobal("fetch", fetcher); fetcher.mockReset(); fetcher.mockImplementation(async () => new Response(null, { status: 204 }));
  vi.spyOn(document, "cookie", "get").mockImplementation(() => marker ? "__Host-kyaa-fan-session-present=1" : "");
  await clearFanSession(); // forgets the one restoration a page load makes
  fetcher.mockReset();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it("keeps a visitor signed in from the server cookie, and is not ready until the server has answered", async () => {
  fetcher.mockImplementation(async () => answer());
  mount();
  expect(auth().ready).toBe(false);
  await waitFor(() => expect(auth().ready).toBe(true));
  expect(auth()).toMatchObject({ authenticated: true, user: { id: PID, linkedAccounts: [] } });
  expect(fetcher.mock.calls[0][1].headers.authorization).toBe("Bearer kyaa-session");
  expect(readFanSessionHint()).toMatchObject({ pid: PID });
  await expect(auth().getAccessToken()).resolves.toBe("kyaa-session");
  // No Privy token to give: account deletion and the sign-in synchronization ask for a fresh sign-in instead.
  await expect(auth().getPrivyAccessToken()).resolves.toBeNull();
});

it("shows a visitor with no cookie as signed out at once and never calls the server", () => {
  marker = false;
  mount();
  expect(auth()).toMatchObject({ ready: true, authenticated: false, user: null });
  expect(fetcher).not.toHaveBeenCalled();
});

it("stays signed out when the server refuses the cookie", async () => {
  fetcher.mockImplementation(async () => new Response(null, { status: 401 }));
  mount();
  await waitFor(() => expect(auth().ready).toBe(true));
  expect(auth()).toMatchObject({ authenticated: false, user: null });
  expect(readFanSessionHint()).toBeNull();
});

it("does not restore on the login page, where a sign-in in progress needs Privy's token", () => {
  nav.path = "/login";
  mount();
  expect(auth()).toMatchObject({ ready: true, authenticated: false });
  expect(fetcher).not.toHaveBeenCalled();
});

it("leaves a live Privy sign-in alone", () => {
  sdk.authenticated = true; sdk.user = { id: "did:privy:other", linkedAccounts: [] };
  try { mount(); expect(auth()).toMatchObject({ ready: true, authenticated: true, user: { id: "did:privy:other" } }); expect(fetcher).not.toHaveBeenCalled(); }
  finally { sdk.authenticated = false; sdk.user = null; }
});

it("signs out of a restored session: the cookie is revoked and the person is a guest again", async () => {
  fetcher.mockImplementation(async (_url: string, init: RequestInit) => init.method === "DELETE" ? new Response(null, { status: 204 }) : answer());
  mount();
  await waitFor(() => expect(auth().authenticated).toBe(true));
  marker = false; // the server's DELETE removes the marker cookie
  await act(async () => { await auth().logout(); });
  expect(fetcher.mock.calls.map((call) => call[1].method)).toEqual(["POST", "DELETE"]);
  expect(readFanSessionHint()).toBeNull();
  await waitFor(() => expect(auth().authenticated).toBe(false));
  expect(sdk.logout).toHaveBeenCalled();
});
