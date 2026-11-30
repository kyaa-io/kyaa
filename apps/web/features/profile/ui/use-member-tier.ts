"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import type { FanStageKey } from "@/features/rewards/domain/fan-stage";
import type { PublicAuthorTier } from "@/features/rewards/domain/public-author-tier";
import { MEMBER_TIER_BATCH, MEMBER_TIER_STAGE_QUERY, memberTierKey, memberTiersSchema, type MemberTierRef } from "../domain/member-tier";

const FRESH_MS = 5 * 60_000;
export type MemberStage = { tier: PublicAuthorTier; stage?: FanStageKey };
const known = new Map<string, { value: MemberStage | null; at: number }>();
const waiting = new Set<string>();
const asked = new Set<string>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
let token: (() => Promise<string | null>) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

async function ask(keys: string[]) {
  try {
    const bearer = token ? await token().catch(() => null) : null;
    const query = new URLSearchParams([...keys.map((key) => ["ref", key]), [MEMBER_TIER_STAGE_QUERY, "1"]]);
    const response = await fetch(`/api/member-tiers?${query}`, { cache: "no-store", ...(bearer ? { headers: { Authorization: `Bearer ${bearer}` } } : {}) });
    if (!response.ok) return;
    const found = new Map(memberTiersSchema.parse(await response.json()).tiers.map((row) => [row.ref, { tier: row.tier, ...(row.stage ? { stage: row.stage } : {}) }]));
    for (const key of keys) known.set(key, { value: found.get(key) ?? null, at: Date.now() });
    for (const listener of listeners) listener();
  } catch {
    // 휘장은 장식이라 조회에 실패하면 사진만 보인다. 다음에 그 아바타가 다시 그려질 때 한 번 더 묻는다.
  } finally {
    for (const key of keys) asked.delete(key);
  }
}

function flush() {
  timer = null;
  const keys = [...waiting];
  waiting.clear();
  for (let at = 0; at < keys.length; at += MEMBER_TIER_BATCH) void ask(keys.slice(at, at + MEMBER_TIER_BATCH));
}

/** 응답에 등급이 없는 화면의 등급과 단계. 한 화면의 아바타를 모아 한 번에 묻는다. 단계를 모르면 `stage` 가 없다. */
export function useMemberStage(ref: MemberTierRef | null | undefined): MemberStage | null {
  const auth = useByUsAuth();
  // 대표 등급(페이지 없는 profile)은 로그인한 회원만 묻는다.
  const allowed = ref && !(ref.kind === "profile" && !ref.slug && !auth.authenticated);
  const key = allowed ? memberTierKey(ref) : null;
  const { authenticated, getAccessToken, ready } = auth;
  useEffect(() => {
    if (!key || !ready) return;
    const cached = known.get(key);
    if (asked.has(key) || (cached && Date.now() - cached.at < FRESH_MS)) return;
    token = authenticated ? getAccessToken : null;
    asked.add(key);
    waiting.add(key);
    timer ??= setTimeout(flush, 30);
  }, [authenticated, getAccessToken, key, ready]);
  return useSyncExternalStore(subscribe, () => (key ? known.get(key)?.value ?? null : null), () => null);
}

export function useMemberTier(ref: MemberTierRef | null | undefined): PublicAuthorTier | null {
  return useMemberStage(ref)?.tier ?? null;
}

export function resetMemberTiersForTest() {
  known.clear(); waiting.clear(); asked.clear(); token = null;
  if (timer) clearTimeout(timer);
  timer = null;
}
