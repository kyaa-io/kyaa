"use client";
import { MemberAvatar } from "@/features/profile/ui/avatar";
import type { ReactNode } from "react";
import { ChevronRight, UserRound } from "lucide-react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { AuthorTierBadge } from "@/features/rewards/ui/author-tier-badge";
import { publicAuthorTierSchema } from "@/features/rewards/domain/public-author-tier";
import type { FanStageKey } from "@/features/rewards/domain/fan-stage";
import type { AppLocale } from "@/i18n/locales";
import styles from "./group-members.module.css";

/** Passport grade beside the name. */
export function GroupPersonTier({ tier, stageKey, locale }: { tier: string; stageKey?: FanStageKey; locale: AppLocale }) {
  return <AuthorTierBadge tier={publicAuthorTierSchema.safeParse(tier).data} stageKey={stageKey} locale={locale} />;
}

/** One fan: 56px, avatar 40, a line between rows. A button only when the viewer may open the profile. */
export function GroupPersonRow({ nickname, avatarUrl, tier, badge, meta, rank, rankLabel, score, onOpen, selected }: {
  nickname: string;
  avatarUrl: string | null;
  /** 사진 휘장의 등급(그 페이지 패스포트). 아티스트·패스포트 없는 회원은 넘기지 않는다. */
  tier?: string | null;
  /** Beside the name on the first line, like the grade tag. */
  badge?: ReactNode;
  meta?: ReactNode;
  rank?: number | null;
  rankLabel?: string;
  score?: ReactNode;
  onOpen?: () => void;
  selected?: boolean;
}) {
  const body = <span className={styles.personBody}>
    {rank != null && <span className={styles.rank} aria-label={rankLabel}>{rank}</span>}
    {avatarUrl ? <MemberAvatar src={avatarUrl} size={40} className={styles.avatar} tier={publicAuthorTierSchema.safeParse(tier).data}/> : <span className={styles.avatar}><UserRound size={22} aria-hidden="true"/></span>}
    <span className={styles.identity}>{badge == null ? <strong>{nickname}</strong> : <span className={styles.nameLine}><strong>{nickname}</strong>{badge}</span>}{meta != null && <span className={styles.meta}>{meta}</span>}</span>
    {score != null && <strong className={styles.score}>{score}</strong>}
    {onOpen && score == null && <ChevronRight className={styles.chevron} size={18} aria-hidden="true"/>}
  </span>;
  return <li className={styles.item} data-selected={selected || undefined}>
    {onOpen ? <FanAction variant="text" className={styles.person} onClick={onOpen}>{body}</FanAction> : <div className={`${styles.person} ${styles.personStatic}`}>{body}</div>}
  </li>;
}
