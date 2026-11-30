import Image from "next/image";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanBackAction } from "@/components/fan-ui/fan-back-action";
import { levelLabel } from "@/features/passport/domain/passport-read-model";
import type { AppLocale } from "@/i18n/locales";
import { FAN_STAGE_KEYS, fanStageLabel, type FanStage } from "../domain/fan-stage";
import { FAN_TIERS } from "../domain/reward-policy";
import { STAMP_TIER_POLICY_VERSION, type FanTierPolicy } from "../domain/fan-tier-policy";
import { FanTierBadge } from "./fan-tier-badge";
import { tierGuideCopy } from "./tier-guide-copy";
import styles from "./tier-guide.module.css";
/** Before the stamp policy: the mission-book slots that reach Silver 1 and Silver 2. The stages above them were counted in hearts,
 * which can no longer be earned, so they carry no condition until the cumulative stamp schedule is in force. */
const STAMP_SLOTS: Partial<Record<(typeof FAN_STAGE_KEYS)[number], number>> = { "silver-1": 3, "silver-2": 6 };
export function TierGuide({ locale, policy }: { locale: AppLocale; policy?: FanTierPolicy | null }) {
  const c = tierGuideCopy(locale);
  // From the stamp policy on, every stage shows the number in the schedule in force.
  const stampMinimums = policy && policy.policyVersion >= STAMP_TIER_POLICY_VERSION ? new Map(policy.stages.map(({ key, minimumScore }) => [key, minimumScore])) : null;
  return <article className={styles.page}>
    <FanBackAction locale={locale} fallbackHref={`/notices?locale=${locale}`} />
    <FanHeading as="h1">{c.title}</FanHeading>
    <figure className={styles.visual}><Image className={styles.hero} src="/images/guides/tier-guide.webp" width={1200} height={800} alt="" unoptimized /><FanText as="p" role="body" className={styles.rule}>{stampMinimums ? c.stampRule : c.rule}</FanText></figure>
    <section className={styles.section}>
      <FanHeading as="h2">{c.attainment}</FanHeading>
      <table className={styles.table}>
        <thead><tr><th><FanText role="label">{c.system}</FanText></th><th><FanText role="label">{c.requirements}</FanText></th></tr></thead>
        <tbody>{FAN_TIERS.map(tier => {
          const conditions = FAN_STAGE_KEYS.flatMap((key, index) => {
            const slots = STAMP_SLOTS[key];
            const requirement = index === 0 ? c.initial
              : stampMinimums ? c.minimum(c.totalStamps, stampMinimums.get(key)!.toLocaleString(locale))
              : slots ? c.minimum(c.stamps, slots) : null;
            return key.startsWith(tier.toLowerCase() + "-") && requirement ? [{ key, requirement, stage: { tier, subdivision: Number(key.split("-")[1]) } as FanStage }] : [];
          });
          return <tr key={tier}>
            <th scope="row" colSpan={conditions.length ? undefined : 2}><span className={styles.tier}><FanTierBadge tier={tier} locale={locale} size={32} /><FanText role="item">{levelLabel(locale, tier)}</FanText></span></th>
            {conditions.length ? <td><ul className={styles.conditions}>{conditions.map(({ key, requirement, stage }) => <li data-row="tier-stage" className={styles.condition} key={key} data-tier-stage={key}>
              {tier !== "Bronze" && tier !== "Diamond" ? <FanText role="label" aria-label={fanStageLabel(locale, stage)}>{stage.subdivision}</FanText> : <span aria-hidden="true"/>}
              <FanText role="body">{requirement}</FanText>
            </li>)}</ul></td> : null}
          </tr>;
        })}</tbody>
      </table>
    </section>
  </article>;
}
