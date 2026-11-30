"use client";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { ArrowRight } from "lucide-react";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import { luckyEntryText } from "@/features/groups/ui/lucky-guide-copy";
import type { AppLocale } from "@/i18n/locales";
import { pointsViewLabel } from "./rewarded-copy";
import styles from "./points-use-entry.module.css";

/** 모임 home: how to enter the lucky draw (the same sentence as the 굿즈 guide and 덕질미션북) and one link to the 굿즈 tab. */
export function PointsUseEntry({ locale }: { locale: AppLocale }) {
  const lucky = luckyEntryText(locale);
  return <section className={styles.section} aria-label={lucky.title} data-points-use>
    <FanHeading as="h2">{lucky.title}</FanHeading>
    <Link className={styles.link} href={`/benefits?locale=${locale}` as Route}>
      <FanText role="body">{lucky.entry}</FanText>
      <span className={styles.action}>{pointsViewLabel(locale)}<ArrowRight size={16} aria-hidden="true" /></span>
    </Link>
  </section>;
}
