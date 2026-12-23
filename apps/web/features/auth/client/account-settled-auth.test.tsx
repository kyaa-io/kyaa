import { renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ auth: { ready: true, authenticated: true, user: { id: "kyaa:new" } }, session: { ready: true } }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => state.auth }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => state.session }));

import { useAccountSettledAuth } from "./account-settled-auth";

// 2026-12-24 popup check-in: a valid token sent while the account row was still being made got 403 (user_missing).
describe("useAccountSettledAuth", () => {
  it("reads as not ready while the sign-in synchronization of a signed-in member is running", () => {
    state.auth = { ready: true, authenticated: true, user: { id: "kyaa:new" } };
    state.session = { ready: false };
    const { result } = renderHook(() => useAccountSettledAuth());
    expect(result.current.ready).toBe(false);
    expect(result.current.authenticated).toBe(true);
  });

  it("passes the auth through once the synchronization ended", () => {
    state.session = { ready: true };
    const { result } = renderHook(() => useAccountSettledAuth());
    expect(result.current).toBe(state.auth);
  });

  it("never holds a guest back", () => {
    state.auth = { ready: true, authenticated: false, user: null as never };
    state.session = { ready: false };
    const { result } = renderHook(() => useAccountSettledAuth());
    expect(result.current.ready).toBe(true);
  });
});
