"use client";
import { Heart } from "lucide-react";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { useRef, useState, type ReactNode } from "react";
import { celebrateReward } from "@/components/fan-ui/reward-celebration";
import cornerStyles from "@/components/fan-ui/earn-corner.module.css";
import { EarnBadge } from "@/features/dukjil/ui/earn-badge";
import { useContentMutation } from "@/features/content-safety/ui/use-content-mutation";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import type { AppLocale } from "@/i18n/locales";
import { registrationReward, registrationRewardSkip } from "../domain/registration-reward";
import styles from "./comment-like.module.css";

export type CommentReaction = { emoji: "❤" | "👏" | "✨"; count: number; selected: boolean };
const HEART = "❤";

/** 댓글 하트. 기존 PUT /api/post-comments/{id}/reaction 에 연결하고 실패하면 되돌린다. */
export function CommentLike({ commentId, locale, reactions, loginHref, reward, onEarnClosed }: { commentId: string; locale: AppLocale; reactions: readonly CommentReaction[]; /** Signed-out readers see the count and go to login. */ loginHref?: Route; /** Mileage the first heart on this comment pays; no badge once the heart is on or when this is undefined (one's own comment). */ reward?: number;
  /** The server said no comment heart on this post pays now (today's limit reached, or no passport for this page). */ onEarnClosed?: () => void }) {
  const mutation = useContentMutation(locale), copy = contentCopy(locale);
  const initial = reactions.find(item => item.emoji === HEART);
  const [state, setState] = useState({ selected: initial?.selected ?? false, count: initial?.count ?? 0 });
  // Once a heart got the server's answer, this comment pays no more (paid, or refused): the badge does not come back on cancel.
  const [earnOpen, setEarnOpen] = useState(true), button = useRef<HTMLButtonElement>(null);
  async function toggle() {
    const previous = state, selected = !previous.selected;
    setState({ selected, count: Math.max(0, previous.count + (selected ? 1 : -1)) });
    const value = await mutation.request(`/api/post-comments/${commentId}/reaction`, "PUT", { emoji: selected ? HEART : null }) as { reactions?: CommentReaction[] } | null;
    if (!value) { setState(previous); return; }
    const saved = value.reactions?.find(item => item.emoji === HEART);
    setState({ selected: saved?.selected ?? selected, count: saved?.count ?? (selected ? previous.count + 1 : Math.max(0, previous.count - 1)) });
    if (!selected || reward === undefined) return;
    setEarnOpen(false);
    // Only what the server paid is celebrated; celebrateReward also tells the header to read the balance again.
    const paid = registrationReward(value);
    if (paid) celebrateReward({ locale, points: paid.points, stamps: paid.stamps, anchor: button.current });
    else if (registrationRewardSkip(value) === "daily_limit" || registrationRewardSkip(value) === "passport_required") onEarnClosed?.();
  }
  // The wrapper stays when the heart turns on (only the badge goes), so the button is not rebuilt under the finger and keeps focus.
  const earn = (node: ReactNode) => reward === undefined ? node : <span className={cornerStyles.host}>{node}{earnOpen && !state.selected && <EarnBadge variant="corner" locale={locale} points={reward} />}</span>;
  if (loginHref) return earn(<Link className={styles.like} href={loginHref} aria-label={copy.like}><Heart size={16} aria-hidden="true" /><span>{state.count > 0 ? state.count : ""}</span></Link>);
  return <>
    {earn(<button ref={button} type="button" className={styles.like} aria-pressed={state.selected} aria-label={copy.like} disabled={mutation.busy} onClick={() => void toggle()}>
      <Heart size={16} aria-hidden="true" fill={state.selected ? "currentColor" : "none"} /><span>{state.count > 0 ? state.count : ""}</span>
    </button>)}
    {mutation.error && <span role="alert" className={styles.error}>{mutation.error}</span>}
  </>;
}
