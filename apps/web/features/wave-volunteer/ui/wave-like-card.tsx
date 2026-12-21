"use client";

import { useEffect, useRef, useState } from "react";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { useByUsSession } from "@/components/byus-session-provider";
import { fanLoginHref } from "@/components/login-href";
import { FanAction, FanActionStatus } from "@/components/fan-ui/fan-action";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ThumbsUp } from "@/components/fan-ui/fan-icons";
import { RollingNumber } from "@/components/fan-ui/rolling-number";
import numberStyles from "@/components/fan-ui/fan-number.module.css";
import { subscribeFanActivityUpdates } from "@/components/fan-ui/fan-activity-updates";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { useContentMutation } from "@/features/content-safety/ui/use-content-mutation";
import { homeNoticeParticipationSchema } from "@/features/home/domain/home-notice-participation";
import { fanCommunitySchema } from "@/features/fanpage/domain/fan-community";
import { ReactionAction } from "@/features/reaction/ui/reaction-action";
import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import type { AppLocale } from "@/i18n/locales";
import { meetingCopy } from "../meeting-copy";
import { WAVE_ROUND_TWO_NOTICE } from "../meetings";
import { useWaveStanding } from "./wave-meeting-parts";
import type { WaveRound } from "../domain";
import styles from "./wave-meeting.module.css";

const parseParticipation = (value: unknown) => homeNoticeParticipationSchema.parse(value);
const parseFans = (value: unknown) => fanCommunitySchema.parse(value);
type Participation = ReturnType<typeof parseParticipation>;

/** Round 2's like is the donation count: one like = one degree, the scale ends at 100. Past 100 the tube stays full and only the number keeps rising. */
const GOAL_DEGREES = 100;
const TUBE_TOP = 4, TUBE_HEIGHT = 112;

function Thermometer({ degrees }: { degrees: number }) {
  const filled = Math.round(TUBE_HEIGHT * Math.min(Math.max(degrees, 0), GOAL_DEGREES) / GOAL_DEGREES);
  return <svg className={styles.thermometer} viewBox="0 0 56 160" width="56" height="160" aria-hidden="true" focusable="false" data-wave-thermometer="">
    <rect className={styles.tubeTrack} x="20" y={TUBE_TOP} width="16" height={TUBE_HEIGHT + 8} rx="8" />
    <rect className={styles.tubeFill} x="22" y={TUBE_TOP + TUBE_HEIGHT - filled + 4} width="12" height={filled + 4} rx="6" />
    {Array.from({ length: 11 }, (_, index) => <line key={index} className={styles.tick} x1="42" x2={index % 5 === 0 ? "54" : "48"} y1={TUBE_TOP + 4 + (TUBE_HEIGHT * index) / 10} y2={TUBE_TOP + 4 + (TUBE_HEIGHT * index) / 10} />)}
    <path className={styles.bulb} d="M28 157 C 12 144 6 130 12 121 C 18 113 26 115 28 123 C 30 115 38 113 44 121 C 50 130 44 144 28 157 Z" />
  </svg>;
}

/** The like card of a meeting home. Round 2: the heart thermometer (like = donation) with the main like button. Round 1: the like count of the fan page with the
 * fan page's like. Guests read the number; the button signs them in. Round 2 also draws the bottom bar of 390 screens, which stays while the card's own button is off screen. */
export function WaveLikeCard(props: { round: WaveRound; locale: AppLocale; returnPath: string; /** Round 2: whether the like event still takes likes (until 1/25 ends). */ likeOpen?: boolean }) {
  const auth = useByUsAuth(), session = useByUsSession();
  const scope = `${props.round}:${props.locale}:${auth.ready}:${auth.authenticated}:${session.ownerId ?? auth.user?.id}:${session.generation}`;
  return props.round === 2 ? <RoundTwoLike key={scope} {...props} /> : <RoundOneLike key={scope} {...props} />;
}

function RoundTwoLike({ locale, returnPath, likeOpen = true }: { locale: AppLocale; returnPath: string; likeOpen?: boolean }) {
  const auth = useByUsAuth(), t = meetingCopy[locale === "ko" ? "ko" : "en"];
  const base = `/api/notices/${encodeURIComponent(WAVE_ROUND_TWO_NOTICE)}`;
  const participation = useCommunityResource(`${base}/participation`, parseParticipation, false);
  const mutation = useContentMutation(locale);
  const [saved, setSaved] = useState<{ base: unknown; state: Participation } | null>(null);
  const data = participation.state.status === "ready" ? participation.state.data : null;
  const current = saved?.base === data ? saved.state : data;
  const loginHref = fanLoginHref(locale, `${returnPath}${returnPath.includes("?") ? "&" : "?"}locale=${locale}`);
  const liked = current?.reaction === "like";
  const format = (count: number) => count.toLocaleString(locale);
  const count = current?.likeCount ?? null;
  const button = useRef<HTMLElement | null>(null);
  const [buttonVisible, setButtonVisible] = useState(true);
  useEffect(() => {
    const node = button.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setButtonVisible(entry.isIntersecting));
    observer.observe(node);
    return () => observer.disconnect();
  }, [current === null]);

  // One like is one degree of the donation, so a like cannot be taken back: once it is saved the button turns into the done mark and the request is never sent again.
  async function like() {
    if (!data || !current || liked || !likeOpen || mutation.busy) return;
    setSaved({ base: data, state: { ...current, reaction: "like", likeCount: current.likeCount + 1 } });
    const parsed = homeNoticeParticipationSchema.safeParse(await mutation.request(`${base}/reaction`, "PUT", { reaction: "like" }));
    setSaved(parsed.success ? { base: data, state: parsed.data } : null);
  }
  const guest = auth.ready && !auth.authenticated;
  const action = (placement: "card" | "bar") => {
    const common = { size: "lg" as const, fullWidth: true, variant: "primary" as const, leadingIcon: <FanIcon icon={ThumbsUp} size={20} /> };
    if (liked) return <FanActionStatus size="lg" leadingIcon={common.leadingIcon}>{placement === "card" ? t.liked : t.likesDone.replace("{0}", format(count ?? 0))}</FanActionStatus>;
    if (!likeOpen) return <FanActionStatus size="lg" leadingIcon={common.leadingIcon}>{t.likeClosed}</FanActionStatus>;
    const label = placement === "card" ? t.like : t.likes.replace("{0}", count === null ? "" : format(count)).trim();
    return guest
      ? <FanAction {...common} href={loginHref}>{label}</FanAction>
      : <FanAction {...common} disabled={!current || mutation.busy || !auth.ready} onClick={() => void like()}>{label}</FanAction>;
  };
  return <>
    <FanSurface className={styles.like} aria-label={t.thermometer} data-wave-like="">
      <div className={styles.likeBody}>
        <Thermometer degrees={count ?? 0} />
        <div className={styles.likeCount} data-wave-like-count={current ? "ready" : participation.state.status}>
          {current ? <>
            <span className={styles.srOnly}>{t.likes.replace("{0}", format(current.likeCount))}</span>
            <FanText role="item" aria-hidden="true">{t.thermometer}</FanText>
            <span className={`${numberStyles.number} ${numberStyles.xl} ${styles.degrees}`} aria-hidden="true">
              <RollingNumber value={current.likeCount} format={format} initialFromZero />
              <span className={numberStyles.unit}>{t.degrees.replace("{0}", "")}</span>
            </span>
            <FanText role="meta">{t.goal}</FanText>
          </> : participation.state.status === "error" ? <FanText role="meta">{t.likeFailed} <FanAction variant="text" onClick={participation.retry}>{t.retry}</FanAction></FanText> : null}
        </div>
      </div>
      <div className={styles.likeAction} ref={node => { button.current = node; }}>{action("card")}</div>
      {mutation.error && <FanText role="meta" className={styles.likeError}>{mutation.error}</FanText>}
      <FanText role="body" className={styles.donation}>{t.sponsorLine}</FanText>
    </FanSurface>
    <div className={styles.likeBar} data-wave-like-bar="" data-hidden={buttonVisible || undefined}>{action("bar")}</div>
  </>;
}

/** Round 1 has no donation: the card shows how many people liked the fan page and takes the same like as the fan page header. */
function RoundOneLike({ locale }: { locale: AppLocale }) {
  const t = meetingCopy[locale === "ko" ? "ko" : "en"], session = useByUsSession();
  const fans = useCommunityResource(`/api/celebrities/${WAVE_FANPAGE_SLUG}/fans?locale=${locale === "ko" ? "ko" : "en"}`, parseFans);
  const retry = fans.retry;
  useEffect(() => subscribeFanActivityUpdates(session.ownerId ?? undefined, () => { retry(); }), [retry, session.ownerId]);
  const count = fans.state.status === "ready" ? fans.state.data.likeCount : null;
  const returnPath = `/${WAVE_FANPAGE_SLUG}?round=1&locale=${locale}`;
  // The like itself is for checked-in participants; a signed-in reader who has not checked in is sent to the check-in instead of seeing a failed read.
  const visitor = useWaveStanding() === "visitor";
  const checkInHref = `/connect/kyaa-wave/participate?${new URLSearchParams({ locale, returnTo: returnPath })}`;
  return <FanSurface className={styles.like} aria-label={t.roundOneLikes} data-wave-like="">
    <div className={styles.likeCount} data-wave-like-count={count === null ? fans.state.status : "ready"}>
      <FanText role="item">{t.roundOneLikes}</FanText>
      {count !== null ? <span className={`${numberStyles.number} ${numberStyles.xl}`}><RollingNumber value={count} format={value => value.toLocaleString(locale)} initialFromZero /></span> : null}
    </div>
    <div className={styles.likeAction}>{visitor
      ? <FanAction fullWidth variant="primary" href={checkInHref} leadingIcon={<FanIcon icon={ThumbsUp} size={20} />}>{t.like}</FanAction>
      : <ReactionAction slug={WAVE_FANPAGE_SLUG} locale={locale} variant="meeting" sourcePath={returnPath} />}</div>
  </FanSurface>;
}
