"use client";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import { ChevronDown, ChevronUp, X } from "@/components/fan-ui/fan-icons";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanWordmarkLink } from "@/components/fan-shell/fan-wordmark-link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { HomeShort } from "@/features/home/domain/home-gallery";
import type { AppLocale } from "@/i18n/locales";
import { fanUiText } from "@/components/fan-ui/fan-ui-copy";
import { CreatorGroupLink, navigation, shortCover } from "./home-shorts";
import { OriginalMark, originalContentProps, useExternalCaption } from "@/features/content-safety/ui/original-content";
import { TranslatedText } from "@/features/content-safety/ui/use-automatic-translation";
import { shortsTitle } from "./home-shorts-copy";
import { ShortsPlayer } from "./shorts-player";
import { ShortsEngagement } from "./shorts-engagement";
import { useOpenEarn } from "@/features/dukjil/ui/use-open-earn";
import styles from "./home-shorts.module.css";

type CaptionNode = { type: string; text?: string; content?: CaptionNode[] };

/** The collapsed caption button: the chosen language (or the original) with its mark. Opening it shows the full caption with 원문 보기. */
function CollapsedCaption({ item, locale, onExpand }: { item: HomeShort; locale: AppLocale; onExpand: () => void }) {
  const caption = useExternalCaption(item.title, locale);
  return <span className={styles.feedCollapsed} data-original-scope="">
    <FanAction variant="text" type="button" aria-expanded={false} onClick={onExpand}><span ref={caption.observeElement} translate="no" lang={caption.translated ? locale : undefined} {...originalContentProps(caption.value, locale)}>{caption.value}</span></FanAction>
    {caption.mark ? <OriginalMark kind={caption.mark} locale={locale} className={styles.originalMark} /> : null}
  </span>;
}

function ExpandedCaption({ item, locale }: { item: HomeShort; locale: AppLocale }) {
  const [text, setText] = useState(item.title);
  useEffect(() => {
    if (!item.sourceNoticeSlug) return;
    const request = new AbortController();
    async function load() {
      const url = `/api/public/celebrities/${encodeURIComponent(item.creator.slug)}/notices/${item.sourceNoticeSlug}?locale=ko`;
      const response = await fetch(url, { signal: request.signal });
      if (!response.ok) return;
      const { notice } = await response.json();
      const paragraphs: CaptionNode[] = notice?.body?.content ?? [];
      const caption = paragraphs.filter(node => node.type === "paragraph").map(node =>
        node.content?.map(chunk => chunk.type === "hardBreak" ? "\n" : chunk.text ?? "").join("") ?? ""
      ).filter(line => line !== item.href).join("\n");
      if (caption && !request.signal.aborted) setText(caption);
    }
    void load().catch(() => undefined);
    return () => request.abort();
  }, [item]);
  return <div className={styles.expandedCaption}><TranslatedText text={text} locale={locale} /></div>;
}

/** A short counts as opened after it stays on screen this long, so a fast swipe past it asks nothing. */
export const SHORT_OPEN_MS = 1000;

/** The full-screen shorts viewer every entry point opens: kyaa header, the video, and the comments (a column from 1024px, a sheet below). */
export function ShortsFeed({ items, locale, initialVideo, onClose }: {
  items: readonly HomeShort[]; locale: AppLocale; initialVideo?: string; onClose(): void;
}) {
  const like = useRef<() => void>(null);
  const feed = useRef<HTMLDivElement>(null);
  const initial = useRef(Math.max(0, items.findIndex(item => item.videoId === initialVideo)));
  const [active, setActive] = useState(initial.current);
  const [expanded, setExpanded] = useState(false);
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  useOpenEarn("short", items[active]?.id, locale, SHORT_OPEN_MS);
  useLayoutEffect(() => {
    const node = feed.current;
    if (node) { node.scrollTop = initial.current * node.clientHeight; node.focus(); }
  }, []);
  function move(delta: number) {
    const node = feed.current;
    if (node) node.scrollTop = (active + delta) * node.clientHeight;
  }
  return <div className={styles.feedShell} data-shorts-viewer>
    <header className={styles.feedHeader} data-shorts-header>
      <FanWordmarkLink locale={locale} className={styles.feedBrand} />
      <FanText role="item" className={styles.feedTitle}>{shortsTitle[locale]}</FanText>
      <FanIconButton aria-label={fanUiText(locale, "close")} onClick={onClose}><X aria-hidden="true" /></FanIconButton>
    </header>
    <div className={styles.feedStage}>
    <div className={styles.feed} ref={feed} tabIndex={0} onScroll={event => {
      const node = event.currentTarget;
      const next = Math.round(node.scrollTop / node.clientHeight);
      if (next === active || !items[next]) return;
      setActive(next); setExpanded(false);
      const url = new URL(location.href);
      url.searchParams.set("video", items[next].videoId);
      history.replaceState(history.state, "", url);
    }} onKeyDown={event => {
      // The comments are drawn outside this list, but their key presses still bubble here through React.
      if (event.target instanceof Element && event.target.closest("input,textarea,[role=dialog],[data-shorts-dock]")) return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault(); move(event.key === "ArrowDown" ? 1 : -1);
      }
    }}>
      {items.map((item, index) => <article data-outbound-placement="shorts-player" key={item.id} className={styles.slide} data-shorts-slide data-active={index === active || undefined}>
        {index === active ? <ShortsPlayer item={item} locale={locale} onLike={() => like.current?.()} immersive /> :
          Math.abs(index - active) <= 1 && <img src={item.thumbnail ?? shortCover(item)} alt="" />}
        {index === active && <>
          <div className={styles.feedCaption}><CreatorGroupLink item={item} locale={locale} className={styles.viewerCreatorLink} />
            {expanded ? <FanAction variant="text" type="button" aria-expanded onClick={() => setExpanded(false)}>{fanUiText(locale, "close")}</FanAction> : <CollapsedCaption item={item} locale={locale} onExpand={() => setExpanded(true)} />}
            {expanded && <ExpandedCaption item={item} locale={locale} />}
            <a href={item.href} target="_blank" rel="noopener noreferrer" data-outbound-kind="external">{item.platform === "tiktok" ? "TikTok" : "YouTube"} ↗</a>
          </div>
          <div className={styles.feedRail}><ShortsEngagement likeRef={like} videoId={item.videoId} locale={locale} offset={0} dock={dock} /></div>
        </>}
      </article>)}
    </div>
    <div className={styles.feedNav}>{[-1, 1].map((delta, i) => <FanIconButton key={delta} aria-label={navigation[locale][i]} disabled={!items[active + delta]} onClick={() => move(delta)}><FanIcon icon={delta < 0 ? ChevronUp : ChevronDown} /></FanIconButton>)}</div>
    </div>
    <div className={styles.feedDock} ref={setDock} data-shorts-dock />
  </div>;
}
