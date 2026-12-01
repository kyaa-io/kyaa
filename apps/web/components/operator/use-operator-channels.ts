"use client";

import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { useEffect, useEffectEvent, useState } from "react";
import { z } from "zod";

const channelSchema = z.object({ id: z.guid(), slug: z.string(), status: z.enum(["draft", "published"]), nameKo: z.string(), nameEn: z.string() });
const payloadSchema = z.object({ kind: z.enum(["admin", "operator"]), role: z.string(), celebrities: z.array(channelSchema) });
export type OperatorChannel = z.infer<typeof channelSchema>;
export type OperatorChannelsState =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "denied" }
  | { status: "authorized"; kind: "admin" | "operator"; role: string; channels: OperatorChannel[] };

/** `enabled: false` sends nothing and reads as denied: for callers that already know the viewer holds no grant. */
export function useOperatorChannels({ synchronizeSession = true, enabled = true } = {}): OperatorChannelsState {
  const { ready, authenticated, getAccessToken: legacyGetAccessToken, getPrivyAccessToken, user } = usePrivy();
  // The operator gate refuses the own-session sentinel, so it always gets a Privy token.
  const getAccessToken = useEffectEvent(() => (getPrivyAccessToken ?? legacyGetAccessToken)());
  const [owner, setOwner] = useState<string | null>(null);
  const [state, setState] = useState<OperatorChannelsState>({ status: "loading" });

  useEffect(() => {
    if (!enabled) return;
    if (!ready) { setState({ status: "loading" }); return; }
    if (!authenticated) { setState({ status: "unauthenticated" }); return; }
    const controller = new AbortController();
    let active = true;
    void (async () => {
      try {
        const token = await getAccessToken();
        if (!token) { if (active) setState({ status: "unauthenticated" }); return; }
        if (synchronizeSession) {
          const sync = await fetch("/api/auth/session", { method: "POST", headers: { authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal });
          if (!sync.ok) throw new Error("Session synchronization failed");
        }
        const response = await fetch("/api/operator/channels", { method: "GET", headers: { authorization: `Bearer ${token}` }, cache: "no-store", signal: controller.signal });
        if (!active) return;
        if (response.status === 401) { setState({ status: "unauthenticated" }); return; }
        if (response.status === 403) { setState({ status: "denied" }); return; }
        if (!response.ok) throw new Error("Operator channel lookup failed");
        const payload = payloadSchema.parse(await response.json());
        if (!active) return;
        setOwner(user?.id ?? null);
        setState({ status: "authorized", kind: payload.kind, role: payload.role, channels: payload.celebrities });
      } catch (error) {
        if (active && !(error instanceof DOMException && error.name === "AbortError")) setState({ status: "denied" });
      }
    })();
    return () => { active = false; controller.abort(); };
  }, [authenticated, enabled, ready, synchronizeSession, user?.id]);

  if (!ready) return { status: "loading" };
  if (!authenticated) return { status: "unauthenticated" };
  if (!enabled) return { status: "denied" };
  return state.status === "authorized" && owner !== (user?.id ?? null) ? { status: "loading" } : state;
}
