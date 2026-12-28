"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { useByUsSession } from "@/components/byus-session-provider";
import { fanLoginHref } from "@/components/login-href";
import { FanAction, FanActionStatus } from "@/components/fan-ui/fan-action";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ThumbsUp } from "@/components/fan-ui/fan-icons";
import { RollingNumber } from "@/components/fan-ui/rolling-number";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import numberStyles from "@/components/fan-ui/fan-number.module.css";
import { subscribeFanActivityUpdates } from "@/components/fan-ui/fan-activity-updates";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { useContentMutation } from "@/features/content-safety/ui/use-content-mutation";
import { homeNoticeParticipationSchema } from "@/features/home/domain/home-notice-participation";
import { fanCommunitySchema } from "@/features/fanpage/domain/fan-community";
import { ReactionAction } from "@/features/reaction/ui/reaction-action";
import { useStickyBarClearance } from "@/components/fan-shell/use-sticky-bar-clearance";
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

const HEART = "M16 29 C6 21 2 15.5 2 10.5 C2 6.4 5.1 3.5 9 3.5 C12 3.5 14.4 5.1 16 7.6 C17.6 5.1 20 3.5 23 3.5 C26.9 3.5 30 6.4 30 10.5 C30 15.5 26 21 16 29 Z";

/** The heat of a like count. There is no goal: past 100 (the boiling point) the heart starts to steam, past 1,000 it steams hard, and the heart and mercury turn to the darker accent. */
export const heatTier = (degrees: number) => (degrees >= 1000 ? "boil" : degrees >= 100 ? "hot" : "warm");

/** Round 2's like is the donation count: one like = one degree and the count has no end. The mercury runs along an open tube (no cap, no goal label) and only ever
 * approaches 92% of it, `0.92 x degrees / (degrees + 300)`, so some open tube is always left ahead of it: no count looks full and none looks "done". */
export const mercuryRatio = (degrees: number) => (0.92 * Math.max(degrees, 0)) / (Math.max(degrees, 0) + 300);

/** A thermometer laid on its side: the heart is the bulb and is always full, the tube starts under the heart and runs out through the card's right edge, so a low
 * value still reads as a filled heart with the mercury just leaving it. The fill keeps its rounded end and moves by transform (see `.tubeFill`). */
function Thermometer({ degrees }: { degrees: number }) {
  return <div className={styles.thermometer} aria-hidden="true" data-wave-thermometer="" data-heat={heatTier(degrees)} style={{ "--wave-temperature": mercuryRatio(degrees) } as CSSProperties}>
    <span className={styles.tube}><span className={styles.tubeFill} /></span>
    <svg className={styles.bulb} viewBox="0 0 32 42" focusable="false" data-motion="">
      <g className={styles.steam}><path d="M9 11.5 C5.5 8.5 12.5 5.5 9 2" /><path d="M16 11.5 C12.5 8.5 19.5 5.5 16 2" /><path d="M23 11.5 C19.5 8.5 26.5 5.5 23 2" /></g>
      <path className={styles.bulbHeart} d={HEART} transform="translate(0 12)" />
    </svg>
  </div>;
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
  const failed = !current && participation.state.status === "error";
  const button = useRef<HTMLElement | null>(null);
  const [buttonVisible, setButtonVisible] = useState(true);
  const likeBarRef = useRef<HTMLDivElement>(null);
  useStickyBarClearance(likeBarRef);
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
      <div className={styles.likeBody} data-wave-like-count={current ? "ready" : participation.state.status}>
        <FanText role="item" aria-hidden="true">{t.thermometer}</FanText>
        {/* The meter keeps its place while the count loads and when it fails, so the card and its like button never move. Loading holds the number's own box
            under a skeleton; a failed read hides the meter (no made-up 0) and puts the message and retry on the same rows. */}
        <div className={styles.likeValue}>
          <div className={styles.likeMeter} data-hidden={failed || undefined} aria-hidden={failed || undefined}>
            <div className={styles.likeHead}>
              {current ? <span className={styles.srOnly}>{t.likes.replace("{0}", format(current.likeCount))}</span> : null}
              <span className={styles.degreesSlot}>
                <span className={`${numberStyles.number} ${numberStyles.xl} ${styles.degrees}`} data-placeholder={current ? undefined : ""} aria-hidden="true">
                  <RollingNumber value={current?.likeCount ?? 0} format={format} initialFromZero />
                  <span className={numberStyles.unit}>{t.degrees.replace("{0}", "")}</span>
                </span>
                {current || failed ? null : <FanSkeleton width="100%" height="100%" />}
              </span>
            </div>
            <Thermometer degrees={count ?? 0} />
          </div>
          {failed ? <div className={styles.likeFailed} role="alert">
            <FanText role="meta">{t.likeFailed}</FanText>
            <FanAction variant="text" onClick={participation.retry}>{t.retry}</FanAction>
          </div> : null}
        </div>
      </div>
      <div className={styles.likeAction} ref={node => { button.current = node; }}>{action("card")}</div>
      {mutation.error && <FanText role="meta" className={styles.likeError}>{mutation.error}</FanText>}
      <FanText role="body" className={styles.donation}>{t.sponsorLine}</FanText>
    </FanSurface>
    <div ref={likeBarRef} className={styles.likeBar} data-wave-like-bar="" data-hidden={buttonVisible || undefined}>{action("bar")}</div>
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
