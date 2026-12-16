"use client";

import type { Route } from "next";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { fanActionClassName } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import styles from "./wave-volunteer.module.css";

const ART = "/images/kyaa-wave/round2-play-table";

/** Round-2 hub banner (DESIGN.md 배너 3규칙): one generated still life fills the card, the words and the drawn button sit on its empty side as HTML,
 * and the whole card is one link. Phones and wide screens each have their own art. */
export function WaveRoundBanner({ href, label, title, meta, action }: { href: string; label: string; title: string; meta: string; action: string }) {
  return <section className={styles.banner} aria-label={label} data-wave-banner="">
    <Link className={styles.bannerLink} href={href as Route}>
      <picture className={styles.bannerArt}>
        <source media="(min-width: 48rem)" srcSet={`${ART}-wide-v1.webp`} width={2172} height={724} />
        <img src={`${ART}-tall-v1.webp`} alt="" width={1122} height={1683} fetchPriority="high" />
      </picture>
      <span className={styles.bannerText}>
        <FanHeading as="h2" variant="personal-page">{title.replaceAll("-", "\u2011")}</FanHeading>
        <FanText role="body">{meta}</FanText>
        <span className={`${fanActionClassName("primary")} ${styles.bannerAction}`}>{action}</span>
      </span>
    </Link>
  </section>;
}
