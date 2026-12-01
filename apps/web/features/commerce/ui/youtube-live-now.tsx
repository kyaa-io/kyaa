"use client";
import { useCallback, useEffect, useState } from "react";
import { ArrowUpRight } from "@/components/fan-ui/fan-icons";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import { FanText } from "@/components/fan-ui/fan-text";
import type { AppLocale } from "@/i18n/locales";
import { youtubeLiveResponseSchema, type YouTubeLiveResponse } from "../domain/commerce";
import { commerceCopy } from "./commerce-copy";
import styles from "./commerce.module.css";

export const LIVE_POLL_MS = 3 * 60_000;

/** The creator's YouTube broadcast while it is on air, playable in the page. Nothing is drawn while there is none. */
export function YouTubeLiveNow({ slug, locale }: { slug: string; locale: AppLocale }) {
  const t = commerceCopy(locale);
  const [state, setState] = useState<{ slug: string; lives: YouTubeLiveResponse["lives"] }>();
  // The viewer's pick stays while that broadcast is on air; otherwise the latest start is shown.
  const [picked, setPicked] = useState<string>();
  const read = useCallback(async (signal: AbortSignal) => {
    try {
      const response = await fetch(`/api/celebrities/${encodeURIComponent(slug)}/youtube-live`, { signal, cache: "no-store" });
      if (!response.ok) return;
      const parsed = youtubeLiveResponseSchema.safeParse(await response.json());
      if (parsed.success && !signal.aborted) setState({ slug, lives: parsed.data.lives });
    } catch { /* A failed look keeps what is on screen; the next one tries again. */ }
  }, [slug]);
  useEffect(() => {
    const controller = new AbortController();
    void read(controller.signal);
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void read(controller.signal); }, LIVE_POLL_MS);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [read]);
  const lives = state?.slug === slug ? state.lives : [];
  const live = lives.find(item => item.videoId === picked) ?? lives[0];
  if (!live) return null;
  return <section className={styles.live} data-youtube-live={live.videoId} data-outbound-campaign={slug} data-outbound-placement="content">
    <FanSectionHeader title={t.liveNow} />
    {lives.length > 1 && <FanTabs variant="chip" className={styles.livePick} label={t.liveNow} current={live.videoId}
      items={lives.map((item, index) => ({ key: item.videoId, label: `${t.stream} ${index + 1}`, onSelect: () => setPicked(item.videoId) }))} />}
    <iframe key={live.videoId} className={styles.player} title={live.title || t.liveNow} src={`https://www.youtube-nocookie.com/embed/${live.videoId}?playsinline=1&hl=${locale}`}
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
    <div className={styles.liveFoot}>
      <FanText role="item" className={styles.clamp}>{live.title}</FanText>
      <FanAction variant="text" external href={`https://www.youtube.com/watch?v=${live.videoId}`} ariaLabel={`${t.youtube}, ${t.newWindow}`} trailingIcon={<ArrowUpRight />}>{t.youtube}</FanAction>
    </div>
  </section>;
}
