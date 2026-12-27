"use client";
import { fanUiText } from "@/components/fan-ui/fan-ui-copy";
import { messages as shareLabels } from "@/i18n/catalogs/components__notice__notice-share";
import { translate } from "@/i18n/messages";
import { useImperativeHandle } from "react";
import { createPortal } from "react-dom";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanIcon } from "@/components/fan-ui/fan-icon";

import { useRef, useState } from "react";
import { MessageCircle, Share2 } from "@/components/fan-ui/fan-icons";
import { z } from "zod";
import { FanSheet, useFanWide } from "@/components/fan-ui/fan-dialog";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import { shortsNoComments } from "./home-shorts-copy";
import { fanLoginHref } from "@/components/login-href";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { useContentMutation } from "@/features/content-safety/ui/use-content-mutation";
import { PostReactions, type PostReactionChoice } from "@/features/fan-posts/ui/post-reactions";
import { postReactionCopy } from "@/features/fan-posts/ui/post-reaction-copy";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import styles from "./home-shorts.module.css";
import { shareTagged } from "@/features/analytics/domain/share-tag";

const reactionSchema = z.object({ reaction: z.enum(["like", "dislike"]).nullable(), likeCount: z.number(), dislikeCount: z.number(), commentCount: z.number() });
const commentsSchema = z.object({ items: z.array(z.object({ id: z.string(), body: z.string(), createdAt: z.string(), isOwner: z.boolean(), author: z.object({ nickname: z.string(), avatarUrl: z.string().nullable().optional() }) })), nextCursor: z.string().nullable() });
const parseReaction = (value: unknown) => reactionSchema.parse(value);
const parseComments = (value: unknown) => commentsSchema.parse(value);

/** `dock`: the viewer's comment place. From 1024px the comments stay open there; below it, it holds one bar that opens the sheet for writing. */
export function ShortsEngagement({ videoId, locale, offset, likeRef, dock }: { videoId: string; locale: AppLocale; offset: number; likeRef?: React.Ref<() => void>; dock?: HTMLElement | null }) {
  const auth = useByUsAuth(), copy = contentCopy(locale), reactionCopy = postReactionCopy(locale), mutation = useContentMutation(locale);
  const wide = useFanWide(), column = Boolean(dock) && wide;
  const writer = useRef<HTMLTextAreaElement>(null);
  const [writing, setWriting] = useState(false);
  const [open, setOpen] = useState(false), [cursor, setCursor] = useState<string | null>(null), [body, setBody] = useState(""), [shareError, setShareError] = useState(false);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const url = `/shorts?locale=${encodeURIComponent(locale)}${offset ? `&offset=${offset}` : ""}&video=${encodeURIComponent(videoId)}`;
  const loginHref: string = fanLoginHref(locale, url);
  const reactions = useCommunityResource(`/api/shorts/${encodeURIComponent(videoId)}/reactions`, parseReaction, false);
  const comments = useCommunityResource(open || column ? `/api/shorts/${encodeURIComponent(videoId)}/comments?locale=${toContentLocale(locale)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}` : null, parseComments, false);
  const change = async (reaction: PostReactionChoice) => { if (await mutation.request(`/api/shorts/${encodeURIComponent(videoId)}/reactions`, "PUT", { reaction })) reactions.retry(); };
  useImperativeHandle(likeRef, () => () => {
    if (!auth.ready || mutation.busy || reactions.state.status !== "ready") return;
    if (!auth.authenticated) { location.assign(loginHref); return; }
    if (reactions.state.data.reaction !== "like") void change("like");
  });
  const submit = async () => {
    const value = body.trim(); if (!value || mutation.busy) return;
    if (attempt.current?.body !== value) attempt.current = { body: value, key: crypto.randomUUID() };
    if (await mutation.request(`/api/shorts/${encodeURIComponent(videoId)}/comments`, "POST", { body: value, idempotencyKey: attempt.current.key })) { setBody(""); attempt.current = null; setCursor(null); comments.retry(); reactions.retry(); }
  };
  const remove = async (id: string) => { if (window.confirm(copy.deleteConfirm) && await mutation.request(`/api/short-comments/${encodeURIComponent(id)}`, "DELETE")) { comments.retry(); reactions.retry(); } };
  const share = async () => { setShareError(false); try { const link = shareTagged(new URL(url, window.location.origin).href, "shorts"); if (navigator.share) await navigator.share({ url: link }); else await navigator.clipboard.writeText(link); } catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setShareError(true); } };
  const count = reactions.state.status === "ready" ? reactions.state.data.commentCount : "";
  const openSheet = (write: boolean) => { setWriting(write); setOpen(true); };
  const thread = <div className={styles.thread}>
    <div className={styles.threadList}>
      {comments.state.status === "ready" ? <>
        {comments.state.data.items.length ? <ul className={styles.comments}>{comments.state.data.items.map(comment => <li key={comment.id} data-row="short-comment">
          <div className={styles.commentHead}><FanText role="label">{comment.author.nickname}</FanText><FanText role="meta"><time dateTime={comment.createdAt}>{new Date(comment.createdAt).toLocaleDateString(locale)}</time></FanText></div>
          <p>{comment.body}</p>
          {comment.isOwner && <FanAction variant="text" size="sm" type="button" className={styles.commentDelete} disabled={mutation.busy} onClick={() => void remove(comment.id)}>{copy.delete}</FanAction>}
        </li>)}</ul> : <p className={styles.threadState}>{shortsNoComments[locale]}</p>}
        {(cursor || comments.state.data.nextCursor) && <nav>{cursor && <FanAction variant="text" onClick={() => setCursor(null)}>{copy.newest}</FanAction>}{comments.state.data.nextCursor && <FanAction variant="text" onClick={() => setCursor(comments.state.status === "ready" ? comments.state.data.nextCursor : null)}>{copy.older}</FanAction>}</nav>}
      </> : comments.state.status === "error" ? <p role="alert" className={styles.threadState}>{copy.failed} <FanAction variant="text" onClick={comments.retry}>{copy.retry}</FanAction></p> : <p aria-live="polite" className={styles.threadState}>…</p>}
    </div>
    {auth.ready && <div className={styles.composer}>
      {mutation.error && <p role="alert">{mutation.error}</p>}
      {auth.authenticated ? <form onSubmit={e => { e.preventDefault(); void submit(); }} className={styles.commentForm}>
        <textarea ref={writer} rows={1} maxLength={1000} aria-label={reactionCopy.placeholder} placeholder={reactionCopy.placeholder} value={body} onChange={e => setBody(e.target.value)} disabled={mutation.busy} />
        <FanAction variant="neutral" size="sm" type="submit" disabled={!body.trim() || mutation.busy}>{copy.send}</FanAction>
      </form> : <FanAction variant="primary" fullWidth href={loginHref}>{copy.login}</FanAction>}
    </div>}
  </div>;
  return <div className={styles.engagement}>
    <span className={styles.brand}>kyaa</span>
    {reactions.state.status === "ready" ? <PostReactions compact={!!likeRef} locale={locale} {...reactions.state.data} busy={mutation.busy || !auth.ready} loginHref={auth.ready && !auth.authenticated ? loginHref : undefined} onChange={choice => void change(choice)} /> : reactions.state.status === "error" ? <FanAction variant="text" onClick={reactions.retry}>{copy.retry}</FanAction> : <span aria-live="polite">…</span>}
    <FanAction variant="text" type="button" onClick={() => column ? writer.current?.focus() : openSheet(false)} ariaLabel={copy.comments} leadingIcon={<FanIcon icon={MessageCircle} />}>{count}</FanAction>
    <FanAction variant="text" type="button" onClick={() => void share()} ariaLabel={locale === "ko" ? "공유" : translate(locale, shareLabels.m3327f2162cbe, "Share")}><FanIcon icon={Share2} /></FanAction>
    {shareError && <span role="alert">{copy.failed}</span>}
    {mutation.error && <span role="alert">{mutation.error}</span>}
    <FanSheet className={styles.commentSheet} open={open && !column} onOpenChange={setOpen} title={copy.comments} closeLabel={fanUiText(locale, "close")} snap="full" initialFocus={writing ? writer : undefined}>{thread}</FanSheet>
    {dock && createPortal(column ? <section className={styles.commentColumn} aria-label={copy.comments} data-shorts-comments>
      <header><FanHeading as="h2">{copy.comments} {count}</FanHeading></header>
      {thread}
    </section> : <FanAction variant="text" type="button" className={styles.commentBar} onClick={() => openSheet(true)} leadingIcon={<FanIcon icon={MessageCircle} />}>{reactionCopy.placeholder}</FanAction>, dock)}
  </div>;
}
