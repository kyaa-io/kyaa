"use client";

import type { AppLocale } from "@/i18n/locales";
import type { PublicAuthorTier } from "../domain/public-author-tier";
import { fanStageKeySubdivision, fanStageLabel, fanStageNumeral, type FanStageKey } from "../domain/fan-stage";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanTierBadge } from "./fan-tier-badge";
import { levelLabel } from "@/features/passport/domain/passport-read-model";
import type { MemberTierRef } from "@/features/profile/domain/member-tier";
import { useMemberStage } from "@/features/profile/ui/use-member-tier";
import styles from "./author-tier-badge.module.css";

/** The tier mark beside a name (board author, comment, ranking row, chat): the tier badge and, when the stage is known, its Roman numeral (Ⅰ~Ⅳ).
 * A screen that already has the tier passes `tier` (and `stageKey`); one that does not passes `member`, which asks once per screen like the avatar emblem.
 * Without a stage the numeral is left out (never filled with Ⅰ) and the badge names the tier only. */
export function AuthorTierBadge({ tier, stageKey, member, locale }: { tier?: PublicAuthorTier | null; stageKey?: FanStageKey | null; member?: MemberTierRef | null; locale: AppLocale }) {
  const asked = useMemberStage(tier ? null : member);
  const named = tier ?? asked?.tier ?? null;
  if (!named) return null;
  const stage = tier ? stageKey : asked?.stage;
  const subdivision = stage ? fanStageKeySubdivision(stage) : 0;
  return <span data-author-tier={named} data-author-stage={stage ?? undefined} className={styles.badge} role="img" aria-label={stage ? fanStageLabel(locale, { tier: named, subdivision }) : levelLabel(locale, named)}>
    <FanTierBadge tier={named} stageKey={stage} locale={locale} size={16} />
    {stage && <FanText role="label" className={styles.numeral} aria-hidden="true">{fanStageNumeral(subdivision)}</FanText>}
  </span>;
}
