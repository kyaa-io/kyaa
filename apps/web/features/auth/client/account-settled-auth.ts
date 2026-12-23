"use client";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { usePrivyBridge } from "@/features/auth/client/privy-bridge";
import { FAN_SESSION_REQUEST_TIMEOUT_MS, readFanSessionHint } from "@/features/auth/client/fan-session";
import { useByUsSession } from "@/components/byus-session-provider";
import type { ByUsAuth } from "./auth-fallback";

/**
 * How long a screen waits for the server to confirm a signed-in member's account before it goes on by itself. The confirmation is one
 * request that is aborted after FAN_SESSION_REQUEST_TIMEOUT_MS, so this ends right after the longest that request can take; it only
 * matters when the confirmation failed, and the screen's own 403 handling is then the safety net.
 */
export const ACCOUNT_CONFIRMATION_WAIT_MS = FAN_SESSION_REQUEST_TIMEOUT_MS + 2_000;

function subscribeToConfirmation(onChange: () => void) {
  window.addEventListener("kyaa:fan-session-changed", onChange);
  window.addEventListener("storage", onChange);
  return () => { window.removeEventListener("kyaa:fan-session-changed", onChange); window.removeEventListener("storage", onChange); };
}

/**
 * For screens that act for the member by themselves when the fan comes back from sign-in (a booth check-in, a like, the start of a
 * verification). A new member's account row is made by the sign-in synchronization (ByUsSessionProvider), and until it ends the server
 * refuses even a valid token with 403 (user_missing, 2026-12-24 popup check-in). While it runs this reads as not ready, like an
 * auth provider that has not answered yet, so the screen keeps its loading state and sends nothing. Reads that also serve guests use
 * `usePublicReadAuth`; screens that only ride the fanpage resource hooks already wait through `useFanpageResource`.
 *
 * The session provider only starts a synchronization on the login page, and until then it reads as ready. A Privy sign-in that comes back
 * straight onto a screen therefore shows `authenticated` with a provider that looks idle (2026-12-24 12.7 s first check-in: the requests went
 * out 1.1 s before the synchronization began). So with Privy the account counts as settled only after the server itself confirmed it
 * (the fan-session hint, written when the server has the account) or after this page's synchronization of the same account ended. A failed
 * confirmation does not hold the screen: after ACCOUNT_CONFIRMATION_WAIT_MS it goes on as before.
 */
export function useAccountSettledAuth(): ByUsAuth {
  const auth = useByUsAuth();
  const session = useByUsSession();
  const waitsForConfirmation = usePrivyBridge() !== null;
  const ownerId = auth.authenticated ? auth.user?.id ?? null : null;
  const confirmed = useSyncExternalStore(
    subscribeToConfirmation,
    () => ownerId !== null && readFanSessionHint()?.pid === ownerId,
    () => false,
  );
  const synchronized = ownerId !== null && session.ownerId === ownerId && session.ready && !session.error;
  const known = !waitsForConfirmation || ownerId === null || confirmed || synchronized;
  const [gaveUpOn, setGaveUpOn] = useState<string | null>(null);
  useEffect(() => {
    if (known || ownerId === null) return;
    const timer = setTimeout(() => setGaveUpOn(ownerId), ACCOUNT_CONFIRMATION_WAIT_MS);
    return () => clearTimeout(timer);
  }, [known, ownerId]);
  const holding = auth.authenticated && (!session.ready || !(known || gaveUpOn === ownerId));
  return useMemo(() => holding ? { ...auth, ready: false } : auth, [auth, holding]);
}
