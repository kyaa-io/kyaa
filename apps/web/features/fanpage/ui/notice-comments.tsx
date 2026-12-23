"use client";
import { MemberAvatar } from "@/features/profile/ui/avatar";
import { EditedMark } from "@/features/fan-posts/ui/edited-mark";
import { CommentTime } from "@/components/relative-time";
import type { ReactNode } from "react";
import commentStyles from "@/features/fan-posts/ui/post-comments.module.css";
import { OwnedCommentActions } from "@/features/fan-posts/ui/owned-comment-actions";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { WAVE_FANPAGE_SLUG } from "../domain/wave-programs";
import { GroupArtistMark } from "@/features/groups/ui/group-artist-mark";
import { waveActivityNameNote } from "@/i18n/catalogs/features__fanpage__wave-privacy";
import { toContentLocale } from "@/i18n/locales";
import { messages as localizedMessages } from "@/i18n/catalogs/features__fanpage__ui__notice-comments";
import { translate } from "@/i18n/messages";
import type { AppLocale } from "@/i18n/locales";
import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { useRef, useState } from "react";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import { z } from "zod";
import { GuestCommentBox } from "@/features/fan-posts/ui/guest-comment-box";
import { AuthIntentLink } from "@/components/auth-intent-link";
import { commentAuthorSchema, commentsSchema } from "../domain/community";
import { FanSelectMenu } from "@/components/fan-ui/fan-select-menu";
import { FanText } from "@/components/fan-ui/fan-text";
import { useCommunityResource } from "./use-community-resource";
import { EarnBadgeCorner } from "@/features/dukjil/ui/earn-badge";
import { useDukjil } from "@/features/dukjil/ui/dukjil-provider";
import { registrationReward } from "@/features/fan-posts/domain/registration-reward";
import { showMissionRewardToast } from "@/features/fan-posts/ui/mission-reward-toast";
import { announceMissionSkip } from "@/features/fan-posts/ui/mission-skip-notice";
import { ContentActions, ContentTranslation } from "@/features/content-safety/ui/content-actions";
import previewStyles from "./fanpage.module.css";
import detailStyles from "./notice-comments.module.css";

const parseComments = (value: unknown) => commentsSchema.extend({ nextCursor: z.string().nullable(), author: commentAuthorSchema.optional() }).parse(value);
export function NoticeComments({ slug, noticeSlug, locale, preview = false, welcome = false, guestBox = false, returnTo, onPosted, onChanged }: { slug: string; noticeSlug: string; locale: AppLocale; preview?: boolean; welcome?: boolean; guestBox?: boolean; returnTo?: string; onPosted?: () => void; onChanged?: () => void }) {
  const auth = usePrivy();
  return <CommentsForOwner key={`${slug}:${noticeSlug}:${auth.user?.id ?? "guest"}`} {...{ slug, noticeSlug, locale, preview, welcome, guestBox, returnTo, onPosted, onChanged }} />;
}
function CommentsForOwner({ slug, noticeSlug, locale, preview, welcome, guestBox, returnTo, onPosted, onChanged }: { slug: string; noticeSlug: string; locale: AppLocale; preview: boolean; welcome: boolean; guestBox: boolean; returnTo?: string; onPosted?: () => void; onChanged?: () => void }) {
  const { authenticated, ready, getAccessToken } = usePrivy(), dukjil = useDukjil();
  const ko = locale === "ko";
  const styles = preview ? previewStyles : detailStyles;
  const Heading = preview ? "h3" : "h2";
  const [cursor, setCursor] = useState<string | null>(null);
  const resource = useCommunityResource(`/api/celebrities/${slug}/notices/${noticeSlug}/comments?locale=${toContentLocale(locale)}&fields=editable&limit=${preview ? 2 : 20}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, parseComments, true, false, false, true);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asOfficial, setAsOfficial] = useState(false);
  const attempt = useRef<{ body: string; asOfficial: boolean; key: string } | null>(null);
  const submitting = useRef(false);
  // The name a new comment goes out under. It keeps the last first page's answer while a later page loads.
  const [author, setAuthor] = useState<z.infer<typeof commentAuthorSchema> | null>(null);
  const loadedAuthor = resource.state.status === "ready" ? resource.state.data.author : undefined;
  if (loadedAuthor && JSON.stringify(loadedAuthor) !== JSON.stringify(author)) setAuthor(loadedAuthor);
  async function mutate() {
    if (submitting.current) return;
    submitting.current = true; setBusy(true); setError("");
    try {
      const token = await getAccessToken();
      if (!token) throw new Error();
      const trimmed = body.trim();
      const official = asOfficial && Boolean(author?.official);
      if (!attempt.current || attempt.current.body !== trimmed || attempt.current.asOfficial !== official) attempt.current = { body: trimmed, asOfficial: official, key: crypto.randomUUID() };
      const response = await fetch( `/api/celebrities/${slug}/notices/${noticeSlug}/comments`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ body: trimmed, idempotencyKey: attempt.current!.key, ...(official ? { asOfficial: true } : {}) }),
      });
      if (!response.ok) { setError(response.status === 429 ? (locale === "ko" ? "댓글은 잠시 후 다시 남겨 주세요." : translate(locale, localizedMessages.m3050bc7116ad, "Please wait before posting again.")) : (locale === "ko" ? "저장하지 못했어요. 다시 시도해 주세요." : translate(locale, localizedMessages.m22c6a29029bd, "Couldn't save. Please try again."))); return; }
        // The comment pays like a fan board comment: the answer says what was paid, or why nothing was.
        const posted: unknown = await response.json().catch(() => null), reward = registrationReward(posted);
        if (reward) { showMissionRewardToast(locale, "comment", reward); dukjil?.refresh(); } else announceMissionSkip(locale, "comment", posted);
        setBody(""); attempt.current = null; onPosted?.();
      onChanged?.();
      setCursor(null); resource.retry();
    } catch { setError(locale === "ko" ? "연결을 확인하고 다시 시도해 주세요." : translate(locale, localizedMessages.m0540c5d5c62d, "Check your connection and try again.")); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <section className={styles.comments} data-layout={guestBox ? "meeting" : undefined} aria-label={locale === "ko" ? "공지 댓글" : translate(locale, localizedMessages.m41ca49fe7bb8, "Notice comments")}>
    <div className={styles.sectionHeading}><Heading>{locale === "ko" ? "댓글" : translate(locale, localizedMessages.mf81f2c129730, "Comments")}{resource.state.status === "ready" ? ` ${resource.state.data.total}` : ""}</Heading>{preview && <Link href={`/c/${slug}/notices/${noticeSlug}?locale=${locale}#comments`}>{welcome ? (locale === "ko" ? "인사 남기기" : translate(locale, localizedMessages.m47ad8ca7cfd7, "Say hello")) : (locale === "ko" ? "댓글 전체 보기" : translate(locale, localizedMessages.m77a4109c4970, "All comments"))} →</Link>}</div>
    {/* Wave meeting home (Figma 58:665): the signed-out box sits right under the heading, above the list. */}
    {ready && !authenticated && guestBox && returnTo && <GuestCommentBox className={styles.guestBox} locale={locale} href={`/login?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}`} />}
    {resource.refreshFailed && <p role="status">{locale === "ko" ? "댓글을 불러오지 못했어요." : translate(locale, localizedMessages.m75ec2fbb186d, "Couldn't load comments.")} <button type="button" onClick={resource.retry}>{locale === "ko" ? "다시 시도" : translate(locale, localizedMessages.m7be9e2b0e04a, "Retry")}</button></p>}
    <div id={preview ? undefined : "comments"} className={preview ? undefined : styles.anchor}>
      {resource.state.status === "loading" ? <FanSkeletonRows rows={2} variant="member" /> : resource.state.status === "error" ? <p role="alert">{locale === "ko" ? "댓글을 불러오지 못했어요." : translate(locale, localizedMessages.m75ec2fbb186d, "Couldn't load comments.")} <button onClick={resource.retry}>{locale === "ko" ? "다시 시도" : translate(locale, localizedMessages.m7be9e2b0e04a, "Retry")}</button></p> : <>
        {resource.state.data.comments.length > 0 && <ul className={styles.commentList}>{resource.state.data.comments.map((comment) => {
          const header = (action: ReactNode) => <div className={commentStyles.header}><div className={styles.commentMeta}><strong>{comment.nickname}</strong>{(comment.artist || comment.isOfficial) && <GroupArtistMark locale={locale} />}<CommentTime value={comment.createdAt} locale={locale} />{comment.editedAt && <EditedMark locale={locale} />}</div><div className={commentStyles.headerAction}>{action}</div></div>;
          const body = <ContentTranslation sourceText={comment.body} targetType="notice_comment" targetId={comment.id} locale={locale}><p>{comment.body}</p></ContentTranslation>;
          return <li key={comment.id}><MemberAvatar src={comment.avatarUrl} size={preview ? 32 : 40} data-artist-avatar={comment.artist || comment.isOfficial || undefined} member={{ kind: "notice_comment", id: comment.id }} /><div>
          {comment.isOwner ? <OwnedCommentActions renderHeader={header} url={`/api/notice-comments/${comment.id}`} body={comment.body} locale={locale} refresh={() => { onChanged?.(); resource.retry(); }}>{body}</OwnedCommentActions> : <>{header(<ContentActions directReport targetType="notice_comment" targetId={comment.id} locale={locale} onChanged={resource.retry} />)}{body}</>}</div></li>;
        })}</ul>}
        {!preview && <div className={styles.pagination}>{cursor && <button onClick={() => setCursor(null)}>{locale === "ko" ? "최신 댓글" : translate(locale, localizedMessages.m787c23318977, "Newest")}</button>}{resource.state.data.nextCursor && <button onClick={() => { if (resource.state.status === "ready") setCursor(resource.state.data.nextCursor); }}>{locale === "ko" ? "이전 댓글" : translate(locale, localizedMessages.md95599a46ca8, "Older comments")}</button>}</div>}
      </>}
    </div>
    {ready && authenticated ? <form className={styles.commentForm} onSubmit={(event) => { event.preventDefault(); void mutate(); }}><label htmlFor={`comment-${noticeSlug}`}>{locale === "ko" ? "댓글 남기기" : translate(locale, localizedMessages.medde5c8acf8b, "Leave a comment")}</label><textarea id={`comment-${noticeSlug}`} value={body} onChange={(event) => setBody(event.target.value)} aria-describedby={[slug === WAVE_FANPAGE_SLUG ? `comment-note-${noticeSlug}` : null, error ? `comment-error-${noticeSlug}` : null].filter(Boolean).join(" ") || undefined} maxLength={1000} rows={preview ? 2 : 3} required disabled={busy} placeholder={locale === "ko" ? "함께 나누고 싶은 이야기를 남겨 주세요." : translate(locale, localizedMessages.macce2f00ffd7, "Share a thought with other fans.")} /><div>{slug === WAVE_FANPAGE_SLUG ? <small id={`comment-note-${noticeSlug}`}>{waveActivityNameNote[locale]}</small> : author?.official ? <FanSelectMenu label={ko ? "작성 이름" : translate(locale, localizedMessages.m6c1f0a9d4e27, "Post as")} value={asOfficial ? "official" : "personal"} onValueChange={(value) => setAsOfficial(value === "official")} active={asOfficial} disabled={busy} options={[{ value: "personal", label: author.name }, { value: "official", label: author.official.name }]} /> : author ? <FanText role="meta">{author.name}</FanText> : null}<EarnBadgeCorner action="comment" locale={locale}><button type="submit" className={styles.darkButton} disabled={busy || !body.trim()}>{busy ? (locale === "ko" ? "저장 중…" : translate(locale, localizedMessages.md971c1d51fcb, "Saving…")) : (locale === "ko" ? "등록" : translate(locale, localizedMessages.m80d2b610a85f, "Post"))}</button></EarnBadgeCorner></div></form> : ready ? guestBox && returnTo ? null : returnTo ? <Link className={styles.loginComment} href={`/login?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}`}>{locale === "ko" ? "로그인하고 댓글 남기기" : translate(locale, localizedMessages.ma981a032c0ac, "Log in to comment")}</Link> : <AuthIntentLink className={styles.loginComment} locale={locale} input={{ sourcePath: `/c/${slug}/notices/${noticeSlug}`, sourceQuery: `?locale=${locale}`, actionType: "OPEN_PASSPORT", targetType: "celebrity", targetId: slug }}>{locale === "ko" ? "로그인하고 댓글 남기기" : translate(locale, localizedMessages.ma981a032c0ac, "Log in to comment")}</AuthIntentLink> : null}

    {error && <p id={`comment-error-${noticeSlug}`} role="alert">{error}</p>}
  </section>;
}
