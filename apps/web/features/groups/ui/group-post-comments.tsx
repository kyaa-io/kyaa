"use client";
import { MemberAvatar } from "@/features/profile/ui/avatar";
import type { ReactNode } from "react";
import commentStyles from "@/features/fan-posts/ui/post-comments.module.css";
import { OwnedCommentActions } from "@/features/fan-posts/ui/owned-comment-actions";
import { EditedMark } from "@/features/fan-posts/ui/edited-mark";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { flushSync } from "react-dom";
import { ImagePlus } from "lucide-react";
import { z } from "zod";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanDialog } from "@/components/fan-ui/fan-dialog";
import { showFanToast } from "@/components/fan-ui/fan-toast";
import { fanUiText } from "@/components/fan-ui/fan-ui-copy";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { fanLoginHref } from "@/components/login-href";
import { RelativeTime } from "@/components/relative-time";
import { useWaveMediaUpload } from "@/features/content-safety/ui/use-wave-media-upload";
import { EarnBadgeCorner } from "@/features/dukjil/ui/earn-badge";
import { threadComments } from "@/features/fan-posts/domain/comment-thread";
import { UploadProgressList, waveUploadRow } from "@/components/editor/upload-progress";
import { postReactionCopy } from "@/features/fan-posts/ui/post-reaction-copy";
import detailStyles from "@/features/fan-posts/ui/post-detail.module.css";
import editorStyles from "@/components/editor/rich-text.module.css";
import type { AppLocale } from "@/i18n/locales";
import { boardCopy } from "./board-copy";
import { groupsCopy } from "./copy";
import { groupCommentCopy } from "./group-comment-copy";
import { GroupArtistMark } from "./group-artist-mark";
import { GroupOperatorMark } from "./group-operator-mark";
import { GroupPostAsset } from "./group-post-asset";
import { interactionCopy } from "./interaction-copy";
import { attachmentLabel, sendLabel } from "./management-copy";
import { SourceStatePanel } from "./source-state-panel";
import { useGroupResource } from "./use-group-resource";

const assetsSchema = z.array(z.object({ id: z.uuid(), kind: z.enum(["image", "video"]), width: z.number().nullable().optional(), height: z.number().nullable().optional() })).optional();
const commentsSchema = z.object({ items: z.array(z.object({ id: z.uuid(), body: z.string(), profileId: z.string().nullable(), nickname: z.string(), avatarUrl: z.string().nullable(), anonymous: z.boolean(), artist: z.boolean().optional(), operator: z.boolean().optional(), createdAt: z.string(), isOwner: z.boolean().optional(), editedAt: z.string().nullable().optional(), parentId: z.uuid().nullable().optional(), assets: assetsSchema })), nextCursor: z.string().nullable() });
const parseComments = (value: unknown) => commentsSchema.parse(value);

/** Comments of a group post, in the same tinted area as the fan board. The write box comes first and grows when focused. */
export function GroupPostComments({ pageId, postId, locale, commentCount, canWrite, onJoin, joinPending = false, joinLabel }: { joinLabel?: string; pageId: string; postId: string; locale: AppLocale; commentCount?: number; canWrite: boolean; onJoin?: () => void; joinPending?: boolean }) {
  const t = groupsCopy(locale), b = boardCopy(locale), c = interactionCopy(locale), upload = useWaveMediaUpload("group_post", 5), base = `/api/groups/${pageId}/posts/${postId}/comments`;
  const [cursor, setCursor] = useState<string>(), [previous, setPrevious] = useState<{ key: string; items: z.infer<typeof commentsSchema>["items"] }>({ key: "", items: [] }), r = useGroupResource(`${base}?fields=editable${cursor ? `&cursor=${cursor}` : ""}`, parseComments);
  const k = groupCommentCopy(locale);
  // The main box writes top-level comments only; a reply has its own box under the comment it answers.
  const [draft, setDraft] = useState(""), [reply, setReply] = useState<{ parentId: string; draft: string } | null>(null), [busy, setBusy] = useState<"comment" | "reply" | null>(null), request = useRef<{ signature: string; requestId: string } | undefined>(undefined);
  const [reporting, setReporting] = useState<{ id: string; reason: string } | null>(null), [actionBusy, setActionBusy] = useState(false);
  const refresh = () => { setCursor(undefined); setPrevious({ key: "", items: [] }); r.retry(); };
  const send = async (kind: "comment" | "reply") => {
    const body = (kind === "reply" ? reply?.draft : draft)?.trim();
    if (busy || !body) return;
    if (kind === "comment" && (upload.busy || upload.items.some(item => item.failed) || (upload.items.length && !upload.ready))) return;
    const input = { body, parentId: kind === "reply" ? reply?.parentId ?? null : null, assetIds: kind === "comment" ? upload.items.map(item => item.assetId) : [] }, signature = JSON.stringify(input);
    if (request.current?.signature !== signature) request.current = { signature, requestId: crypto.randomUUID() };
    setBusy(kind);
    try {
      await r.request(base, { method: "POST", body: JSON.stringify({ ...input, requestId: request.current.requestId }) });
      request.current = undefined;
      if (kind === "reply") setReply(null);
      else { setDraft(""); for (const item of upload.items) upload.markUsed(item.key); }
      refresh();
    } catch { showFanToast({ title: k.saveFailed, tone: "error", action: { label: t.retry, onClick: () => { void send(kind); } } }); } finally { setBusy(null); }
  };
  const submit = (event: FormEvent) => { event.preventDefault(); void send("comment"); };
  const submitReply = (event: FormEvent) => { event.preventDefault(); void send("reply"); };
  const report = async () => {
    if (!reporting?.reason.trim()) return;
    setActionBusy(true);
    try { await r.request(`/api/groups/${pageId}/reports`, { method: "POST", body: JSON.stringify({ targetType: "comment", targetId: reporting.id, reason: reporting.reason.trim(), requestId: crypto.randomUUID() }) }); setReporting(null); showFanToast({ title: k.reportSent, tone: "success" }); }
    catch { showFanToast({ title: k.reportFailed, tone: "error" }); } finally { setActionBusy(false); }
  };
  const comments = [...(previous.key === r.ownerKey ? previous.items : []), ...(r.data?.items ?? [])];
  const ordered = threadComments(comments.map(comment => ({ ...comment, parentId: comment.parentId ?? null })));
  const returnTo = `/pages/groups/${pageId}?locale=${locale}&tab=board&post=${postId}`;
  // 261107-2 E6: an artist notice opens the post at #comment-<id>; scroll there once the comment is on screen.
  const anchored = useRef(false), loadedCount = ordered.length;
  useEffect(() => {
    if (anchored.current || !loadedCount || !window.location.hash.startsWith("#comment-")) return;
    const target = document.getElementById(window.location.hash.slice(1));
    if (!target) return;
    anchored.current = true;
    target.scrollIntoView?.({ block: "center" });
  }, [loadedCount]);
  const notReady = Boolean(busy) || !draft.trim() || upload.busy || upload.items.some(item => item.failed) || Boolean(upload.items.length && !upload.ready);
  // 261107-2 D7: open the reply box and focus it inside the tap, so iOS opens the keyboard and the reply button never looks dead.
  const toggleReply = (parentId: string) => {
    if (reply?.parentId === parentId) { setReply(null); return; }
    flushSync(() => setReply({ parentId, draft: "" }));
    const field = document.getElementById(`${parentId}-reply`);
    field?.focus({ preventScroll: true });
    field?.closest("form")?.scrollIntoView?.({ block: "center", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  return <section className={detailStyles.comments} data-post-comments="">
    <h3>{b.comments} {(commentCount ?? comments.length).toLocaleString(locale)}</h3>
    {canWrite ? <form className={detailStyles.commentForm} data-floating-dm-avoid="" data-filled={draft.length > 0 || undefined} onSubmit={submit}>
      <label className={detailStyles.srOnly} htmlFor={`${postId}-comment`}>{b.comments}</label>
      <textarea id={`${postId}-comment`} placeholder={postReactionCopy(locale).placeholder} value={draft} onChange={event => setDraft(event.target.value)} maxLength={2000} disabled={busy === "comment"} required rows={1} />
      <UploadProgressList items={upload.items.map(waveUploadRow)} locale={locale} removeDone onRetry={key => { const item = upload.items.find(row => row.key === key); if (item) upload.retry(item); }} onRemove={upload.remove} />
      {upload.invalid && <p role="alert" className={detailStyles.commentsEmpty}>{t.error}</p>}
      <div className={detailStyles.commentTools}>
        <span className={detailStyles.commentCounter}>{draft.length.toLocaleString(locale)} / 2,000</span>
        <label className={detailStyles.commentAction}><ImagePlus size={18} aria-hidden="true" />{attachmentLabel[locale]}<input className={editorStyles.fileInput} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" multiple disabled={Boolean(busy) || upload.busy} onChange={event => { upload.add(Array.from(event.target.files ?? [])); event.target.value = ""; }} /></label>
        <EarnBadgeCorner action="comment" locale={locale}><FanAction type="submit" variant="neutral" size="sm" ariaBusy={busy === "comment"} loading={busy === "comment"} disabled={notReady}>{sendLabel[locale]}</FanAction></EarnBadgeCorner>
      </div>
    </form> : <div className={detailStyles.commentForm}>
      {r.authenticated ? <span className={detailStyles.guestField} aria-hidden="true">{postReactionCopy(locale).placeholder}</span> : <a className={detailStyles.guestField} href={fanLoginHref(locale, returnTo)}>{postReactionCopy(locale).placeholder}</a>}
      <div className={detailStyles.commentTools}>{r.authenticated
        ? onJoin ? <FanAction variant="neutral" size="sm" disabled={joinPending} onClick={onJoin}>{joinLabel ?? t.join}</FanAction> : <FanAction variant="neutral" size="sm" href={returnTo}>{t.join}</FanAction>
        : <FanAction variant="neutral" size="sm" href={fanLoginHref(locale, returnTo)}>{t.login}</FanAction>}</div>
    </div>}
    {r.error ? <SourceStatePanel fill sourceId="CqipF" title={locale === "ko" ? "댓글을 불러오지 못했어요" : t.error} description={t.error} role="alert" actions={[{ label: t.retry, onClick: r.retry, variant: "primary" }]} />
      : r.loading && !comments.length ? <FanSkeletonRows rows={2} variant="member" />
      : ordered.length > 0 && <ul className={detailStyles.commentList}>{ordered.map(comment => {
          const header = (action: ReactNode) => <div className={commentStyles.header}><div className={detailStyles.commentMeta}><MemberAvatar src={comment.avatarUrl ?? "/images/avatars/star-pink.webp"} size={32} data-artist-avatar={comment.artist || undefined} member={comment.anonymous || comment.operator ? undefined : { kind: "group_comment", id: comment.id }} /><strong>{comment.nickname}</strong>{comment.artist ? <GroupArtistMark locale={locale} /> : comment.operator ? <GroupOperatorMark locale={locale} /> : null}<RelativeTime value={comment.createdAt} locale={locale} absolute={(value, language) => new Date(value).toLocaleString(language, { dateStyle: "medium", timeStyle: "short" })} />{comment.editedAt && <EditedMark locale={locale} />}</div><div className={commentStyles.headerAction}>{action}</div></div>;
          const body = <p>{comment.body}</p>;
          return <li key={comment.id} id={`comment-${comment.id}`} data-reply={comment.parentId ? "" : undefined}>
          {comment.isOwner ? <OwnedCommentActions renderHeader={header} url={`${base}/${comment.id}`} body={comment.body} locale={locale} refresh={refresh} maxLength={2000}>{body}</OwnedCommentActions> : <>{header(r.authenticated && <FanAction variant="text" onClick={() => setReporting({ id: comment.id, reason: "" })}>{b.report}</FanAction>)}{body}</>}
        {comment.assets?.map(asset => <GroupPostAsset className={detailStyles.commentAsset} key={asset.id} asset={asset} locale={locale} />)}
        {!comment.parentId && (canWrite || !r.authenticated) && <div className={detailStyles.commentActions}>
          {canWrite ? <FanAction variant="text" aria-expanded={reply?.parentId === comment.id} onClick={() => toggleReply(comment.id)}>{c.reply}</FanAction> : !r.authenticated && <a className={detailStyles.commentAction} href={fanLoginHref(locale, returnTo)}>{c.reply}</a>}
        </div>}
        {reply?.parentId === comment.id && <form className={`${detailStyles.commentForm} ${detailStyles.replyForm}`} data-expanded="" data-floating-dm-avoid="" data-filled={reply.draft.length > 0 || undefined} onSubmit={submitReply}>
          <label className={detailStyles.srOnly} htmlFor={`${comment.id}-reply`}>{k.replyTo.replace("{0}", comment.nickname)}</label>
          <textarea id={`${comment.id}-reply`} value={reply.draft} onChange={event => setReply({ parentId: comment.id, draft: event.target.value })} maxLength={2000} disabled={busy === "reply"} required rows={3} autoFocus />
          <div className={detailStyles.commentTools}>
            <span className={detailStyles.commentCounter}>{reply.draft.length.toLocaleString(locale)} / 2,000</span>
            <FanAction variant="text" onClick={() => setReply(null)}>{t.cancel}</FanAction>
            <FanAction type="submit" variant="neutral" ariaBusy={busy === "reply"} loading={busy === "reply"} disabled={Boolean(busy) || !reply.draft.trim()}>{sendLabel[locale]}</FanAction>
          </div>
        </form>}
      </li>;
        })}</ul>}
    {r.data?.nextCursor && <FanAction variant="neutral" onClick={() => { setPrevious({ key: r.ownerKey, items: comments }); setCursor(r.data!.nextCursor ?? undefined); }}>{t.more}</FanAction>}
    <FanDialog open={reporting !== null} onOpenChange={open => { if (!open) setReporting(null); }} size="sm" title={b.report} closeLabel={fanUiText(locale, "close")} primary={{ label: b.report, onClick: () => { void report(); }, loading: actionBusy, disabled: !reporting?.reason.trim() }} secondary={{ label: t.cancel, onClick: () => setReporting(null) }}>
      <label className={detailStyles.commentLabel} htmlFor={`${postId}-report`}>{b.reason}</label>
      <textarea id={`${postId}-report`} className={detailStyles.reportReason} value={reporting?.reason ?? ""} onChange={event => setReporting(current => current && { ...current, reason: event.target.value })} maxLength={1000} rows={3} />
    </FanDialog>
  </section>;
}
