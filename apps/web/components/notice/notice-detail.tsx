"use client";
import { z } from "zod";
import { ArrowLeft } from "lucide-react";
import Link from "../fan-ui/hover-prefetch-link";
import { useSearchParams } from "next/navigation";
import { sanitizeReturnTo } from "@/components/login-intent";
import { type AppLocale, toContentLocale } from "@/i18n/locales";
import { messages } from "@/i18n/catalogs/app__c___slug___notices___noticeSlug___page";
import { translate } from "@/i18n/messages";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";
import { noticeSchema } from "@/features/fan-posts/domain/content";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";
import { useOpenEarn } from "@/features/dukjil/ui/use-open-earn";
import { NoticeComments } from "@/features/fanpage/ui/notice-comments";
import { ContentActions } from "@/features/content-safety/ui/content-actions";
import { parseNoticeDocument } from "@/server/notice/notice-domain";
import { TranslatedText } from "@/features/content-safety/ui/use-automatic-translation";

import { PostDetailHeader } from "@/features/fan-posts/ui/post-detail-header";
import { NoticeBody, NoticeTitle, NoticeTranslation, NoticeTranslationControl } from "./notice-body";
import { OriginalMark } from "@/features/content-safety/ui/original-content";
import { originalContentProps } from "@/i18n/hangul";
import { NoticeReactions } from "./notice-reactions";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSkeleton, FanSkeletonStatus } from "@/components/fan-ui/fan-skeleton";
import { useFanWide } from "@/components/fan-ui/fan-dialog";
import { DukjilProvider } from "@/features/dukjil/ui/dukjil-provider";
import { PostItemsProvider, PostItemsDiscovery, PostItemsSection, PostOriginalLink, usePostItemsInfo } from "@/features/post-items/ui/post-items";
import type { PostCreator } from "@/features/post-items/ui/creator-comment";
import { postItemCopy } from "@/i18n/catalogs/features__post-items";
import { hasPhoto, splitSourceLine } from "@/features/post-items/domain/source-line";
import { sourcePlatform } from "./source-cover";
import { itemSourceHref } from "@/features/post-items/domain/post-items";
import { splitLeadMedia } from "@/features/post-items/domain/lead-media";
import { PostLeadMedia } from "@/features/post-items/ui/lead-media";
import { useDailyRelease } from "@/features/daily/ui/daily-release";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import { DailyDetail } from "@/features/daily/ui/daily-detail";
import { MyPostEntry } from "@/features/daily/ui/my-posts";
import styles from "./notice-detail.module.css";

const parseNotice = (value: unknown) => { const item = noticeSchema.parse(value); return { ...item, body: parseNoticeDocument(item.body) }; };
const parseRecent = (value: unknown) => z.object({ notices: z.array(noticeSchema.omit({ body: true })), nextCursor: z.string().nullable() }).parse(value);
export type InitialNotice = ReturnType<typeof parseNotice>;
const documentPlainText = (node: { text?: string; content?: readonly unknown[] }): string => (node.text ?? (node.content as { text?: string }[] | undefined)?.map(documentPlainText).join(" ") ?? "").trim();
/** `initialNotice` is the public notice as a guest reads it, so the text is in the server HTML; the reader's own read replaces it. */
export function NoticeDetail({ slug, noticeSlug, locale, officialPostLabel, creator, initialNotice }: { slug: string; noticeSlug: string; locale: AppLocale; officialPostLabel?: string; /** Whose page it is, for the note under an item or a place. */ creator?: PostCreator; initialNotice?: InitialNotice }) {
  const copy = contentCopy(locale), base = `/api/celebrities/${slug}/notices`;
  const requestedReturn = useSearchParams().get("returnTo"), safeReturn = sanitizeReturnTo(requestedReturn);
  const returnTo = requestedReturn && (safeReturn !== "/" || requestedReturn === "/") ? safeReturn : `${creatorHomeHref(slug)}?tab=notice&locale=${locale}`;
  const detail = useCommunityResource(`${base}/${noticeSlug}?locale=${toContentLocale(locale)}`, parseNotice);
  const recent = useCommunityResource(`${base}?locale=${toContentLocale(locale)}&limit=6`, parseRecent);
  // The reader's own read, not the server's guest copy: a members-only notice that did not open asks nothing.
  useOpenEarn("notice", detail.state.status === "ready" ? detail.state.data.id : undefined, locale);
  const format = (value: string) => new Intl.DateTimeFormat(locale, { calendar: "gregory", dateStyle: "long", timeStyle: "short", timeZone: "Asia/Seoul", hour12: locale !== "ko" }).format(new Date(value));
  // Official posts only: the items of what the creator wore, ate, used and visited. None (or a failed read) leaves the post as it is.
  const { info: itemInfo, loading: itemsLoading } = usePostItemsInfo(slug, noticeSlug, locale);
  const wide = useFanWide();
  const related = recent.state.status === "ready" ? recent.state.data.notices.filter(item => item.slug !== noticeSlug).slice(0, 5) : [];
  const notice = detail.state.status === "ready" ? detail.state.data : detail.state.status === "error" ? null : initialNotice ?? null;
  const body = notice?.body;
  const showItemsLoading = itemsLoading && notice?.postType === "artist_post";
  const sourceLine = itemInfo && body ? splitSourceLine(body as never) : null;
  const sourceHref = itemInfo ? itemSourceHref(itemInfo) ?? sourceLine?.href ?? null : null;
  // With items, the address line at the end of the post becomes the "view original" button under the list.
  const textBody = itemInfo && sourceLine && sourceHref === sourceLine.href ? sourceLine.rest as NonNullable<typeof body> : body;
  // An official post opens with its first photo, or the mirrored cover of its video, in a media column of its own (Figma v3 18:726 · 18:1188).
  // The cover rides on the address line of the stored copy, which the line above may have moved to "view original".
  const split = notice?.postType === "artist_post" && textBody && body ? splitLeadMedia(textBody as never, body as never) : null;
  const lead = split?.lead ?? null;
  const shownBody = lead ? split!.rest as NonNullable<typeof body> : textBody;
  // A public post brought over from Instagram or TikTok names where it was written (Figma 18:766); any other notice keeps its kind and audience.
  const originalHref = sourceHref ?? (lead?.kind === "cover" ? lead.href : null);
  const platform = notice?.postType === "artist_post" && notice.visibility === "public" && originalHref ? sourcePlatform(originalHref) : null;
  // A post with a lead picture keeps the right column for the details card alone (Figma 18:1169); its recent notices follow the post, below the comments.
  const details = Boolean(itemInfo) || showItemsLoading;
  const columns = lead ? details : related.length > 0;
  // 1024+: the details card leads the right column; narrower, it sits under the post text.
  const inRail = wide && columns;
  const recentList = related.length > 0 && <aside className={`${styles.recent} ${lead ? styles.recentBelow : ""}`} aria-labelledby="recent-notices"><h2 id="recent-notices">{locale === "ko" ? "최근 공지" : translate(locale, messages.mc51097f53111, "Recent Notices")}</h2>{related.map(item => <Link key={item.id} data-original-scope="" href={`/c/${slug}/notices/${item.slug}?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}`}><FanText as="strong" role="item" {...originalContentProps(item.title, locale)}>{item.title}</FanText><FanText role="meta">{originalContentProps(item.title, locale)["data-original-content"] === "" && <><OriginalMark kind="original" locale={locale} bare /> · </>}{format(item.publishedAt)}</FanText></Link>)}</aside>;
  const dailyOn = useDailyRelease();
  if (dailyOn && returnTo.startsWith("/daily") && notice && lead) {
    const caption = shownBody ?? notice.body;
    return <PostItemsProvider info={itemInfo} loading={showItemsLoading} locale={locale} hasPhoto={false} creator={creator} sheetItems dailyBuy>
      <NoticeTranslation title={notice.title} document={caption} locale={locale}>
        <DailyDetail slug={slug} noticeSlug={noticeSlug} locale={locale} creator={creator} publishedAt={notice.publishedAt} returnTo={returnTo}
          back={<FanAction href={returnTo} variant="text" leadingIcon={<ArrowLeft />}><span data-back-label="">{copy.back}</span></FanAction>}
          media={<><PostLeadMedia lead={lead} locale={locale} original /><PostOriginalLink sourceHref={originalHref} locale={locale} /></>}
          title={className => <NoticeTitle locale={locale} className={className} />}
          source={<>{officialPostLabel ?? postItemCopy(locale)("officialPost")}{platform && <> · {platform}</>}</>}
          translation={<NoticeTranslationControl locale={locale} />}
          menu={<ContentActions targetType="notice" targetId={notice.id} locale={locale} canBlock={false} onChanged={detail.retry} />}>
          {/* The title is often the whole caption; the text is drawn again only when it says more than the title. */}
          {documentPlainText(caption) !== notice.title.trim() && <NoticeBody document={caption} locale={locale} />}
          <DukjilProvider slug={slug} locale={locale}>
            <NoticeReactions slug={slug} noticeSlug={noticeSlug} title={notice.title} locale={locale} />
            <PostItemsDiscovery creatorName={creatorName(slug, locale, creator?.name ?? slug)} action={<MyPostEntry slug={slug} noticeSlug={noticeSlug} locale={locale} />} />
            <NoticeComments slug={slug} noticeSlug={noticeSlug} locale={locale} welcome={false} />
          </DukjilProvider>
        </DailyDetail>
      </NoticeTranslation>
    </PostItemsProvider>;
  }
  return <div className={`${styles.page} ${columns || lead ? styles.withRecent : styles.standalone} ${lead ? styles.leadPage : ""}`}>
    <div className={styles.back} data-figma-node="18:1187 122:2045"><FanAction href={returnTo} variant="text" leadingIcon={<ArrowLeft />}><span className={styles.backLabel}>{copy.back}</span></FanAction></div>
    {!notice ? detail.state.status === "error" ? <p role="alert">{copy.unavailable}<FanAction variant="text" onClick={detail.retry}>{copy.retry}</FanAction></p> : <div aria-busy="true"><FanSkeletonStatus locale={locale} /><FanSkeleton width="60%" height={32} /><FanSkeleton shape="block" height={160} /></div> :
      <div className={`${styles.layout} ${columns ? styles.relatedLayout : ""} ${lead ? styles.leadLayout : ""}`} data-rail={lead && columns ? "" : undefined} data-figma-node={lead ? "18:725 118:893" : undefined}>
        {/* The post's 번역·원문 button (top of the post) covers the title mark and the body below it. */}
        <PostItemsProvider info={itemInfo} loading={showItemsLoading} locale={locale} hasPhoto={!lead && Boolean(body && hasPhoto(body as never))} creator={creator} placeInRail={inRail}>
        {lead && <PostLeadMedia lead={lead} locale={locale} />}
        <article className={`${styles.article} ${notice.postType === "artist_post" ? styles.official : ""}`} data-original-scope="" data-figma-node={lead ? "18:769 18:1231 118:160" : undefined}>
          <NoticeTranslation title={notice.title} document={shownBody ?? notice.body} locale={locale}>
          <PostDetailHeader kicker={platform ? <>{officialPostLabel ?? postItemCopy(locale)("officialPost")} · {platform}</> : <>{notice.postType === "artist_post" ? officialPostLabel ?? copy.artistPost : copy.notice} · {copy[notice.visibility]}</>} renderTitle={className => <NoticeTitle locale={locale} className={className} />} createdAt={notice.publishedAt} locale={locale}
            translation={<NoticeTranslationControl locale={locale} />} menu={<ContentActions targetType="notice" targetId={notice.id} locale={locale} canBlock={false} onChanged={detail.retry} />} />
          {detail.refreshFailed && <p role="status">{copy.failed}<FanAction variant="text" onClick={detail.retry}>{copy.retry}</FanAction></p>}
          <NoticeBody document={shownBody ?? notice.body} locale={locale} />
          </NoticeTranslation>
          {!inRail && <PostItemsSection sourceHref={sourceHref} />}
          <DukjilProvider slug={slug} locale={locale}>
          <NoticeReactions slug={slug} noticeSlug={noticeSlug} title={notice.title} locale={locale} />
          <NoticeComments slug={slug} noticeSlug={noticeSlug} locale={locale} welcome={notice.kind === "welcome"} />
          </DukjilProvider>
        </article>
        {columns && (inRail || !lead) && <div className={styles.rail} data-details={inRail && details ? "" : undefined}>
          {inRail && <PostItemsSection sourceHref={sourceHref} placement="rail" />}
          {!lead && recentList}
        </div>}
        {lead && recentList}
        </PostItemsProvider>
      </div>}
  </div>;
}
