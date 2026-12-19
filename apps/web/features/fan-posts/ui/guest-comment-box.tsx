import type { Route } from "next";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanText } from "@/components/fan-ui/fan-text";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import type { AppLocale } from "@/i18n/locales";
import { postReactionCopy } from "./post-reaction-copy";
import styles from "./guest-comment-box.module.css";

/** The comment box a signed-out reader sees on the Wave meeting home: one radius-12 input-shaped box with a small outline button inside it at the bottom right (Figma 58:1747). Both lead to the login. */
export function GuestCommentBox({ locale, href, className }: { locale: AppLocale; href: string; className?: string }) {
  return <div className={className ? `${styles.box} ${className}` : styles.box} data-guest-comment-box="">
    <Link className={styles.field} href={href as Route}><FanText role="body" as="span">{postReactionCopy(locale).placeholder}</FanText></Link>
    <div className={styles.action}><FanAction href={href} variant="neutral" size="sm">{contentCopy(locale).login}</FanAction></div>
  </div>;
}
