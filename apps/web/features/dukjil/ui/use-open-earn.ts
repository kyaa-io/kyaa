"use client";
import { useEffect } from "react";
import { invalidateAfterWrite } from "@/components/fan-ui/resource-cache";
import { celebrateReward } from "@/components/fan-ui/reward-celebration";
import { GROUP_WALLET_CHANGED_EVENT, useGroupRequest } from "@/features/groups/ui/use-group-resource";
import { dukjilActionResultSchema } from "@/features/passport/domain/dukjil-types";
import type { AppLocale } from "@/i18n/locales";
import { VIEW_EARN_PATH, type OpenEarnKind } from "../domain/view-earn";

// One ask per signed-in owner, thing and KST day in this tab. The database pays once a day anyway; this only saves the request.
const asked = new Set<string>();
const kstDay = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);

/** Test hook. */
export const resetOpenEarnAsks = () => asked.clear();

/**
 * A signed-in member opened a post or a chat room: ask the server once, and celebrate only what it actually paid.
 * `id` stays undefined until the content is on screen, so a post that failed to load or a locked room asks nothing.
 * `settleMs`: the thing must stay open this long (a short swiped past was not opened).
 */
export function useOpenEarn(kind: OpenEarnKind, id: string | undefined, locale: AppLocale, settleMs = 0) {
  const { request, ready, authenticated, ownerKey } = useGroupRequest();
  useEffect(() => {
    if (!id || !ready || !authenticated) return;
    const key = `${ownerKey}:${kind}:${id}:${kstDay()}`;
    if (asked.has(key)) return;
    const ask = () => {
      asked.add(key);
      void request(VIEW_EARN_PATH, { method: "POST", body: JSON.stringify({ kind, id }) }).then(value => {
        const result = dukjilActionResultSchema.safeParse(value);
        if (!result.success || result.data.replayed || result.data.points <= 0) return;
        invalidateAfterWrite(VIEW_EARN_PATH);
        window.dispatchEvent(new Event(GROUP_WALLET_CHANGED_EVENT));
        celebrateReward({ locale, points: result.data.points });
      }).catch(() => { asked.delete(key); });
    };
    if (!settleMs) { ask(); return; }
    const timer = setTimeout(ask, settleMs);
    return () => clearTimeout(timer);
  }, [authenticated, id, kind, locale, ownerKey, ready, request, settleMs]);
}

/** The same for a screen drawn on the server. Draws nothing. */
export function OpenEarn({ kind, id, locale }: { kind: OpenEarnKind; id: string; locale: AppLocale }) {
  useOpenEarn(kind, id, locale);
  return null;
}
