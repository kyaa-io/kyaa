"use client";

import { messages as localizedMessages } from "@/i18n/catalogs/features__rewards__ui__fan-stage-tooltip";
import { translate } from "@/i18n/messages";
import type { AppLocale } from "@/i18n/locales";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { fanStageNextText } from "./fan-stage-next";
import { levelLabel } from "@/features/passport/domain/passport-read-model";
import { fanStageLabel, type FanStageProgress } from "../domain/fan-stage";
import type { FanTier } from "../domain/reward-policy";
import { FanTierBadge } from "./fan-tier-badge";
import styles from "./fan-stage-tooltip.module.css";

export type FanStageTooltipProps = {
  celebrityName: string;
  tier: FanTier;
  points: number;
  stageProgress?: FanStageProgress | null;
  locale: AppLocale;
  variant?: "floating" | "inline" | "compact";
  className?: string;
};

type Position = { left: number; top: number; side: "above" | "below" };

const VIEWPORT_GUTTER = 12;
const TOOLTIP_GAP = 10;

function joinClassNames(...values: Array<string | undefined | false>) {
  return values.filter(Boolean).join(" ");
}

export function FanStageTooltip({
  celebrityName,
  tier,
  points,
  stageProgress = null,
  locale,
  variant = "floating",
  className,
}: FanStageTooltipProps) {
  const ko = locale === "ko";
  const tooltipId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const pinnedRef = useRef(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<Position | null>(null);
  const currentStage = stageProgress ? fanStageLabel(locale, stageProgress.current) : levelLabel(locale, tier);
  const numberLocale = locale;
  const pointText = `${points.toLocaleString(numberLocale)}${locale === "ko" ? "점" : translate(locale, localizedMessages.m4a7f9877b120, " points")}`;

  const nextText = stageProgress ? fanStageNextText(locale, stageProgress) : null;
  // No next text is not "top stage": the server may still count the retired heart unit, and then nothing is said.
  const topStage = Boolean(stageProgress && !stageProgress.next);
  const stageSentence = nextText ?? (topStage ? locale === "ko" ? "최고 단계 도달" : translate(locale, localizedMessages.m31dac39631a1, "Top stage reached") : null);
  const summary = stageProgress
    ? `${celebrityName} · ${currentStage}. ${locale === "ko" ? "현재" : translate(locale, localizedMessages.m4e8de5c8493c, "Current")} ${pointText}.${stageSentence ? ` ${stageSentence}` : ""}`
    : `${celebrityName} · ${currentStage}. ${locale === "ko" ? "현재" : translate(locale, localizedMessages.m4e8de5c8493c, "Current")} ${pointText}`;

  const cancelScheduledClose = useCallback(() => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = null;
  }, []);
  const close = useCallback(() => {
    cancelScheduledClose();
    pinnedRef.current = false;
    setOpen(false);
  }, [cancelScheduledClose]);
  const scheduleClose = () => {
    cancelScheduledClose();
    closeTimerRef.current = setTimeout(() => {
      if (!pinnedRef.current) setOpen(false);
    }, 80);
  };

  useEffect(() => {
    setMounted(true);
    return cancelScheduledClose;
  }, [cancelScheduledClose]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (!rootRef.current?.contains(event.target) && !tooltipRef.current?.contains(event.target)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, close]);

  useLayoutEffect(() => {
    if (!open || !mounted) {
      setPosition(null);
      return;
    }
    const place = () => {
      const trigger = triggerRef.current?.getBoundingClientRect();
      const tooltip = tooltipRef.current?.getBoundingClientRect();
      if (!trigger || !tooltip) return;
      const fitsAbove = trigger.top - TOOLTIP_GAP - tooltip.height >= VIEWPORT_GUTTER;
      const side = fitsAbove ? "above" : "below";
      const idealTop = side === "above" ? trigger.top - tooltip.height - TOOLTIP_GAP : trigger.bottom + TOOLTIP_GAP;
      const maxLeft = Math.max(VIEWPORT_GUTTER, window.innerWidth - tooltip.width - VIEWPORT_GUTTER);
      const maxTop = Math.max(VIEWPORT_GUTTER, window.innerHeight - tooltip.height - VIEWPORT_GUTTER);
      setPosition({
        left: Math.min(maxLeft, Math.max(VIEWPORT_GUTTER, trigger.left + trigger.width / 2 - tooltip.width / 2)),
        top: Math.min(maxTop, Math.max(VIEWPORT_GUTTER, idealTop)),
        side,
      });
    };
    const onResize = () => {
      // Home has separate responsive placements; dismiss the now-hidden trigger.
      if (!triggerRef.current?.getClientRects().length) {
        close();
        return;
      }
      place();
    };
    place();
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", place, true);
    };
  }, [mounted, open, summary, close]);

  const trigger = <button
    ref={triggerRef}
    type="button"
    className={joinClassNames(styles.trigger, variant === "floating" ? styles.floatingTrigger : variant === "compact" ? styles.compactTrigger : styles.inlineTrigger)}
    aria-label={summary}
    aria-expanded={open}
    aria-controls={tooltipId}
    aria-describedby={open ? tooltipId : undefined}
    onPointerEnter={(event) => {
      if (event.pointerType === "mouse") {
        cancelScheduledClose();
        setOpen(true);
      }
    }}
    onPointerLeave={(event) => { if (event.pointerType === "mouse") scheduleClose(); }}
    onFocus={() => setOpen(true)}
    onBlur={(event) => {
      const next = event.relatedTarget;
      if (next instanceof Node && (rootRef.current?.contains(next) || tooltipRef.current?.contains(next))) return;
      if (!pinnedRef.current) setOpen(false);
    }}
    onClick={() => {
      pinnedRef.current = !pinnedRef.current;
      setOpen(pinnedRef.current);
    }}
  >
    {variant === "floating" && stageProgress ? <svg className={styles.progressRing} viewBox="0 0 36 36" aria-hidden="true">
      <circle className={styles.progressTrack} cx="18" cy="18" r="16" pathLength="100" />
      <circle className={styles.progressValue} cx="18" cy="18" r="16" pathLength="100" strokeDasharray={`${stageProgress.progressPercent} 100`} />
    </svg> : null}
    <FanTierBadge
      className={styles.badge}
      tier={tier}
      stageKey={stageProgress?.current.key}
      locale={locale}
      size={variant === "compact" ? 24 : variant === "floating" ? 28 : 40}
    />
    {variant === "compact" ? <span className={styles.compactLabel}>{currentStage}</span> : null}
    {variant === "inline" ? <span className={styles.inlineCopy}><strong>{currentStage}</strong><small>LEVEL</small></span> : null}
  </button>;

  const tooltip = open && mounted ? createPortal(<div
    ref={tooltipRef}
    id={tooltipId}
    role="tooltip"
    className={styles.tooltip}
    data-side={position?.side}
    style={position ? { left: position.left, top: position.top } : undefined}
    onPointerEnter={(event) => { if (event.pointerType === "mouse") cancelScheduledClose(); }}
    onPointerLeave={(event) => { if (event.pointerType === "mouse") scheduleClose(); }}
  >
    <div className={styles.identity}><strong>{celebrityName}</strong><span aria-hidden="true">·</span><strong>{currentStage}</strong></div>
    <div className={styles.detail}><span>{locale === "ko" ? "현재 점수" : translate(locale, localizedMessages.mc0c42bba1461, "Current points")}</span><strong>{pointText}</strong></div>
    {nextText || topStage ? nextText ? <div className={styles.detail}><span>{locale === "ko" ? "다음 단계" : translate(locale, localizedMessages.m8be1f7227bc4, "Next stage")}</span><strong>{nextText}</strong></div> : <div className={styles.reached}>{locale === "ko" ? "최고 단계에 도달했어요" : translate(locale, localizedMessages.m71ff5792a413, "Top stage reached")}</div> : null}
  </div>, document.body) : null;

  return <span ref={rootRef} className={joinClassNames(styles.root, variant === "inline" && styles.inlineRoot, className)}>{trigger}{tooltip}</span>;
}
