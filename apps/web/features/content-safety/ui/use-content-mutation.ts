"use client";
import { throwIfAborted } from "@/features/reliability/client/throw-if-aborted";
import { useEffect, useRef, useState } from "react";
import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { useByUsSession } from "@/components/byus-session-provider";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import type { AppLocale } from "@/i18n/locales";
import { withOperationDeadline, withRequestDeadline } from "@/features/reliability/client/request-deadline";
import { useNetworkOnline } from "./use-network-online";

/** Why a mutation failed when the person can act on it: sign in again, or reconnect. */
export type MutationFailure = "auth" | "offline" | "passport" | null;
const OFFLINE = "NETWORK_OFFLINE";
/** A token that never comes, or a JSON request that never answers, frees the button after this; the person can press again. Uploads keep their own pace. */
const STEP_TIMEOUT_MS = 8_000;
const AUTH_CODES = new Set(["AUTHENTICATION_REQUIRED", "UNAUTHENTICATED"]);

export function useContentMutation(locale: AppLocale) {
  const auth = usePrivy(), session = useByUsSession(), copy = contentCopy(locale);
  const key = `${auth.ready}:${auth.authenticated}:${session.ownerId ?? auth.user?.id}:${session.generation}`;
  const [state, setState] = useState<{ key: string; busy: boolean; error: string; failure: MutationFailure }>({ key, busy: false, error: "", failure: null });
  const pending = useRef<AbortController | null>(null);
  const online = useNetworkOnline();
  useEffect(() => () => { pending.current?.abort(); pending.current = null; }, [key]);
  async function request(url: string, method: string, body?: unknown): Promise<unknown | null> {
    if (pending.current || !auth.ready || !auth.authenticated || !session.ready) return null;
    const controller = new AbortController(); pending.current = controller;
    setState({ key, busy: true, error: "", failure: null });
    try {
      const token = await withOperationDeadline(auth.getAccessToken(), STEP_TIMEOUT_MS); throwIfAborted(controller.signal);
      if (!token) throw new Error("AUTHENTICATION_REQUIRED");
      const multipart = body instanceof FormData;
      if (typeof navigator !== "undefined" && navigator.onLine === false) throw new Error(OFFLINE);
      const send = async (signal: AbortSignal) => {
        const response = await fetch(url, { method, signal, cache: "no-store",
          headers: { Authorization: `Bearer ${token}`, ...(!multipart && body !== undefined ? { "content-type": "application/json" } : {}) },
          body: body === undefined ? undefined : multipart ? body : JSON.stringify(body) })
          .catch((error: unknown) => { throw signal.aborted ? error : new Error(OFFLINE); });
        if (response.status === 401) throw new Error("UNAUTHENTICATED");
        const answer = await response.json(); throwIfAborted(signal);
        if (!response.ok) throw new Error(answer.error?.code ?? "UNAVAILABLE");
        return answer;
      };
      const value = multipart ? await send(controller.signal) : await withRequestDeadline(send, { timeoutMs: STEP_TIMEOUT_MS, signal: controller.signal });
      return value;
    } catch (error) {
      if (!controller.signal.aborted) {
        const code = error instanceof Error ? error.message : "";
        const failure: MutationFailure = AUTH_CODES.has(code) ? "auth" : code === OFFLINE ? "offline" : code === "FAN_WEB_FORBIDDEN" ? "passport" : null;
        setState({ key, busy: false, failure, error: failure === "auth" ? copy.sessionExpired : failure === "offline" ? copy.offline
          : code === "TRANSLATION_RATE_LIMITED" ? copy.translationLimit
          : code.startsWith("TRANSLATION_") ? copy.translationFailed
          : code === "FAN_WEB_FORBIDDEN" ? copy.memberRequired : code === "FAN_WEB_NOT_FOUND" ? copy.unavailable : copy.failed });
      }
      return null;
    } finally {
      if (pending.current === controller) pending.current = null;
      if (!controller.signal.aborted) setState(previous => previous.key === key ? { ...previous, busy: false } : previous);
    }
  }
  // An offline failure says to reconnect; when the browser comes back online the line is stale, so it goes (M4-2: it stayed beside
  // the next failure). Only on that change: a failed fetch while the browser still reports online keeps its line.
  useEffect(() => { if (online) setState(previous => previous.failure === "offline" ? { ...previous, error: "", failure: null } : previous); }, [online]);
  const dismiss = () => setState(previous => ({ ...previous, error: "", failure: null }));
  return { request, dismiss, busy: state.key === key && state.busy, error: state.key === key ? state.error : "", failure: state.key === key ? state.failure : null };
}
