"use client";
import { useState } from "react";
import type { Route } from "next";
import { z } from "zod";
import { FanAction } from "@/components/fan-ui/fan-action";
import { ReactionCount, ReactionIcon } from "@/components/fan-ui/reaction-count";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { celebrateReward } from "@/components/fan-ui/reward-celebration";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { useContentMutation } from "@/features/content-safety/ui/use-content-mutation";
import { registrationReward } from "@/features/fan-posts/domain/registration-reward";
import { dailyCopy } from "@/i18n/catalogs/features__daily";
import type { AppLocale } from "@/i18n/locales";
import type { DailyPost } from "../domain/daily";
import styles from "./daily.module.css";

const answerSchema = z.object({ reaction: z.enum(["like", "dislike"]).nullable(), likeCount: z.number().int().nonnegative() });

/** The like of one card: the same write as the post page. A visitor goes to sign in and comes back to this list. */
export function DailyHeart({ post, locale, returnTo }: { post: DailyPost; locale: AppLocale; returnTo: string }) {
  const auth = useByUsAuth(), mutation = useContentMutation(locale);
  const [local, setLocal] = useState<{ liked: boolean; count: number } | null>(null);
  const { liked, count } = local ?? { liked: post.viewerLiked, count: post.likeCount };
  const label = dailyCopy(locale)("likes", count);
  const inside = <span className={styles.heartInside}><ReactionIcon kind="like" size={20} pressed={liked} /><ReactionCount value={count} locale={locale} responsive /></span>;
  if (auth.ready && !auth.authenticated) return <Link className={styles.heart} href={`/login?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}` as Route} aria-label={label}>{inside}</Link>;
  async function toggle() {
    const before = { liked, count };
    setLocal({ liked: !liked, count: count + (liked ? -1 : 1) });
    const result = await mutation.request(`/api/celebrities/${post.celebritySlug}/notices/${post.slug}/reaction?locale=${locale}`, "PUT", { reaction: liked ? "none" : "like" });
    const parsed = answerSchema.safeParse(result), reward = registrationReward(result);
    setLocal(parsed.success ? { liked: parsed.data.reaction === "like", count: parsed.data.likeCount } : before);
    if (reward) celebrateReward({ locale, ...reward });
  }
  return <FanAction variant="text" className={styles.heart} ariaLabel={label} aria-pressed={liked} disabled={!auth.ready || mutation.busy} onClick={() => void toggle()}>{inside}</FanAction>;
}
