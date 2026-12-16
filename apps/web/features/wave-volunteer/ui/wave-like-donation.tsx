"use client";

import { useState } from "react";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { useByUsSession } from "@/components/byus-session-provider";
import { fanLoginHref } from "@/components/login-href";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ThumbsUp } from "@/components/fan-ui/fan-icons";
import { RollingNumber } from "@/components/fan-ui/rolling-number";
import numberStyles from "@/components/fan-ui/fan-number.module.css";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { useContentMutation } from "@/features/content-safety/ui/use-content-mutation";
import { homeNoticeParticipationSchema } from "@/features/home/domain/home-notice-participation";
import detailStyles from "@/features/fan-posts/ui/post-detail.module.css";
import type { AppLocale } from "@/i18n/locales";
import { volunteerCopy } from "../copy";
import styles from "./wave-volunteer.module.css";

const parseParticipation = (value: unknown) => homeNoticeParticipationSchema.parse(value);
type Participation = ReturnType<typeof parseParticipation>;

/** The round-2 event like (the round-2 home notice's like, one per member): the running count in large numbers, the like button
 * and the donation line. Comments and sharing stay in `HomeNoticeParticipation` below with `reactions={false}`. Guests read the
 * count; the button signs them in. The button keeps the like look of posts (`reactionLike`) so the form's 신청하기 stays the one primary action. */
export function WaveLikeDonation(props: { slug: string; locale: AppLocale; returnPath: string }) {
  const auth = useByUsAuth(), session = useByUsSession();
  const scope = `${props.slug}:${props.locale}:${auth.ready}:${auth.authenticated}:${session.ownerId ?? auth.user?.id}:${session.generation}`;
  return <LikeDonation key={scope} {...props} />;
}

function LikeDonation({ slug, locale, returnPath }: { slug: string; locale: AppLocale; returnPath: string }) {
  const auth = useByUsAuth(), t = volunteerCopy[locale === "ko" ? "ko" : "en"];
  const base = `/api/notices/${encodeURIComponent(slug)}`;
  const participation = useCommunityResource(`${base}/participation`, parseParticipation, false);
  const mutation = useContentMutation(locale);
  const [saved, setSaved] = useState<{ base: unknown; state: Participation } | null>(null);
  const data = participation.state.status === "ready" ? participation.state.data : null;
  const current = saved?.base === data ? saved.state : data;
  const loginHref = fanLoginHref(locale, `${returnPath}${returnPath.includes("?") ? "&" : "?"}locale=${locale}`);
  const liked = current?.reaction === "like";
  const format = (count: number) => count.toLocaleString(locale);

  async function toggle() {
    if (!data || !current || mutation.busy) return;
    const next = liked ? "none" : "like";
    setSaved({ base: data, state: { ...current, reaction: liked ? null : "like", likeCount: Math.max(0, current.likeCount + (liked ? -1 : 1)) } });
    const parsed = homeNoticeParticipationSchema.safeParse(await mutation.request(`${base}/reaction`, "PUT", { reaction: next }));
    setSaved(parsed.success ? { base: data, state: parsed.data } : null);
  }

  return <FanSurface className={styles.like} aria-label={t.likes} data-wave-like="">
    <div className={styles.likeCount} data-wave-like-count={current ? "ready" : participation.state.status}>
      {current ? <>
        <span className={styles.srOnly}>{t.likeCount.replace("{0}", format(current.likeCount))}</span>
        <FanText role="item" aria-hidden="true">{t.likes}</FanText>
        <span className={`${numberStyles.number} ${numberStyles.xl}`} aria-hidden="true"><RollingNumber value={current.likeCount} format={format} initialFromZero /></span>
      </> : participation.state.status === "error" ? <FanText role="meta">{t.likeFailed} <FanAction variant="text" onClick={participation.retry}>{t.retry}</FanAction></FanText> : null}
    </div>
    {auth.ready && !auth.authenticated
      ? <FanAction href={loginHref} variant="neutral" className={detailStyles.reactionLike} leadingIcon={<FanIcon icon={ThumbsUp} size={18} />}>{t.like}</FanAction>
      : <FanAction variant="neutral" className={detailStyles.reactionLike} aria-pressed={liked} disabled={!current || mutation.busy || !auth.ready} onClick={() => void toggle()} leadingIcon={<FanIcon icon={ThumbsUp} size={18} />}>{t.like}</FanAction>}
    {mutation.error && <FanText role="meta" className={styles.likeError}>{mutation.error}</FanText>}
    <FanText role="body" className={styles.donation}>{t.donation}</FanText>
  </FanSurface>;
}
