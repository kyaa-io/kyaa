"use client";
import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight } from "@/components/fan-ui/fan-icons";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import type { AppLocale } from "@/i18n/locales";
import { youtubeLiveResponseSchema, type YouTubeLiveResponse } from "../domain/commerce";
import { commerceCopy } from "./commerce-copy";
import styles from "./commerce.module.css";

export const LIVE_POLL_MS = 3 * 60_000;

/** The creator's YouTube broadcast while it is on air, playable in the page. Nothing is drawn while there is none. */
export function YouTubeLiveNow({ slug, locale }: { slug: string; locale: AppLocale }) {
  const t = commerceCopy(locale);
  const [state, setState] = useState<{ slug: string; live: YouTubeLiveResponse["live"] }>();
  const read = useCallback(async (signal: AbortSignal) => {
    try {
      const response = await fetch(`/api/celebrities/${encodeURIComponent(slug)}/youtube-live`, { signal, cache: "no-store" });
      if (!response.ok) return;
      const parsed = youtubeLiveResponseSchema.safeParse(await response.json());
      if (parsed.success && !signal.aborted) setState({ slug, live: parsed.data.live });
    } catch { /* A failed look keeps what is on screen; the next one tries again. */ }
  }, [slug]);
  useEffect(() => {
    const controller = new AbortController();
    void read(controller.signal);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void read(controller.signal); }, LIVE_POLL_MS);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [read]);
  const live = state?.slug === slug ? state.live : null;
  if (!live) return null;
  return <section className={styles.live} data-youtube-live={live.videoId} data-outbound-campaign={slug} data-outbound-placement="content">
    <FanSectionHeader title={t.liveNow} />
    <iframe className={styles.player} title={live.title || t.liveNow} src={`https://www.youtube-nocookie.com/embed/${live.videoId}?playsinline=1&hl=${locale}`}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
    <div className={styles.liveFoot}>
      <FanText role="item" className={styles.clamp}>{live.title}</FanText>
      <FanAction variant="text" external href={`https://www.youtube.com/watch?v=${live.videoId}`} ariaLabel={`${t.youtube}, ${t.newWindow}`} trailingIcon={<ArrowUpRight />}>{t.youtube}</FanAction>
    </div>
  </section>;
}
