import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  auth: { ready: true, authenticated: true, user: { id: "did:privy:new" } } as { ready: boolean; authenticated: boolean; user: { id: string } | null },
  session: { ready: true, pending: false, error: null, ownerId: null } as { ready: boolean; pending: boolean; error: string | null; ownerId: string | null },
  privy: null as object | null,
  hint: null as { pid: string } | null,
}));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => state.auth }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => state.session }));
vi.mock("@/features/auth/client/privy-bridge", () => ({ usePrivyBridge: () => state.privy }));
vi.mock("@/features/auth/client/fan-session", async (importOriginal) => ({ ...(await importOriginal<object>()), readFanSessionHint: () => state.hint }));

import { ACCOUNT_CONFIRMATION_WAIT_MS, useAccountSettledAuth } from "./account-settled-auth";

const newMember = { ready: true, authenticated: true, user: { id: "did:privy:new" } };
const settled = { ready: true, pending: false, error: null, ownerId: "did:privy:new" };

// 2026-12-24 popup check-in: a valid token sent while the account row was still being made got 403 (user_missing).
describe("useAccountSettledAuth", () => {
  beforeEach(() => {
    state.auth = { ...newMember };
    state.session = { ready: true, pending: false, error: null, ownerId: null };
    state.privy = null;
    state.hint = null;
  });
  afterEach(() => { vi.useRealTimers(); });

  it("reads as not ready while the sign-in synchronization of a signed-in member is running", () => {
    state.session = { ...state.session, ready: false, pending: true, ownerId: "did:privy:new" };
    const { result } = renderHook(() => useAccountSettledAuth());
    expect(result.current.ready).toBe(false);
    expect(result.current.authenticated).toBe(true);
  });

  it("passes the auth through once the synchronization ended", () => {
    state.session = settled;
    const { result } = renderHook(() => useAccountSettledAuth());
    expect(result.current).toBe(state.auth);
  });

  it("never holds a guest back", () => {
    state.auth = { ready: true, authenticated: false, user: null };
    state.session = { ...state.session, ready: false };
    const { result } = renderHook(() => useAccountSettledAuth());
    expect(result.current.ready).toBe(true);
  });

  describe("Privy sign-in that came back to this page (first render, nothing has started the synchronization here)", () => {
    beforeEach(() => { state.privy = {}; });

    it("is not ready before the server has confirmed the account, although the session provider still shows its idle ready:true", () => {
      const { result } = renderHook(() => useAccountSettledAuth());
      expect(result.current.ready).toBe(false);
    });

    it("is ready at once when the server's own confirmation of this account is on record", () => {
      state.hint = { pid: "did:privy:new" };
      const { result } = renderHook(() => useAccountSettledAuth());
      expect(result.current).toBe(state.auth);
    });

    it("ignores a confirmation that belongs to another account", () => {
      state.hint = { pid: "did:privy:someone-else" };
      const { result } = renderHook(() => useAccountSettledAuth());
      expect(result.current.ready).toBe(false);
    });

    it("is ready the moment the synchronization of this very account has ended", () => {
      const { result, rerender } = renderHook(() => useAccountSettledAuth());
      expect(result.current.ready).toBe(false);
      state.session = settled;
      rerender();
      expect(result.current.ready).toBe(true);
    });

    it("is ready when the server confirms the account while the page waits (fan-session-changed)", () => {
      const { result } = renderHook(() => useAccountSettledAuth());
      expect(result.current.ready).toBe(false);
      state.hint = { pid: "did:privy:new" };
      act(() => { window.dispatchEvent(new Event("kyaa:fan-session-changed")); });
      expect(result.current.ready).toBe(true);
    });

    it("stops waiting for the confirmation after a bounded time, so a failed confirmation never leaves a screen loading forever", () => {
      vi.useFakeTimers();
      const { result } = renderHook(() => useAccountSettledAuth());
      expect(result.current.ready).toBe(false);
      act(() => { vi.advanceTimersByTime(ACCOUNT_CONFIRMATION_WAIT_MS - 1); });
      expect(result.current.ready).toBe(false);
      act(() => { vi.advanceTimersByTime(1); });
      expect(result.current.ready).toBe(true);
    });

    it("keeps waiting through a running synchronization even after that time", () => {
      vi.useFakeTimers();
      state.session = { ...state.session, ready: false, pending: true, ownerId: "did:privy:new" };
      const { result } = renderHook(() => useAccountSettledAuth());
      act(() => { vi.advanceTimersByTime(ACCOUNT_CONFIRMATION_WAIT_MS * 3); });
      expect(result.current.ready).toBe(false);
    });
  });
});
