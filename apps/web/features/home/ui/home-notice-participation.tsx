"use client";

import { MemberAvatar } from "@/features/profile/ui/avatar";
import { useId, useRef, useState } from "react";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { useByUsSession } from "@/components/byus-session-provider";
import { fanLoginHref } from "@/components/login-href";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanDialog } from "@/components/fan-ui/fan-dialog";
import { groupCommentCopy } from "@/features/groups/ui/group-comment-copy";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { MessageCircle } from "@/components/fan-ui/fan-icons";
import { fanListTime } from "@/features/groups/ui/fan-list-time";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { useContentMutation } from "@/features/content-safety/ui/use-content-mutation";
import { CommentComposer } from "@/features/fan-posts/ui/fan-post-detail";
import { PostReactions, applyReaction, type PostReactionChoice, type PostReactionState } from "@/features/fan-posts/ui/post-reactions";
import { PostShareAction } from "@/features/fan-posts/ui/post-share-action";
import { WAVE_ROUND_TWO_NOTICE } from "@/features/wave-volunteer/meetings";
import { postReactionCopy } from "@/features/fan-posts/ui/post-reaction-copy";
import { GuestCommentBox } from "@/features/fan-posts/ui/guest-comment-box";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { homeNoticeParticipationSchema, homeNoticeCommentPageSchema, homeNoticeCommentWriteSchema, type HomeNoticeReward } from "../domain/home-notice-participation";
import detailStyles from "@/features/fan-posts/ui/post-detail.module.css";
import styles from "./home-notice-participation.module.css";
import { useAnchorSettle } from "./use-anchor-settle";

const parseParticipation = (value: unknown) => homeNoticeParticipationSchema.parse(value);
const parseComments = (value: unknown) => homeNoticeCommentPageSchema.parse(value);
/** `returnPath`: where sign-in comes back to when the block sits outside the notice detail (the mission book on /follow).
 * `reactions={false}`: no like/dislike buttons (the mission book's like is the event like above); share and comments stay.
 * `share={false}`: no share button (the meeting home puts it beside the title).
 * `commentCount`: a comment-count pill in the reaction row that jumps to the comments (pop-up tour page, Figma 17:2649).
 * `onReward`: what a like or a comment paid, with the button that earned it; `onShared`: a share finished. */
type Props = { slug: string; title: string; locale: AppLocale; returnPath?: string; reactions?: boolean; share?: boolean; guestBox?: boolean; commentCount?: boolean;
  onReward?: (reward: HomeNoticeReward, origin: HTMLElement | null) => void; onShared?: () => void };

export function HomeNoticeParticipation(props: Props) {
  const auth = useByUsAuth(), session = useByUsSession();
  const scope = `${props.slug}:${props.locale}:${auth.ready}:${auth.authenticated}:${session.ownerId ?? auth.user?.id}:${session.generation}`;
  return <Participation key={scope} {...props} />;
}

function Participation({ slug, title, locale, returnPath, reactions = true, share = true, guestBox = false, commentCount = false, onReward, onShared }: Props) {
  const auth = useByUsAuth(), copy = contentCopy(locale), rc = postReactionCopy(locale), fieldId = useId();
  const base = `/api/notices/${encodeURIComponent(slug)}`;
  useAnchorSettle("comments");
  const [cursor, setCursor] = useState<string | null>(null);
  const participation = useCommunityResource(`${base}/participation`, parseParticipation, false);
  const comments = useCommunityResource(`${base}/comments?locale=${toContentLocale(locale)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, parseComments, false);
  const mutation = useContentMutation(locale);
  const [optimistic, setOptimistic] = useState<{ base: unknown; state: PostReactionState } | null>(null);
  const [invalidResponse, setInvalidResponse] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const draft = useRef("");
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const returnBase = returnPath ?? `/notices/${slug}`;
  // Signing in from the comment box or a like comes back to the comments, not to the top of the page.
  const returnTo = `${returnBase}${returnBase.includes("?") ? "&" : "?"}locale=${locale}#comments`;
  const loginHref: string = fanLoginHref(locale, returnTo);
  const data = participation.state.status === "ready" ? participation.state.data : null;
  const reaction = optimistic?.base === data ? optimistic.state : data;
  const refresh = () => { participation.retry(); comments.retry(); };
  const actionsRef = useRef<HTMLDivElement>(null);

  async function react(choice: PostReactionChoice) {
    if (!data || !reaction || mutation.busy) return;
    setInvalidResponse(false);
    setOptimistic({ base: data, state: applyReaction(reaction, choice) });
    const result = await mutation.request(`${base}/reaction`, "PUT", { reaction: choice });
    const parsed = homeNoticeParticipationSchema.safeParse(result);
    if (parsed.success) { setOptimistic({ base: data, state: parsed.data }); if (parsed.data.reward) onReward?.(parsed.data.reward, actionsRef.current); }
    else { setOptimistic(null); if (result) setInvalidResponse(true); }
  }
  async function submit(value: string) {
    const body = value.trim();
    if (!body || mutation.busy) return false;
    setInvalidResponse(false);
    if (!attempt.current || attempt.current.body !== body) attempt.current = { body, key: crypto.randomUUID() };
    const result = await mutation.request(`${base}/comments`, "POST", { body, idempotencyKey: attempt.current.key });
    const written = homeNoticeCommentWriteSchema.safeParse(result);
    if (!written.success) { if (result) setInvalidResponse(true); return false; }
    if (written.data.reward) onReward?.(written.data.reward, document.getElementById(fieldId));
    draft.current = ""; attempt.current = null; setCursor(null); refresh();
    return true;
  }
  async function remove(id: string) {
    if (await mutation.request(`/api/home-notice-comments/${id}`, "DELETE")) { setRemovingId(null); refresh(); }
  }
  const error = mutation.error || (invalidResponse ? copy.failed : "");
  const actions = <div className={styles.actions} ref={actionsRef}>
      {reactions && reaction && <PostReactions {...reaction} likeOnly={slug === WAVE_ROUND_TWO_NOTICE} noDislike={commentCount} compact={commentCount} locale={locale} busy={mutation.busy || !auth.ready} loginHref={auth.ready && !auth.authenticated ? loginHref : undefined} onChange={choice => void react(choice)} />}
      {commentCount && data && <FanAction href="#comments" variant="neutral" size="sm" leadingIcon={<FanIcon icon={MessageCircle} size={16} />} ariaLabel={`${copy.comments} ${data.commentCount.toLocaleString(locale)}`}>{data.commentCount.toLocaleString(locale)}</FanAction>}
      {share && <PostShareAction title={title} locale={locale} contentType="notice" onShared={onShared} />}
    </div>;
  return <section className={styles.participation} data-home-notice-participation="">
    <FanDialog open={removingId !== null} onOpenChange={open => { if (!open) setRemovingId(null); }} alert size="sm" title={groupCommentCopy(locale).deleteTitle} closeLabel={copy.cancel}
      primary={{ label: copy.delete, variant: "danger", loading: mutation.busy, onClick: () => { if (removingId) void remove(removingId); } }}
      secondary={{ label: copy.cancel, onClick: () => setRemovingId(null) }}>{null}</FanDialog>
    {(share || reactions) && actions}
    {participation.state.status === "loading" ? <FanSkeletonRows rows={1} /> : participation.state.status === "error" || participation.refreshFailed ? <p role="status">{copy.failed} <FanAction variant="text" onClick={participation.retry}>{copy.retry}</FanAction></p> : null}
    {error && <p role="alert">{error}{mutation.failure === "auth" && <FanAction href={loginHref} variant="text">{copy.login}</FanAction>}</p>}
    <section id="comments" className={styles.comments} aria-labelledby={`${fieldId}-heading`}>
      <FanHeading as="h2" id={`${fieldId}-heading`}>{copy.comments}{data ? ` ${data.commentCount.toLocaleString(locale)}` : ""}</FanHeading>
      {auth.ready && (auth.authenticated ? <CommentComposer fieldId={fieldId} locale={locale} readDraft={() => draft.current} onDraft={(_, value) => { draft.current = value; }} replyTarget={null} gated={false} gate={null} busy={mutation.busy} error={null} onGate={() => {}} onSubmit={submit} onCancel={() => {}} showRewards={false} /> : guestBox ? <GuestCommentBox locale={locale} href={loginHref} /> : <div className={detailStyles.commentForm}>
        <Link className={detailStyles.guestField} href={loginHref as Route}>{rc.placeholder}</Link>
        <div className={detailStyles.commentTools}><FanAction href={loginHref} variant="neutral" size="sm">{copy.login}</FanAction></div>
      </div>)}
      {comments.state.status === "loading" ? <FanSkeletonRows rows={2} variant="member" /> : comments.state.status === "error" ? <p role="status">{copy.failed} <FanAction variant="text" onClick={comments.retry}>{copy.retry}</FanAction></p> : <>
        {comments.refreshFailed && <p role="status">{copy.failed} <FanAction variant="text" onClick={comments.retry}>{copy.retry}</FanAction></p>}
        <ul className={styles.list}>{comments.state.data.items.map(comment => <li key={comment.id} data-row="comment">
          <div className={styles.meta}><MemberAvatar src={comment.author.avatarUrl} size={32} member={{ kind: "home_notice_comment", id: comment.id }} /><strong>{comment.author.nickname}</strong><time dateTime={comment.createdAt}>{fanListTime(comment.createdAt, locale)}</time>{comment.isOwner && <FanAction variant="text" disabled={mutation.busy} onClick={() => setRemovingId(comment.id)}>{copy.delete}</FanAction>}</div>
          <p className={styles.body}>{comment.body}</p>
        </li>)}</ul>
        {(cursor || comments.state.data.nextCursor) && <nav className={styles.pagination} aria-label={copy.comments}>{cursor && <FanAction variant="text" onClick={() => setCursor(null)}>{copy.newest}</FanAction>}{comments.state.data.nextCursor && <FanAction variant="text" onClick={() => setCursor(comments.state.status === "ready" ? comments.state.data.nextCursor : null)}>{copy.older}</FanAction>}</nav>}
      </>}
    </section>
  </section>;
}
