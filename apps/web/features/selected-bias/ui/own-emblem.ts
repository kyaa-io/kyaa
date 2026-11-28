"use client";

import { headerTier } from "@/components/fan-shell/fan-header-status";
import type { MemberEmblemProps } from "@/features/profile/ui/avatar";
import type { AppLocale } from "@/i18n/locales";
import { useSelectedBias, type SelectedBias } from "./use-selected-bias";

/** 내 사진의 휘장: 헤더 등급 표시와 같은 패스포트(MY에서 고른 최애, 없으면 가장 높은 등급). 단계까지 안다. */
export function ownEmblem(bias: SelectedBias): MemberEmblemProps {
  const passport = headerTier(bias);
  return passport ? { tier: passport.tier, stageKey: passport.stage?.key ?? null } : {};
}

export function useOwnEmblem(locale: AppLocale): MemberEmblemProps {
  return ownEmblem(useSelectedBias(locale));
}
