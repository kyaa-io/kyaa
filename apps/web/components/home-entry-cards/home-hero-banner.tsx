import { useId, type MouseEventHandler, type ReactNode } from "react";
import type { Route } from "next";
import { FanIcon } from "../fan-ui/fan-icon";
import { ArrowRight } from "../fan-ui/fan-icons";
import Link from "../fan-ui/hover-prefetch-link";
import titleStyles from "../fan-ui/fan-hero-title.module.css";
import styles from "./home-hero-banner.module.css";

/** Every homepage slide uses the same image, information and action geometry.
 * The whole card is one link (user 11/29): the button is only drawn, and nothing inside the card may be a link or a button of its own.
 * The carousel's arrows and progress bar sit outside this component, so pressing them never follows the card. */

export function HomeHeroBanner({ image, imageBadge, eyebrow, eyebrowBadge, title, description, actionLabel, href, onClick, linkLabel, desktopImage, fullImage, fullBleed = false, wideArt = false, kind = "guide" }: {
  image: ReactNode;
  imageBadge?: ReactNode;
  desktopImage?: ReactNode;
  fullImage?: ReactNode;
  fullBleed?: boolean;
  /** The desktop picture is as wide as the slot: it fills the whole slot from 768px (no right-column box). */
  wideArt?: boolean;
  kind?: "live" | "guide" | "welcome" | "campaign" | "art" | "mission" | "missionbook" | "raffle" | "chemi" | "photo";
  eyebrow: ReactNode;
  /** Beside the eyebrow: the ad banner's reward badge. */
  eyebrowBadge?: ReactNode;
  title: ReactNode;
  description: ReactNode;
  /** The text of the drawn button. */
  actionLabel: ReactNode;
  href: string;
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  /** The card link's name when it differs from the drawn button text. */
  linkLabel?: string;
}) {
  const titleId = useId();
  return <div className={styles.banner} data-home-hero-banner data-kind={kind} data-full-bleed={fullBleed || undefined} data-wide-art={wideArt || undefined}>
    <div className={styles.mobileBackdrop} data-hero-backdrop aria-hidden="true">{fullImage ?? image}</div>
    <div className={styles.image} data-hero-mobile-image>{image}{!fullImage && imageBadge}</div>
    {desktopImage ? <div className={styles.desktopImage}>{desktopImage}</div> : null}
    {fullImage ? <div className={styles.fullImage} data-hero-full-image>{fullImage}{imageBadge}</div> : null}
    <div className={styles.overlay} aria-hidden="true" />
    <div className={styles.copy}>
      <div className={styles.eyebrow}>{eyebrow}{eyebrowBadge}</div>
      <h2 id={titleId} className={titleStyles.title}>{title}</h2>
      <div className={styles.description}>{description}</div>
      <div className={styles.action}><span className={styles.cta} aria-hidden="true" data-hero-cta><span>{actionLabel}</span><FanIcon icon={ArrowRight} size={16} /></span></div>
    </div>
    <Link className={styles.cardLink} href={href as Route} onClick={onClick} aria-describedby={titleId} data-hero-link><span className={styles.linkName}>{linkLabel ?? actionLabel}</span></Link>
  </div>;
}
