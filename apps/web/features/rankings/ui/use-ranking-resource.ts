"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { dropResource, peekResource, resourceEpoch, shareResourceRead, storeResource, useResourceEpoch, useRetainedResource } from "@/components/fan-ui/resource-cache";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { usePublicReadAuth } from "@/features/auth/client/public-read-auth";
import type { RankingSeed } from "../domain/ranking-url";

type State<T> = { status: "loading" } | { status: "ready"; data: T } | { status: "error" };

/** A server-read answer enters the browser store once. After any write in this page it is old: it may still hold a fan blocked since it was read. */
const spentSeeds = new WeakSet<RankingSeed>();
const usableSeed = (seed: RankingSeed) => resourceEpoch() === 0 && !spentSeeds.has(seed);

export type MemberRead = {
  /** The member's answer the server drew the page with, or null. */
  seed: RankingSeed | null;
  /** The page request carried a sign-in cookie: the signed-out list, which hides no blocked fan, waits until sign-in answers "signed out". */
  holdGuestRead: boolean;
};

/** Rankings are public; a signed-in viewer also gets "my" values, so the token is attached when one exists. */
/** Longest a ranking read may take before it counts as failed (the list then retries by itself, see useLiveRanking). */
export const RANKING_READ_LIMIT_MS = 8_000;

export function useRankingResource<T>(url: string, parse: (value: unknown) => T, member?: MemberRead) {
  const signIn = useByUsAuth();
  const { ready, authenticated, user, getAccessToken } = usePublicReadAuth();
  const owner = authenticated ? user?.id ?? "member" : "guest";
  const seed = member?.seed?.url === url ? member.seed : null;
  const seeded = useMemo<State<T> | undefined>(() => { if (!seed) return undefined; try { return { status: "ready", data: parse(seed.body) }; } catch { return undefined; } }, [parse, seed]);
  const signedOut = signIn.ready && !signIn.authenticated;
  // Before sign-in answers, the rows are the cookie's member's. Afterwards they stay only for that same member.
  const seedShown = seed && seeded && !signedOut && (!signIn.ready || signIn.user?.id === seed.owner) && usableSeed(seed) ? seeded : undefined;
  const hold = Boolean(member?.holdGuestRead || seedShown) && !authenticated && !signedOut;
  const cacheKey = `ranking:${owner}:${url}`;
  const [settled, setSettled] = useState<{ key: string; state: State<T> }>();
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => { dropResource(cacheKey); setSettled(undefined); setAttempt((n) => n + 1); }, [cacheKey]);
  // A quiet re-read (home ranking, back on the tab after a while): the rows stay on screen while it runs and if it fails.
  const quiet = useRef(false);
  const refresh = useCallback(() => { quiet.current = true; dropResource(cacheKey); setAttempt((n) => n + 1); }, [cacheKey]);
  const epoch = useResourceEpoch(cacheKey);
  const handled = useRef({ cacheKey, attempt, epoch });
  const shown = useRef<State<T> | undefined>(undefined);
  const storedValue = useRetainedResource(cacheKey, ready ? peekResource(cacheKey)?.value : undefined);
  const cached = useMemo<State<T> | undefined>(() => { if (storedValue === undefined) return undefined; try { return { status: "ready", data: parse(storedValue) }; } catch { return undefined; } }, [parse, storedValue]);

  useEffect(() => {
    if (!ready || hold) return;
    const last = handled.current;
    handled.current = { cacheKey, attempt, epoch };
    if (seed && seedShown && authenticated) {
      if (!peekResource(cacheKey)) storeResource(cacheKey, seed.body);
      spentSeeds.add(seed);
    }
    if (peekResource(cacheKey)?.fresh) return;
    // A re-read caused only by a write elsewhere keeps the value on screen if it fails.
    const behind = (last.cacheKey === cacheKey && last.attempt === attempt && last.epoch !== epoch) || quiet.current;
    // A quiet re-read skips the browser's copy: a signed-out answer may be kept a minute, and the same answer would read as an old snapshot again.
    const revalidate = quiet.current;
    quiet.current = false;
    const controller = new AbortController();
    (async () => {
      try {
        const body = await shareResourceRead(cacheKey, async (signal) => {
          // A token that does not come in time reads the public rows; the member re-read follows when sign-in settles.
          const token = authenticated ? await getAccessToken().catch(() => null) : null;
          // A server that does not answer must not leave the list loading forever (12/02 06:10, captures 102·105): give up after 8 s.
          const limit = new AbortController();
          const stop = () => limit.abort();
          signal.addEventListener("abort", stop, { once: true });
          const timer = setTimeout(stop, RANKING_READ_LIMIT_MS);
          const response = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : undefined, signal: limit.signal, ...(revalidate ? { cache: "no-cache" as const } : {}) })
            .finally(() => { clearTimeout(timer); signal.removeEventListener("abort", stop); });
          if (!response.ok) throw new Error("rankings unavailable");
          return (await response.json()) as unknown;
        }, controller.signal);
        const data = parse(body);
        if (!controller.signal.aborted) setSettled({ key: cacheKey, state: { status: "ready", data } });
      } catch {
        if (controller.signal.aborted) return;
        dropResource(cacheKey);
        const kept = behind ? shown.current : undefined;
        setSettled({ key: cacheKey, state: kept?.status === "ready" ? kept : { status: "error" } });
      }
    })();
    return () => controller.abort();
    // parse is a module-level schema parser; the request is keyed by url and the sign-in state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, ready, authenticated, attempt, cacheKey, epoch, hold]);

  // The guest rows read during a stalled sign-in stay on screen while the member re-read of the same url runs.
  // Only guest rows carry over: another member's rows (with their own values) never show for a new owner.
  // While held, nothing read as a signed-out viewer is drawn.
  const read = hold ? undefined : settled?.key === cacheKey ? settled.state : cached;
  const own = read ?? seedShown;
  const ownOwner = !read && seed && seedShown ? seed.owner : owner;
  const [lastReady, setLastReady] = useState<{ url: string; owner: string; state: State<T> }>();
  if (own?.status === "ready" && (lastReady?.url !== url || lastReady.owner !== ownOwner || lastReady.state !== own)) setLastReady({ url, owner: ownOwner, state: own });
  const carried = !hold && lastReady && lastReady.url === url && (lastReady.owner === owner || lastReady.owner === "guest") ? lastReady.state : undefined;
  const state: State<T> = own ?? carried ?? { status: "loading" };
  useLayoutEffect(() => { shown.current = state; });
  return { state, retry, refresh };
}
