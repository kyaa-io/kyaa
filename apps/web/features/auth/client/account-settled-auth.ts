"use client";
import { useMemo } from "react";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { useByUsSession } from "@/components/byus-session-provider";
import type { ByUsAuth } from "./auth-fallback";

/**
 * For screens that act for the member by themselves when the fan comes back from sign-in (a booth check-in, a like, the start of a
 * verification). A new member's account row is made by the sign-in synchronization (ByUsSessionProvider), and until it ends the server
 * refuses even a valid token with 403 (user_missing, 2026-12-24 popup check-in). While it runs this reads as not ready, like an
 * auth provider that has not answered yet, so the screen keeps its loading state and sends nothing. Reads that also serve guests use
 * `usePublicReadAuth`; screens that only ride the fanpage resource hooks already wait through `useFanpageResource`.
 */
export function useAccountSettledAuth(): ByUsAuth {
  const auth = useByUsAuth();
  const { ready: sessionReady } = useByUsSession();
  return useMemo(() => auth.authenticated && !sessionReady ? { ...auth, ready: false } : auth, [auth, sessionReady]);
}
