"use client";
import { MemberAvatar } from "@/features/profile/ui/avatar";
import { EarnBadgeCorner } from "@/features/dukjil/ui/earn-badge";
import { AbsoluteTime, RelativeTime } from "@/components/relative-time";
import { useEffect, useId, useRef, useState } from "react";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { Menu } from "@base-ui/react/menu";
import { generateText, type JSONContent } from "@tiptap/core";
import { BadgeCheck, Ellipsis } from "lucide-react";
import { ReactionCount, ReactionIcon } from "@/components/fan-ui/reaction-count";
import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { useByUsSession } from "@/components/byus-session-provider";
import { AlertDialog } from "@/components/ui/overlay/accessible-overlay";
import { rememberOverlayTrigger } from "@/components/ui/overlay/focus-return";
import { FanAction, fanActionClassName } from "@/components/fan-ui/fan-action";
import { notifyFanActivityUpdated } from "@/components/fan-ui/fan-activity-updates";
import { noticeExtensions } from "@/components/notice/tiptap-extensions";
import { ContentActions, ContentTranslation } from "@/features/content-safety/ui/content-actions";
import { TranslationControl, useAutomaticTranslation } from "@/features/content-safety/ui/use-automatic-translation";
import { LinkifiedText } from "@/features/content-safety/ui/linkified-text";
import { ContentAssetImage } from "@/features/content-safety/ui/content-asset";
import { useContentMutation } from "@/features/content-safety/ui/use-content-mutation";
import { noticeMedia } from "@/features/media/domain/official-media";
import { parseNoticeDocument } from "@/server/notice/notice-domain";
import type { AppLocale } from "@/i18n/locales";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { feedCopy } from "@/i18n/catalogs/features__fan_posts__feed";
import type { FeedItem } from "../domain/feed";
import { CheerReplies } from "./cheer-replies";
import { PostCard } from "./post-card";
import styles from "@/features/content-safety/ui/content.module.css";
import feedStyles from "./fan-post-feed.module.css";

type Props = { item: FeedItem; slug: string; creatorName?: string; locale: AppLocale; returnTo: string; onChanged: () => void; officialPostLabel?: string };
const dateLabel = (date: string, locale: AppLocale, timeZone = "Asia/Seoul") => new Intl.DateTimeFormat(locale, { calendar: "gregory", dateStyle: "medium", ...(date.length > 10 ? { timeStyle: "short" as const } : {}), timeZone }).format(new Date(date));

export function FeedItemCard(props: Props) {
  const { item, slug, locale, creatorName, returnTo, onChanged, officialPostLabel } = props;
  const copy = contentCopy(locale), feed = feedCopy(locale);
  if (item.kind === "fan_post") return <PostCard post={item} locale={locale} returnTo={returnTo} onChanged={onChanged} />;
  if (item.kind === "cheer") return <CheerCard item={item} slug={slug} locale={locale} returnTo={returnTo} onChanged={onChanged} />;
  if (item.kind === "chzzk") {
    const href = `/c/${slug}/updates/chzzk/${item.id}?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}` as Route;
    return <article className={feedStyles.card} data-feed-kind="chzzk">
      <header className={styles.meta}><span className={feedStyles.officialMark}><BadgeCheck size={20} aria-hidden="true" /></span><strong>{creatorName ?? feed.official}</strong><span>CHZZK</span><AbsoluteTime value={item.date} locale={locale} format={dateLabel} /></header>
      {item.text && <p translate="no" className={`${styles.body} ${feedStyles.excerpt}`}><LinkifiedText text={item.text} locale={locale} official /></p>}
      {item.images[0] && <Link href={href} className={feedStyles.media} aria-label={feed.readPost}><img src={item.images[0].url} alt="" loading="lazy" referrerPolicy="no-referrer" /></Link>}
      <div className={styles.actions}><Link href={href} className={styles.button}>{feed.readPost}</Link></div>
    </article>;
  }
  const notice = { ...item, kind: item.noticeKind };
  const text = generateText(parseNoticeDocument(item.body) as JSONContent, noticeExtensions);
  const media = noticeMedia(notice, slug).find(asset => asset.kind === "photos");
  const href = `/c/${slug}/notices/${item.slug}?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}` as Route;
  return <article className={feedStyles.card} data-feed-kind="notice">
    <header className={styles.meta}>
      <span className={feedStyles.officialMark}><BadgeCheck size={20} aria-hidden="true" /></span>
      <strong>{item.postType === "artist_post" ? creatorName ?? feed.official : "kyaa"}</strong>
      <span className={feedStyles.officialLabel}>{item.postType === "artist_post" ? officialPostLabel ?? copy.artistPost : copy.notice}</span>
      <AbsoluteTime value={item.publishedAt} locale={locale} format={dateLabel} />
      {item.visibility === "members" && <span className={styles.badge}>{copy.members}</span>}
      <ContentActions targetType="notice" targetId={item.id} locale={locale} canBlock={false} onChanged={onChanged} />
    </header>
    <Link className={feedStyles.title} href={href}>{item.title}</Link>
    {text && <FeedExcerpt text={text} locale={locale} />}
    {media && (media.asset ? <div className={feedStyles.media}><ContentAssetImage asset={media.asset} locale={locale} alt={media.title} href={href} /></div> : media.image ? <Link href={href} className={feedStyles.media} aria-label={feed.readPost}><img src={media.image} alt={media.title} loading="lazy" /></Link> : null)}
    <div className={styles.actions}><Link href={href} className={styles.button}>{feed.readPost}</Link><Link href={`${href}#comments` as Route} className={styles.button}><ReactionIcon kind="comment" />{copy.comments} <ReactionCount value={item.commentCount} locale={locale} /></Link></div>
  </article>;
}

function FeedExcerpt({ text, locale }: { text: string; locale: AppLocale }) {
  const { observeElement, ...translation } = useAutomaticTranslation({ texts: [text], locale });
  return <div ref={observeElement}>
    <p className={`${styles.body} ${feedStyles.excerpt}`} lang={translation.showing ? locale : undefined}><LinkifiedText text={translation.texts[0]} locale={locale} official /></p>
    <TranslationControl locale={locale} translation={translation} />
  </div>;
}

function CheerCard({ item, slug, locale, returnTo, onChanged }: Omit<Props, "item"> & { item: Extract<FeedItem, { kind: "cheer" }> }) {
  const auth = usePrivy(), session = useByUsSession(), mutation = useContentMutation(locale), copy = contentCopy(locale), id = useId();
  const [confirming, setConfirming] = useState(false), trigger = useRef<HTMLButtonElement>(null), cancel = useRef<HTMLButtonElement>(null);
  const [liked, setLiked] = useState(item.viewerClapped), [count, setCount] = useState(item.clapCount);
  const [opened, setOpened] = useState(false), [expanded, setExpanded] = useState(false);
  useEffect(() => { setLiked(item.viewerClapped); setCount(item.clapCount); }, [item.viewerClapped, item.clapCount]);
  async function toggleLike() {
    const selected = !liked;
    if (await mutation.request(`/api/cheers/${item.id}/clap`, "PUT", { selected })) {
      setLiked(selected); setCount(value => Math.max(0, value + (selected ? 1 : -1))); onChanged();
    }
  }
  async function remove() {
    if (await mutation.request(`/api/cheers/${item.id}`, "DELETE")) { setConfirming(false); notifyFanActivityUpdated(session.ownerId ?? auth.user?.id); onChanged(); }
  }
  return <article id={`cheer-${item.id}`} className={feedStyles.card} data-cheer-id={item.id}>
    <header className={`${styles.meta} ${styles.postHeader}`}><MemberAvatar src={item.avatarUrl} size={32} member={item.artist ? undefined : { kind: "cheer", id: item.id }} /><div className={styles.postIdentity}><strong>{item.nickname}</strong></div>
      {item.isOwner ? <Menu.Root disabled={mutation.busy}><Menu.Trigger ref={trigger} className={styles.moreTrigger} aria-label={copy.more}><Ellipsis size={20} aria-hidden="true" /></Menu.Trigger>
        <Menu.Portal><Menu.Positioner className={styles.menuPositioner} sideOffset={4} align="end"><Menu.Popup className={styles.menuPopup}><Menu.Item className={`${styles.menuItem} ${styles.menuItemDanger}`} onClick={() => { if (trigger.current) rememberOverlayTrigger(trigger.current); setConfirming(true); }}>{copy.delete}</Menu.Item></Menu.Popup></Menu.Positioner></Menu.Portal>
      </Menu.Root> : <ContentActions targetType="cheer" targetId={item.id} locale={locale} onChanged={onChanged} />}
    </header>
    <ContentTranslation sourceText={item.body} targetType="cheer" targetId={item.id} locale={locale}><p className={styles.body}>{item.body}</p></ContentTranslation>
    <div className={`${styles.actions} ${styles.postFooter}`}>
      {(() => { const like = <button type="button" className={styles.likeButton} aria-pressed={liked} disabled={!auth.ready || !auth.authenticated || mutation.busy} onClick={() => void toggleLike()}><ReactionIcon kind="like" size={20} pressed={liked} />{copy.like} <ReactionCount value={count} locale={locale} /></button>; return liked ? like : <EarnBadgeCorner action="reaction" locale={locale}>{like}</EarnBadgeCorner>; })()}
      <button type="button" aria-expanded={expanded} aria-controls={`${id}-replies`} onClick={() => { setOpened(true); setExpanded(value => !value); }}><ReactionIcon kind="comment" />{copy.comments} <ReactionCount value={item.replyCount} locale={locale} /></button>
      <RelativeTime className={styles.postDate} value={item.createdAt} locale={locale} absolute={dateLabel} />
    </div>
    {mutation.error && !confirming && <p className={styles.error} role="alert">{mutation.error}</p>}
    <div id={`${id}-replies`} hidden={!expanded}>{opened && <CheerReplies cheerId={item.id} slug={slug} locale={locale} returnTo={returnTo} onChanged={onChanged} />}</div>
    {confirming && <AlertDialog open onClose={() => setConfirming(false)} labelledBy={`${id}-delete`} initialFocusRef={cancel} busy={mutation.busy} backdropClassName={styles.reportBackdrop} contentClassName={styles.reportDialog}>
      <h2 id={`${id}-delete`}>{copy.deleteConfirm}</h2><div className={styles.actions}><button ref={cancel} type="button" className={fanActionClassName("neutral")} disabled={mutation.busy} onClick={() => setConfirming(false)}>{copy.cancel}</button><FanAction disabled={mutation.busy} onClick={() => void remove()}>{copy.delete}</FanAction></div>
      {mutation.error && <p className={styles.error} role="alert">{mutation.error}</p>}
    </AlertDialog>}
  </article>;
}
