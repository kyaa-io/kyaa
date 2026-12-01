"use client";

import { FanAction } from "@/components/fan-ui/fan-action";
import { usePageLocale } from "@/components/locale-provider";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { readGa4MeasurementId } from "../domain/ga4";
import {
  analyticsConsentText,
  onAnalyticsConsentChange,
  onAnalyticsConsentOpen,
  readAnalyticsConsent,
  setAnalyticsConsentAvailable,
  writeAnalyticsConsent,
  type AnalyticsConsent,
} from "./analytics-consent";
import { ga4Active, sendGa4PageView, startGa4, stopGa4 } from "./ga4-client";
import styles from "./google-analytics.module.css";

const staffPath = /^\/(?:admin|operator)(?:\/|$)/;

/**
 * GA4 for the stream configured on this deployment (GA4_MEASUREMENT_ID at runtime). Without an ID nothing renders and
 * nothing loads. With one, gtag.js loads only after the visitor allows it; until then, or after a refusal, no request
 * goes to Google. One page_view per screen: the first by the Google tag as it starts, later ones by hand.
 */
export function GoogleAnalytics({ measurementId }: { measurementId: string }) {
  const id = readGa4MeasurementId(measurementId);
  const pathname = usePathname();
  const [choice, setChoice] = useState<AnalyticsConsent | null | "unread">("unread");
  const [reopened, setReopened] = useState(false);
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    setAnalyticsConsentAvailable(Boolean(id));
    if (!id) return;
    setChoice(readAnalyticsConsent());
    const offChange = onAnalyticsConsentChange((value) => { setChoice(value); setReopened(false); });
    const offOpen = onAnalyticsConsentOpen(() => setReopened(true));
    return () => { offChange(); offOpen(); setAnalyticsConsentAvailable(false); };
  }, [id]);

  useEffect(() => {
    if (!id || choice === "unread") return;
    if (choice !== "granted") { stopGa4(); lastPath.current = null; return; }
    if (!pathname || lastPath.current === pathname) return;
    // The first screen is sent by the Google tag itself when it starts (see startGa4); later screens are sent by hand.
    if (!ga4Active()) {
      const sentByTag = startGa4(id, pathname);
      if (sentByTag || (ga4Active() && sendGa4PageView(pathname))) lastPath.current = pathname;
      return;
    }
    if (sendGa4PageView(pathname)) lastPath.current = pathname;
  }, [id, choice, pathname]);

  // Not read yet (the server HTML and the first client render): the bar is already there, so nothing moves when it is.
  const pending = choice === "unread";
  if (!id || (!pending && choice !== null && !reopened)) return null;
  if (!reopened && pathname && staffPath.test(pathname)) return null;
  return <ConsentBar pending={pending} onChoose={(value) => writeAnalyticsConsent(value)} />;
}

// A full-screen scene laid over the shared header (케미 질문): there the bar takes the top of the screen.
const headerCoveringScene = "[data-ask-step]";

/**
 * Keeps the bar right under whatever of the shared header is on screen and tells the page how much room to leave. Under a
 * header: --analytics-consent-under-header (the header's own bottom margin, and the shell adds it to the header height that
 * scenes and sticky rails subtract). With no header: --analytics-consent-height (the spacer, and the screens that draw
 * their own top row, move down by it).
 */
function placeConsentBar(bar: HTMLElement): () => void {
  const root = document.documentElement;
  let header: HTMLElement | undefined;
  const follow = () => { bar.style.top = `${Math.max(0, header?.getBoundingClientRect().bottom ?? 0)}px`; };
  const place = () => {
    const next = document.querySelector(headerCoveringScene) ? undefined
      : Array.from(document.querySelectorAll<HTMLElement>("[data-fan-site-header]")).find((item) => item.offsetHeight > 0);
    if (next !== header) {
      if (header) resized.unobserve(header);
      if (next) resized.observe(next);
      header = next;
    }
    bar.toggleAttribute("data-under-header", Boolean(header));
    root.style.setProperty(header ? "--analytics-consent-under-header" : "--analytics-consent-height", `${bar.getBoundingClientRect().height}px`);
    root.style.removeProperty(header ? "--analytics-consent-height" : "--analytics-consent-under-header");
    follow();
  };
  const resized = new ResizeObserver(place);
  // Another screen can bring, hide or drop the header while the bar stays up.
  const changed = new MutationObserver(place);
  place();
  resized.observe(bar);
  changed.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("scroll", follow, { passive: true });
  return () => {
    resized.disconnect();
    changed.disconnect();
    window.removeEventListener("scroll", follow);
    root.style.removeProperty("--analytics-consent-height");
    root.style.removeProperty("--analytics-consent-under-header");
  };
}

/**
 * While `pending` the stylesheet alone reserves the room and places the bar (the pre-paint script in the root layout hides
 * both for a visitor who has chosen). Only a bar that is known to be wanted is measured and marked for other owners.
 */
function ConsentBar({ pending, onChoose }: { pending: boolean; onChoose: (choice: AnalyticsConsent) => void }) {
  const locale = usePageLocale();
  const copy = {
    region: analyticsConsentText(locale, "region"), question: analyticsConsentText(locale, "question"),
    policy: analyticsConsentText(locale, "policy"), decline: analyticsConsentText(locale, "decline"), allow: analyticsConsentText(locale, "allow"),
  };
  const privacy = (locale === "ko" ? "/privacy" : `/privacy?locale=${locale}`) as Route;
  const bar = useRef<HTMLElement>(null);
  // Before paint, so no frame shows the bar over the header or over a screen's first buttons.
  useLayoutEffect(() => !pending && bar.current ? placeConsentBar(bar.current) : undefined, [pending]);
  return <>
    <div className={styles.space} aria-hidden="true" />
    <section ref={bar} className={styles.bar} data-analytics-consent-bar={pending ? undefined : ""} data-analytics-consent-reserve={pending ? "" : undefined} aria-label={copy.region}>
      <div className={styles.inner}>
        <p className={styles.copy}>{copy.question}</p>
        <div className={styles.choice}>
          <Link href={privacy} className={styles.policy}>{copy.policy}</Link>
          <div className={styles.actions}>
            <FanAction size="sm" onClick={() => onChoose("denied")}>{copy.decline}</FanAction>
            <FanAction size="sm" onClick={() => onChoose("granted")}>{copy.allow}</FanAction>
          </div>
        </div>
      </div>
    </section>
  </>;
}
