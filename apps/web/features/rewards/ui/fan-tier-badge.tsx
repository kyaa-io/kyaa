import type { AppLocale } from "@/i18n/locales";
import Image from "next/image";
import { fanStageLabel, fanTierName, type FanStage, type FanStageKey } from "../domain/fan-stage";

type Props = {
  tier: FanStage["tier"];
  stageKey?: FanStageKey | null;
  locale: AppLocale;
  size: number;
  adjacentLabel?: boolean;
  eager?: boolean;
  className?: string;
};

/** Tier badge artwork: the emblem-v2 avatar frame around a tier-coloured centre, one star per stage on top.
 * `key` is a stage key (`gold-2`) or, when the stage is unknown, the tier alone (`gold`, no star). */
export const fanTierBadgeSrc = (key: string) => `/images/passport/tiers/emblem-v2/badge/${key}.webp`;

export function FanTierBadge({ tier, stageKey, locale, size, adjacentLabel = true, eager = false, className }: Props) {
  const label = stageKey ? fanStageLabel(locale, { tier, subdivision: Number(stageKey.split("-").at(-1)) }) : fanTierName(locale, tier);
  return <Image
    className={className}
    loading={eager ? "eager" : undefined}
    unoptimized
    src={fanTierBadgeSrc(stageKey ?? tier.toLowerCase())}
    width={size}
    height={size}
    alt={adjacentLabel ? "" : `${label} fan tier`}
    aria-hidden={adjacentLabel ? "true" : undefined}
  />;
}
