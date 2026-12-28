"use client";
import { OriginalAwareText } from "@/features/content-safety/ui/original-content";
import { untypedRouter } from "@/lib/navigation/untyped";
import { useGroupsRelease } from "@/features/groups/ui/groups-release";
import { ArrowUpRight, Play, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { discoveryCopy } from "@/i18n/catalogs/features__fan_posts__discovery";
import type { PublishedCelebrity } from "@/server/content/content-domain";
import type { Route } from "next";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { useByUsSession } from "@/components/byus-session-provider";
import { ContentAssetImage } from "@/features/content-safety/ui/content-asset";
import { officialMediaPageSchema } from "../domain/official-media";
import type { ContentAsset } from "@/features/fan-posts/domain/content";
import { z } from "zod";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanScrollRow } from "@/components/fan-ui/fan-scroll-row";
import { instagramMediaSchema } from "@/server/instagram/model";
import { liveEventResponseSchema } from "@/features/live/domain/live-event";
import { isRecordedReplayUrl } from "@/features/live/domain/live-watch-link";
import { boardHref } from "@/features/fanpage/domain/board-navigation";
import { chzzkFeedSchema, CHZZK_CREATOR_SLUG, CHZZK_CHANNEL_ID } from "@/features/fanpage/domain/chzzk-posts";
import { useNewsSource } from "@/features/fanpage/ui/use-news-source";
import { ParticipationState } from "@/features/schedules/ui/participation-ui";
import { participationCopy } from "@/i18n/catalogs/features__schedules__ui__participation";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { feedCopy } from "@/i18n/catalogs/features__fan_posts__feed";
import { messages as newsMessages } from "@/i18n/catalogs/features__fanpage__ui__chzzk-posts";
import { translate } from "@/i18n/messages";
import { FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanSkeleton, FanSkeletonStatus } from "@/components/fan-ui/fan-skeleton";
import { galleryTitle, viewAllText } from "./gallery-copy";
import { shortsTitle } from "@/features/home/ui/home-shorts-copy";
import styles from "@/features/schedules/ui/participation.module.css";
import mediaStyles from "./creator-media-panel.module.css";
import { MediaThumbnail } from "./media-thumbnail";
import { isShortformVideoUrl, youtubeVideoId } from "../domain/video-thumbnail";

export type CreatorMediaSelection = { id: string; kind: "photos" | "videos" | "replays"; title: string; image: string | null; asset?: ContentAsset | null; href: string; videoSourceHref?: string; date: string; slug?: string; source?: string; live?: boolean };
type Media = CreatorMediaSelection;
const key = (item: Media) => item.id;
const mediaIdentity = (item: Media) => {
  const href = item.videoSourceHref ?? item.href;
  return youtubeVideoId(href) || `${href}:${item.image ?? item.asset?.id}`;
};
const parseOfficial = (value: unknown) => officialMediaPageSchema.parse(value);
const parseInstagram = (value: unknown) => ({ items: z.object({ items: z.array(instagramMediaSchema) }).parse(value).items.map((item): Media => ({ id: `instagram:${item.id}`, kind: item.mediaType === "VIDEO" ? "videos" : "photos", title: item.caption || (item.mediaType === "VIDEO" ? `@${item.sourceAccount.username}` : ""), image: item.imageUrl, href: item.permalink, date: item.timestamp })), nextCursor: null });
const parseChzzk = (value: unknown) => { const page = chzzkFeedSchema.parse(value); return { items: page.items.flatMap(item => item.images.map((image, index): Media => ({ id: `chzzk:${item.id}:${index}`, kind: "photos", title: item.text, image: image.url, href: `/community/post/${item.id}`, date: item.date }))), nextCursor: page.nextCursor }; };
const parseReplay = (value: unknown) => ({ items: z.object({ catalog: z.object({ replay: z.array(liveEventResponseSchema) }) }).parse(value).catalog.replay.filter(({ live }) => live.watch.available && live.watch.mode === "replay" && isRecordedReplayUrl(live.watch.provider, live.watch.url)).map(({ live }): Media => ({ id: `replay:${live.id}`, kind: "replays", title: live.title, image: live.heroImage.url, href: live.watch.url, date: live.endsAt ?? live.startsAt, slug: live.celebrity.slug })), nextCursor: null });

const parseLive=(value:unknown)=>({items:z.object({catalog:z.object({liveNow:z.array(liveEventResponseSchema)})}).parse(value).catalog.liveNow.filter(({live})=>live.watch.available).map(({live}):Media=>({id:`live:${live.id}`,kind:'videos',live:true,title:live.title,image:live.heroImage.url,href:live.watch.url,date:live.startsAt,slug:live.celebrity.slug})),nextCursor:null});
const playLabels: Record<AppLocale, string> = { ko: "재생", mn: "Тоглуулах", en: "Play", ja: "再生", "zh-Hans": "播放", "zh-Hant": "播放", es: "Reproducir", id: "Putar", vi: "Phát", th: "เล่น", pt: "Reproduzir", fr: "Lire",
  ru: "Играть"
 };

const closeLabels:Record<AppLocale,string>={ko:'닫기',mn: 'Хаах', en:'Close',ja:'閉じる','zh-Hans':'关闭','zh-Hant':'關閉',es:'Cerrar',id:'Tutup',vi:'Đóng',th:'ปิด',pt:'Fechar',fr:'Fermer',ru:'Закрыть'};
export function CreatorMediaPanel({ slug, locale, channelId = slug === CHZZK_CREATOR_SLUG ? CHZZK_CHANNEL_ID : null, socialLinks = [], preview = false, shortsOnly = false, onVideoSelect, onEmptyChange }: { slug: string; locale: AppLocale; channelId?: string | null; socialLinks?: PublishedCelebrity["socialLinks"]; preview?: boolean; shortsOnly?: boolean; onVideoSelect?:(media:CreatorMediaSelection)=>void; onEmptyChange?:(empty:boolean)=>void }) {
  const compact=useGroupsRelease();
  const c = participationCopy(locale), feed = feedCopy(locale), discovery = discoveryCopy(locale), router = useRouter(), pathname = usePathname(), search = useSearchParams();
  const requestedFilter = search.get("media");
  const filter = !preview && !compact && (requestedFilter === "photos" || requestedFilter === "videos" || requestedFilter === "replays") ? requestedFilter : "all";
  const [activeVideo, setActiveVideo] = useState<string | null>(null);
  const videoFrame = useRef<HTMLIFrameElement>(null),videoDialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(!compact){videoFrame.current?.focus();return;}const dialog=videoDialog.current;if(!dialog)return;if(activeVideo){if(!dialog.open){dialog.showModal();dialog.querySelector('button')?.focus();}}else if(dialog.open)dialog.close();},[activeVideo,compact]);
  function setFilter(value: "all" | Media["kind"]) {
    const query = new URLSearchParams(search.toString());
    if (value === "all") query.delete("media"); else query.set("media", value);
    untypedRouter(router).replace(`${pathname}?${query.toString()}#celebrity-content` as Route, { scroll: false });
  }
  // 숏폼 줄은 사진(CHZZK)과 긴 다시보기를 쓰지 않아 그 두 곳은 읽지 않는다.
  const shortsRowOnly = compact && preview && shortsOnly;
  const auth = usePrivy(), session = useByUsSession();
  const official = useNewsSource(`/api/celebrities/${encodeURIComponent(slug)}/media?locale=${toContentLocale(locale)}`, parseOfficial, key, { key: auth.ready && auth.authenticated ? `member:${session.ownerId ?? auth.user?.id}:${session.generation}` : "public", ready: !auth.ready || session.ready, getToken: async () => { if (!auth.ready || !auth.authenticated) return null; const token = await auth.getAccessToken(); if (!token) throw Error(); return token; } });
  const youtube = useNewsSource(socialLinks.some(link => link.platform === "youtube") ? `/api/celebrities/${encodeURIComponent(slug)}/youtube` : null, parseOfficial, key);
  const instagram = useNewsSource(socialLinks.some(link => link.platform === "instagram") ? `/api/celebrities/${encodeURIComponent(slug)}/instagram` : null, parseInstagram, key);
  const chzzk = useNewsSource(channelId && !shortsRowOnly ? `/api/celebrities/${encodeURIComponent(slug)}/chzzk` : null, parseChzzk, key);
  const creatorCatalog=`/api/live-events?locale=${toContentLocale(locale)}&creator=${encodeURIComponent(slug)}`;
  // The Wave LIVE catalog is read only by checked-in participants (it is the 'Live 방송' of the participant space), so the public gallery of the Wave page does not read it.
  const liveNow=useNewsSource(compact&&slug!=="kyaa-wave-fanpage"?creatorCatalog:null,parseLive,key);
  // The panel only shows this creator's replays. The Wave page is read through its own access check, so it stays out of the guest replay read.
  const replay = useNewsSource(shortsRowOnly?null:slug==="kyaa-wave-fanpage"?`/api/live-events?locale=${toContentLocale(locale)}`:creatorCatalog, parseReplay, key);
  const sources = [
    ...(compact&&(filter==="all"||filter==="videos")?[{name:"LIVE",resource:liveNow}]:[]),
    ...(filter !== "replays" ? [{ name: "kyaa", resource: official }, ...(socialLinks.some(link => link.platform === "instagram") ? [{ name: "Instagram", resource: instagram }] : [])] : []),
    ...(channelId && !shortsRowOnly && (filter === "all" || filter === "photos") ? [{ name: "CHZZK", resource: chzzk }] : []),
    ...(!shortsRowOnly && (filter === "all" || filter === "replays" || (compact && filter === "videos")) ? [{ name: c.replays, resource: replay }] : []),
    ...(socialLinks.some(link => link.platform === "youtube") && (filter === "all" || filter === "videos") ? [{ name: "YouTube", resource: youtube }] : []),
  ];
  const items: Media[] = [...liveNow.state.data.filter(item=>item.live&&item.slug===slug),...official.state.data.map(item => ({ ...item, source: "kyaa" })), ...instagram.state.data.map(item => ({ ...item, source: "Instagram" })), ...youtube.state.data.map(item => ({ ...item, source: "YouTube" })), ...chzzk.state.data.map(item => ({ ...item, source: "CHZZK", href: `https://chzzk.naver.com/${channelId}/community` })), ...replay.state.data.filter(item => item.slug === slug).map(item => ({ ...item, source: c.replays }))]
    .filter(item => filter === "all" || item.kind === filter || (compact && filter === "videos" && item.kind === "replays")).sort((a, b) => Date.parse(b.date) - Date.parse(a.date) || a.id.localeCompare(b.id));
  const overviewItems = compact ? [...items.filter(item => item.live), ...items.filter(item => !item.live && item.source === "kyaa"), ...items.filter(item => !item.live && item.source !== "kyaa")].filter((item, index, all) => all.findIndex(other => mediaIdentity(other) === mediaIdentity(item)) === index) : items;
  const sourceStatus = sources.map(({ name, resource }) => resource.state.status !== "ready" && !(compact && resource.state.status === "loading") && <div className={mediaStyles.sourceStatus} key={name} role={resource.state.status === "error" ? "alert" : "status"}><span><strong>{name}</strong> · {resource.state.status === "loading" ? c.loading : c.error}</span>{resource.state.status === "error" && <FanAction variant="text" onClick={resource.retry}>{c.retry}</FanAction>}</div>);
  const active=items.find(item=>item.id===activeVideo),activeId=active?youtubeVideoId(active.href):null;
  const playerDialog=compact?<dialog ref={videoDialog} className={mediaStyles.videoDialog} aria-label={active?.title??c.videos} data-source-part={active?.title} onClose={()=>setActiveVideo(null)}><header><strong data-source-text="">{active?.title}</strong><FanAction onClick={()=>videoDialog.current?.close()} leadingIcon={<X/>}>{closeLabels[locale]}</FanAction></header>{activeId&&<iframe ref={videoFrame} className={mediaStyles.player} title={active?.title??c.videos} data-source-part={active?.title} src={'https://www.youtube.com/embed/'+activeId+'?autoplay=1&playsinline=1&hl='+locale} allow='autoplay; encrypted-media; picture-in-picture; fullscreen' allowFullScreen referrerPolicy='strict-origin-when-cross-origin'/>}</dialog>:null;
  const gallery = preview && compact;
  // A cover that cannot be shown leaves its card out of the gallery (사용자 2026-11-12: never a bare frame with the source URL).
  const [uncovered, setUncovered] = useState<ReadonlySet<string>>(new Set());
  const { nextCursor: moreCursor, moreLoading, moreError } = official.state, loadMoreOfficial = official.loadMore;
  const nearEnd = useCallback(() => { if (moreCursor && !moreLoading && !moreError) loadMoreOfficial(); }, [moreCursor, moreLoading, moreError, loadMoreOfficial]);
  const hideUncovered = useCallback((id: string) => setUncovered(current => current.has(id) ? current : new Set(current).add(id)), []);
  const visibleOverview = overviewItems.filter(item => !uncovered.has(item.id));
  const thumbnailOnly = compact && !preview;
  // Without the groups release the creator galleries are thumbnail-only; titles, URLs and dates stay in the data and the accessible name.
  const plainThumbnails = !compact;
  function mediaCard(item: Media, index = -1) {
    const internal = item.href.startsWith("/");
    const mediaHref = item.videoSourceHref ?? item.href;
    const selectVideo = onVideoSelect && !internal && item.kind !== "photos" ? (event: React.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      onVideoSelect(item);
    } : undefined;
    const returnTo = preview ? `/${slug}?locale=${locale}` : boardHref(slug, locale, { section: "media", mediaFilter: filter === "all" ? undefined : filter });
    const href = internal ? `${item.href}?${new URLSearchParams({ locale, returnTo })}` : item.href;
    const inlineYoutube = (preview || compact) && item.kind !== "photos" ? youtubeVideoId(mediaHref) : null;
    const id = internal ? null : inlineYoutube;
    const leadingGalleryItem = gallery && index >= 0 && index < 2;
    const thumbnail = item.asset ? <ContentAssetImage asset={item.asset} locale={locale} alt={item.title} sourceAlt={Boolean(item.title)} loading={leadingGalleryItem ? "eager" : "lazy"} anonymousPreview={!auth.ready} failure={thumbnailOnly || plainThumbnails ? "icon" : "text"} onMissing={() => hideUncovered(item.id)} /> : <MediaThumbnail preferHighResolution title={item.title} key={`${item.image}:${item.href}`} image={item.image} href={mediaHref} kind={item.kind} source={item.source} locale={locale} priority={leadingGalleryItem} iconOnly={thumbnailOnly || plainThumbnails} onMissing={() => hideUncovered(item.id)} />;
    const captionless = item.kind === "photos" && !item.title;
    const captionlessLabel = thumbnailOnly ? item.title || `${c[item.kind]} · ${new Date(item.date).toLocaleDateString(locale)}` : captionless ? `${c.photos} · ${new Date(item.date).toLocaleDateString(locale)}` : undefined;
    const body = thumbnailOnly || captionless ? null : <span className={mediaStyles.cardBody}><strong>{item.title ? <OriginalAwareText text={item.title.slice(0, 120)} locale={locale} /> : c[item.kind]}</strong>{(!compact||!preview)&&<span className={mediaStyles.meta}>{item.source ? `${item.source} · ` : ""}{c[item.kind]}{!internal && <ArrowUpRight size={12} aria-hidden="true" />} · <time dateTime={item.date}>{new Date(item.date).toLocaleDateString(locale)}</time></span>}</span>;
    if (plainThumbnails) {
      const label = item.title ? item.title.slice(0, 120) : `${c[item.kind]} · ${new Date(item.date).toLocaleDateString(locale)}`;
      const external = { target: internal ? undefined : "_blank", rel: internal ? undefined : "noopener noreferrer", "data-outbound-kind": internal ? undefined : "external" };
      const portrait = item.kind !== "photos" && !youtubeVideoId(mediaHref);
      const sourcePart = item.title ? label : undefined;
      return <li key={item.id} data-row onClickCapture={selectVideo} data-media-kind={item.kind} data-media-tile={preview && item.kind === "videos" && portrait ? "portrait" : "square"} data-content-asset-card={item.asset ? true : undefined}>
        {item.asset ? <>{thumbnail}<a href={href} aria-label={label} data-source-part={sourcePart} {...external} /></> : <a href={href} aria-label={item.kind === "photos" ? label : `${playLabels[locale]} · ${label}`} data-source-part={sourcePart} {...external}>{thumbnail}{item.kind !== "photos" && <span className={mediaStyles.playIcon}><Play size={24} fill="currentColor" aria-hidden="true" /></span>}</a>}
      </li>;
    }
    // 숏폼 칸 9:16 (DESIGN.md 5-3, 제보 197372): the loaded cover's own shape decides (data-media-portrait/-landscape); the platform decides until then.
    return <li key={item.id} data-shortform={item.kind === "videos" && !item.live && isShortformVideoUrl(mediaHref) || undefined} data-video-mark={compact&&item.kind!=="photos"&&!item.live&&!inlineYoutube?true:undefined} onClickCapture={selectVideo} data-media-kind={item.kind} data-media-live={item.live||undefined} data-content-asset-card={item.asset ? true : undefined}>
      {item.asset ? <>{thumbnail}<a href={href} aria-label={captionlessLabel} data-source-part={item.title || undefined}>{body}</a></> : id ? <>{!compact&&activeVideo === item.id ? <iframe ref={videoFrame} className={mediaStyles.player} title={`${playLabels[locale]} · ${item.title}`} data-source-part={item.title} src={`https://www.youtube.com/embed/${id}?autoplay=1&playsinline=1&hl=${locale}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /> : <button type="button" className={mediaStyles.play} onClick={() => setActiveVideo(item.id)} aria-label={`${playLabels[locale]} · ${item.title}`} data-source-part={item.title}>{thumbnail}{item.live&&!thumbnailOnly&&<span className={mediaStyles.liveBadge}>● LIVE</span>}<span className={mediaStyles.playIcon}><Play size={24} fill="currentColor" aria-hidden="true" /></span></button>}{!gallery && !thumbnailOnly && <a href={href} target="_blank" rel="noopener noreferrer" data-outbound-kind="external">{body}</a>}</>
        : item.live ? <><a className={mediaStyles.play} href={href} target="_blank" rel="noopener noreferrer" aria-label={`${playLabels[locale]} · ${item.title}`} data-source-part={item.title} data-outbound-kind="external">{thumbnail}{!thumbnailOnly && <span className={mediaStyles.liveBadge}>● LIVE</span>}<span className={mediaStyles.playIcon}><Play size={24} aria-hidden="true"/></span></a>{!gallery && !thumbnailOnly && <a href={href} target="_blank" rel="noopener noreferrer" data-outbound-kind="external">{body}</a>}</> : internal && inlineYoutube
          ? <Link className={mediaStyles.play} href={href} prefetch={false} aria-label={`${feed.readPost} · ${item.title}`} data-source-part={item.title}>{thumbnail}<span className={mediaStyles.playIcon}><Play size={24} fill="currentColor" aria-hidden="true" /></span></Link>
          : <a href={href} aria-label={captionlessLabel} data-source-part={item.title || undefined} target={internal ? undefined : "_blank"} rel={internal ? undefined : "noopener noreferrer"} data-outbound-kind={internal ? undefined : "external"}>{thumbnail}{body}</a>}
      {compact&&item.kind!=="photos"&&!item.live&&!inlineYoutube&&<span className={mediaStyles.videoMark} aria-hidden="true"><Play size={12} fill="currentColor"/>{!thumbnailOnly && c.videos}</span>}
    </li>;
  }
  // Curated notice videos lead automatic uploads; duplicate recordings remain a single preview.
  // 숏폼 줄(shortsOnly): 사진과 긴 다시보기는 빼고 지금 방송과 세로 짧은 영상만 둔다. 나머지는 '전체 보기'의 갤러리에 그대로 있다.
  const shortsRow = (item: Media) => item.live || item.kind === "videos" && isShortformVideoUrl(item.videoSourceHref ?? item.href);
  const ordered = preview ? [...items.filter(item=>item.live), ...items.filter(item=>!item.live).filter(item => item.source === "kyaa"), ...items.filter(item => !item.live&&item.source !== "kyaa")].filter(item => !uncovered.has(item.id) && (!shortsRowOnly || shortsRow(item))) : [];
  const unique = ordered.filter((item, index) => ordered.findIndex(other => mediaIdentity(other) === mediaIdentity(item)) === index);
  // Nothing to show once every source answered (or every cover failed to open): the section is left out, not drawn empty or with an error line.
  const previewEmpty = preview && !unique.length && sources.every(source => source.resource.state.status === "ready");
  // The page around the panel owns the section and its tab; it learns here that there is nothing to draw.
  useEffect(() => { onEmptyChange?.(previewEmpty); }, [previewEmpty, onEmptyChange]);
  if (preview) {
    if (previewEmpty) return null;
    // 팬페이지·모임 홈: 사진·영상을 나누지 않는 갤러리 한 줄. 값이 오기 전에도 같은 자리를 차지한다.
    if (gallery) {
      const title = shortsOnly ? shortsTitle[locale] : galleryTitle(locale);
      const waiting = !unique.length && sources.some(source => source.resource.state.status === "loading");
      return <section className={mediaStyles.gallery} data-creator-media-preview={slug} data-outbound-campaign={slug} data-outbound-placement="content" aria-label={title} aria-busy={waiting || undefined}>
        <div className={mediaStyles.previewHeading}><FanSectionHeader title={title} action={{ label: viewAllText(locale), href: boardHref(slug, locale, { section: "media" }) }} /></div>
        {sourceStatus}
        {waiting ? <><FanScrollRow className={mediaStyles.galleryRail} locale={locale} aria-hidden="true">{[0, 1, 2, 3, 4, 5].map(index => <li key={index}><FanSkeleton shape="block" width="100%" height="100%" /></li>)}</FanScrollRow><FanSkeletonStatus locale={locale} /></> : <FanScrollRow className={mediaStyles.galleryRail} locale={locale} label={title} onNearEnd={nearEnd}>{unique.slice(0, 36).map(mediaCard)}</FanScrollRow>}
        {playerDialog}
      </section>;
    }
    return <div className={`${mediaStyles.preview} ${compact?mediaStyles.compactPreview:""}`} data-creator-media-preview={slug} data-outbound-campaign={slug} data-outbound-placement="content">
      {sources.some(source => source.resource.state.status !== "ready") && <div>{sourceStatus}</div>}
      {(compact?["videos","photos"] as const:["videos", "photos", "replays"] as const).map(kind => {
        const selected = unique.filter(item => item.kind === kind||(compact&&kind==="videos"&&item.kind==="replays")).slice(0, 3);
        return selected.length > 0 && <section key={kind} data-media-preview-kind={kind} aria-label={c[kind]}><div className={mediaStyles.previewHeading}><FanSectionHeader title={compact&&kind==="videos"?`${c.videos} · LIVE`:c[kind]} action={{ label: compact&&locale==="ko"?"전체 보기":c.more, href: boardHref(slug, locale, { section: "media", mediaFilter: compact ? undefined : kind }) }} /></div><ul className={`${styles.media} ${mediaStyles.grid} ${mediaStyles.previewGrid}`} data-thumbnail-only={plainThumbnails || undefined}>{selected.map(mediaCard)}</ul></section>;
      })}{playerDialog}
    </div>;
  }
  return <section className={`${mediaStyles.panel} ${compact ? mediaStyles.compactOverview : ""}`} data-creator-media={slug} data-outbound-campaign={slug} data-outbound-placement="content" aria-label={compact ? galleryTitle(locale) : `${c.photos} · ${c.videos}`}>
    <div className={mediaStyles.heading}><FanSectionHeader title={compact ? galleryTitle(locale) : `${c.photos} · ${c.videos}`} /></div>
    {!compact && socialLinks.length > 0 && <nav className={mediaStyles.channels} aria-label={discovery.officialChannels}><span>{discovery.officialChannels}</span>{socialLinks.map(link => <a key={link.platform} href={link.url} target="_blank" rel="noopener noreferrer" data-outbound-kind="social">{({ youtube: "YouTube", instagram: "Instagram", tiktok: "TikTok", chzzk: "CHZZK" })[link.platform]}<ArrowUpRight size={14} aria-hidden="true" /></a>)}</nav>}
    {!compact&&<div className={`${styles.tabs} ${mediaStyles.filters}`}>{(["all", "photos", "videos", "replays"] as const).map(value => <button type="button" key={value} aria-pressed={filter === value} onClick={() => setFilter(value)}>{c[value]}</button>)}</div>}
    {sourceStatus}
    {!visibleOverview.length && sources.every(source => source.resource.state.status === "ready") && <div className={mediaStyles.empty} role="status"><p>{socialLinks.length ? discovery.emptyMedia : c.empty}</p>{filter === "all" ? <FanAction variant="text" href={boardHref(slug, locale)}>{feed.feed}</FanAction> : <FanAction variant="text" onClick={() => setFilter("all")}>{locale === "ko" ? "전체 보기" : translate(locale, newsMessages.m3e5383762d51, "View all")}</FanAction>}</div>}
    {compact && !items.length && sources.some(source => source.resource.state.status === "loading") ? <><ul className={mediaStyles.mosaic} aria-hidden="true">{[0, 1, 2, 3].map(index => <li key={index}><FanSkeleton shape="block" width="100%" height="100%" /></li>)}</ul><FanSkeletonStatus locale={locale} /></> : <ul className={mediaStyles.mosaic} data-gallery-mosaic="">{visibleOverview.map(mediaCard)}</ul>}
    <div className={mediaStyles.moreActions}>
      {filter !== "replays" && official.state.nextCursor && <FanAction onClick={official.loadMore} disabled={official.state.moreLoading}>kyaa · {compact || !official.state.moreLoading ? c.more : c.loading}</FanAction>}
      {filter !== "replays" && official.state.moreError && <ParticipationState locale={locale} status="error" retry={official.loadMore} />}
      {(filter === "all" || filter === "photos") && chzzk.state.nextCursor && <FanAction onClick={chzzk.loadMore} disabled={chzzk.state.moreLoading}>CHZZK · {compact || !chzzk.state.moreLoading ? c.more : c.loading}</FanAction>}
      {(filter === "all" || filter === "photos") && chzzk.state.moreError && <ParticipationState locale={locale} status="error" retry={chzzk.loadMore} />}
    </div>
    {playerDialog}
  </section>;
}
