"use client";

import type { RaffleList } from "@/features/benefit/domain/raffle";
import type { AppLocale } from "@/i18n/locales";
import { messages as localizedMessages } from "@/i18n/catalogs/components__live-hero-carousel";
import { additionalLocales, translate, mongolianOrEnglish } from "@/i18n/messages";
import useEmblaCarousel from "embla-carousel-react";
import type { CSSProperties, ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveEventResponse } from "../features/live/domain/live-event";
import type { ContentLocale, PublishedCelebrity } from "../server/content/content-domain";
import { ChevronLeft, ChevronRight } from "./icons";
import styles from "./guest-home.module.css";
import { ElinaGuideCard } from "./home-entry-cards/home-entry-cards";
import { formatDetailedLiveCountdown, type LiveStartEvent } from "@/features/live/domain/live-time-display";
import { useLiveStartClock } from "@/features/live/ui/use-live-start-clock";
import timeStyles from "@/features/live/ui/live-time-indicator.module.css";

import type { HomeBanner } from "../features/home/domain/home-banner";
import { ManagedHomeBanner } from "./home-entry-cards/managed-home-banner";
import { FIRST_STEPS_BANNER_ID } from "../features/home/domain/first-steps-home-banner";
import { FirstStepsHomeBanner } from "../features/onboarding/ui/first-steps-home-banner";

const AUTOPLAY_INTERVAL_MS = 6_000;
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

// Autoplay waits for the first screen (at most 20s): a slide that slides in while its picture is still downloading
// paints in view and becomes a later, larger LCP (dev 390 Slow 4G: 8.8s → 23.5s).
function documentLoaded() {
  return typeof document !== "undefined" && document.readyState === "complete";
}

// A load that never comes (a hanging request) must not stop autoplay for good.
const FIRST_SCREEN_WAIT_LIMIT_MS = 20_000;

function whenFirstScreenSettled(onSettled: () => void) {
  let idle: number | undefined;
  let timer: number | undefined;
  let done = false;
  const settle = () => {
    if (done) return;
    done = true;
    stop();
    onSettled();
  };
  const schedule = () => {
    if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(settle, { timeout: 2_000 });
    else timer = window.setTimeout(settle, 0);
  };
  const limit = window.setTimeout(settle, FIRST_SCREEN_WAIT_LIMIT_MS);
  const stop = () => {
    window.removeEventListener("load", schedule);
    window.clearTimeout(limit);
    if (idle !== undefined) window.cancelIdleCallback?.(idle);
    if (timer !== undefined) window.clearTimeout(timer);
  };
  if (documentLoaded()) schedule();
  else window.addEventListener("load", schedule, { once: true });
  return stop;
}

function pendingImages(slide: Element | null | undefined) {
  return slide ? [...slide.querySelectorAll("img")].filter((image) => !image.closest("[data-hero-backdrop]") && !image.complete) : [];
}

// A fully clipped next slide (1440, no peek) never starts its lazy picture, so autoplay would sit out the fallback.
// Asked only after the first screen, so the download cannot compete with the LCP picture.
function fetchAhead(slide: Element | null | undefined) {
  for (const image of pendingImages(slide)) if (image.getAttribute("loading") === "lazy") image.setAttribute("loading", "eager");
}

export const carouselCopy = {
  ko: {
    label: "홈 배너",
    previous: "이전 배너",
    next: "다음 배너",
    position: (index: number, total: number) => `${index} / ${total}`,
  },
  // Built once and then kept: `t` sits in the dependency lists of `goTo` and the auto-advance effect, so a new object per render would rebuild them every render.
  get mn() {
    const mongolian = mongolianOrEnglish(this.en, (translationLocale) => ({
      label: localizedMessages.md9901b1ddbd2[translationLocale],
      previous: localizedMessages.mdab6c9431b74[translationLocale],
      next: localizedMessages.m679b450a65d7[translationLocale],
      position: (index: number, total: number) => translate(translationLocale, localizedMessages.me955757b0bb0, "{0} of {1}", [index, total]),
    }));
    Object.defineProperty(this, "mn", { value: mongolian });
    return mongolian;
  },
  en: {
    label: "Home banners",
    previous: "Previous banner",
    next: "Next banner",
    position: (index: number, total: number) => `${index} of ${total}`,
  },

  ...additionalLocales((translationLocale) => ({
    label: localizedMessages.md9901b1ddbd2[translationLocale],
    previous: localizedMessages.mdab6c9431b74[translationLocale],
    next: localizedMessages.m679b450a65d7[translationLocale],
    position: (index: number, total: number) => translate(translationLocale, localizedMessages.me955757b0bb0, "{0} of {1}", [index, total]),
  }))
} as const;

export function formatLiveCountdown(startsAt: string, now: number, locale: AppLocale = "ko") {
  return formatDetailedLiveCountdown(startsAt, now, locale);
}

export function formatHeroLiveTitle(celebrityName: string) {
  return `${celebrityName} LIVE`;
}

export function LiveCountdown({
  id,
  effectiveStatus,
  startsAt,
  active,
  locale = "ko",
  onStartReached,
}: {
  id?: string;
  effectiveStatus: LiveEventResponse["live"]["effectiveStatus"];
  startsAt: string;
  active: boolean;
  locale?: AppLocale;
  onStartReached?: (event: LiveStartEvent) => void;
}) {
  const { now, visible } = useLiveStartClock({ id, effectiveStatus, startsAt }, { active, precision: "second", onStartReached });
  const shouldPulse = active && visible && effectiveStatus === "scheduled" && now !== null && Date.parse(startsAt) > now;

  const value = effectiveStatus === "live"
    ? "LIVE NOW"
    : now === null
      ? "--:--:--"
      : formatLiveCountdown(startsAt, now, locale);

  return <span className={timeStyles.emphasis} data-tone="on-image" data-status={effectiveStatus} data-pulse={shouldPulse ? "true" : "false"} aria-live="off">
    {effectiveStatus === "scheduled" ? <span className={timeStyles.dot} aria-hidden="true" /> : null}
    {value}
  </span>;
}

export function LiveHeroCarousel({
  homeBanners,
  liveEventBannerIds,
  locale,
  elina,
  elinaRaffles,
  elinaGuide,
  renderBanner,
  compact = false,
  autoAdvance = false,
}: {
  renderBanner?: (banner: HomeBanner) => ReactNode;
  compact?: boolean;
  // The home hero stays on its slide until the visitor moves it (report 201259); the banner below the ranking still rotates.
  autoAdvance?: boolean;
  elinaGuide?: ReactNode;
  elinaRaffles?: RaffleList["raffles"];
  elina?: PublishedCelebrity;
  liveEventBannerIds?: readonly string[];
  homeBanners: readonly HomeBanner[];
  locale: AppLocale;
}) {
  const t = carouselCopy[locale];
  const slides = elinaGuide === null ? [...homeBanners] : [...homeBanners, null];
  const total = slides.length;
  const hasControls = total > 1;
  const rootRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const [firstScreenSettled, setFirstScreenSettled] = useState(documentLoaded);
  const [activeIndex, setActiveIndex] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [pointerActive, setPointerActive] = useState(false);
  const [inView, setInView] = useState(false);
  const [documentVisible, setDocumentVisible] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [timerRevision, setTimerRevision] = useState(0);
  const [announcement, setAnnouncement] = useState("");
  const [viewportRef, emblaApi] = useEmblaCarousel({
    loop: hasControls,
    duration: 24,
    watchDrag: hasControls && !reducedMotion,
  });

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(max-width: 767px)");
    const sync = () => setMobile(media.matches);
    sync(); media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(REDUCED_MOTION_QUERY);
    const syncPreference = () => setReducedMotion(media.matches);
    syncPreference();
    media.addEventListener("change", syncPreference);
    return () => media.removeEventListener("change", syncPreference);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let visible = typeof IntersectionObserver === "undefined";
    const syncVisibility = () => {
      setInView(visible);
      setDocumentVisible(!document.hidden);
      root.dataset.motionVisible = String(visible && !document.hidden);
    };
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncVisibility();
    });
    observer?.observe(root);
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    const releasePointer = () => setPointerActive(false);
    window.addEventListener("pointerup", releasePointer);
    window.addEventListener("pointercancel", releasePointer);
    return () => {
      observer?.disconnect();
      document.removeEventListener("visibilitychange", syncVisibility);
      window.removeEventListener("pointerup", releasePointer);
      window.removeEventListener("pointercancel", releasePointer);
    };
  }, []);

  useEffect(() => {
    if (compact) return;
    const restoreFirstSlide = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      emblaApi?.scrollTo(0, true);
      setActiveIndex(0);
      setTimerRevision(revision => revision + 1);
    };
    window.addEventListener("pageshow", restoreFirstSlide);
    return () => window.removeEventListener("pageshow", restoreFirstSlide);
  }, [compact, emblaApi]);

  useEffect(() => {
    if (firstScreenSettled) return;
    return whenFirstScreenSettled(() => setFirstScreenSettled(true));
  }, [firstScreenSettled]);

  useEffect(() => {
    if (!emblaApi) return;
    const syncActiveIndex = () => setActiveIndex(emblaApi.selectedScrollSnap());
    syncActiveIndex();
    emblaApi.on("select", syncActiveIndex);
    emblaApi.on("reInit", syncActiveIndex);
    return () => {
      emblaApi.off("select", syncActiveIndex);
      emblaApi.off("reInit", syncActiveIndex);
    };
  }, [emblaApi]);

  useEffect(() => {
    if (activeIndex < total) return;
    emblaApi?.scrollTo(0, true);
    setActiveIndex(0);
  }, [activeIndex, emblaApi, total]);

  const goTo = useCallback((index: number, manual: boolean) => {
    if (total < 1) return;
    const nextIndex = (index + total) % total;
    if (emblaApi) emblaApi.scrollTo(nextIndex, reducedMotion);
    else setActiveIndex(nextIndex);
    if (manual) {
      setUserPaused(true);
      setFirstScreenSettled(true);
      setTimerRevision((value) => value + 1);
      setAnnouncement(t.position(nextIndex + 1, total));
    }
  }, [emblaApi, reducedMotion, t, total]);

  const visible = inView && documentVisible;
  const motionPaused = mobile || userPaused || hovered || focusWithin || pointerActive || !visible || reducedMotion;

  useEffect(() => {
    if (total <= 1 || !firstScreenSettled || (autoAdvance ? motionPaused : mobile)) return;
    const next = (activeIndex + 1) % total;
    fetchAhead(trackRef.current?.children[next]);
    if (!autoAdvance) return;
    let waiting: HTMLImageElement[] = [];
    let fallback: number | undefined;
    const advance = () => goTo(next, false);
    const settle = () => {
      if (waiting.some((image) => !image.complete)) return;
      stopWaiting();
      advance();
    };
    const stopWaiting = () => {
      for (const image of waiting) {
        image.removeEventListener("load", settle);
        image.removeEventListener("error", settle);
      }
      waiting = [];
      if (fallback !== undefined) window.clearTimeout(fallback);
    };
    const timer = window.setTimeout(() => {
      // Move only onto a slide whose picture is ready, so it never finishes painting in view.
      waiting = pendingImages(trackRef.current?.children[next]);
      if (waiting.length === 0) return advance();
      for (const image of waiting) {
        image.addEventListener("load", settle);
        image.addEventListener("error", settle);
      }
      fallback = window.setTimeout(() => { stopWaiting(); advance(); }, AUTOPLAY_INTERVAL_MS);
    }, AUTOPLAY_INTERVAL_MS);
    return () => {
      window.clearTimeout(timer);
      stopWaiting();
    };
  }, [activeIndex, autoAdvance, goTo, mobile, motionPaused, firstScreenSettled, timerRevision, total]);

  return (
    <div
      className={styles.heroCarousel}
      ref={rootRef}
      role="region"
      aria-roledescription="carousel"
      aria-label={t.label}
      data-reduced-motion={reducedMotion ? "true" : "false"}
      data-shine-paused={motionPaused ? "true" : "false"}
      data-has-controls={hasControls ? "true" : "false"}
      data-compact={compact || undefined}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={(event) => {
        if (!rootRef.current?.contains(event.relatedTarget as Node | null)) {
          setFocusWithin(false);
        }
      }}
      onPointerDown={() => setPointerActive(true)}
      onPointerUp={() => setPointerActive(false)}
      onPointerCancel={() => setPointerActive(false)}
    >
      <div className={styles.heroViewport} ref={viewportRef}>
        <div className={styles.heroTrack} ref={trackRef}>
          {slides.map((banner, index) => (
            <article className={`${styles.heroCard} ${banner ? "" : styles.campaignHeroCard}`} key={banner?.id ?? "elina-guide"}
              aria-hidden={index !== activeIndex} aria-roledescription="slide"
              aria-label={t.position(index + 1, total)} inert={index !== activeIndex}
              data-active={index === activeIndex ? "true" : "false"}>
              {banner ? renderBanner ? renderBanner(banner) : banner.id === FIRST_STEPS_BANNER_ID ? <FirstStepsHomeBanner banner={banner} locale={locale} priority={index === 0} /> : <ManagedHomeBanner liveEvent={liveEventBannerIds?.includes(banner.id)} banner={banner} locale={locale} priority={index === 0} />
                : elinaGuide !== undefined ? elinaGuide : <ElinaGuideCard locale={locale} elina={elina} raffles={elinaRaffles} hero priority={index === 0} />}
            </article>
          ))}
        </div>
        <span className={styles.heroShine} aria-hidden="true" />
      </div>

      <span className={`${styles.carouselPill} ${styles.carouselCounter}`} aria-hidden="true">{String(activeIndex + 1).padStart(2, "0")} | {String(total).padStart(2, "0")}</span>
      {hasControls ? (
        <div className={styles.carouselControls}>
          <button className={styles.carouselPrevious} type="button" aria-label={t.previous} onClick={() => goTo(activeIndex - 1, true)}>
            <ChevronLeft />
          </button>
          <div className={styles.carouselProgress} aria-hidden="true">
            <span style={{ "--progress-width": `${100 / total}%`, "--progress-offset": `${activeIndex * 100}%` } as CSSProperties} />
          </div>
          <button className={styles.carouselNext} type="button" aria-label={t.next} onClick={() => goTo(activeIndex + 1, true)}>
            <ChevronRight />
          </button>
        </div>
      ) : null}
      <p className={styles.carouselAnnouncement} aria-live="polite" aria-atomic="true">{announcement}</p>
    </div>
  );
}
