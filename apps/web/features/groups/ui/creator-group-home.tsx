"use client";
import {DukjilProvider} from "@/features/dukjil/ui/dukjil-provider";
import {CreatorAttendanceEntry} from "@/features/dukjil/ui/creator-attendance-entry";
import {useSearchParams} from "next/navigation";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import {FanPostRow} from '@/components/fan-ui/fan-post-row';
import {FanSurface} from '@/components/fan-ui/fan-surface';
import {feedItemThumbnail} from '@/features/fan-posts/domain/post-thumbnail';
import {FanSkeletonRows} from '@/components/fan-ui/fan-skeleton';
import {FanState} from '@/components/fan-ui/fan-state';
import {FanTabs,type FanTabItem} from '@/components/fan-ui/fan-tabs';
import {FanPagination} from '@/components/fan-ui/fan-pagination';
import {fanLoginHref} from '@/components/login-href';
import {EarnBadgeCorner} from '@/features/dukjil/ui/earn-badge';
import {BrandShopPreview} from '@/features/commerce/ui/brand-shop';
import {CheckinCorner} from '@/features/dukjil/ui/checkin-corner';
import {FanMissions} from '@/features/dukjil/ui/fan-missions';
import {JjinfanGauge} from '@/features/rankings/ui/jjinfan-gauge';
import {noPostsText,viewAllText} from '@/features/media/ui/gallery-copy';
import {useOptionalGroupPage} from './group-page-context';
import {useCompactHeader,useCompactHeaderKnown} from './group-page-menu';
import {useRef,useState,type ReactNode} from 'react';
import {WAVE_FANPAGE_SLUG} from '@/features/fanpage/domain/wave-programs';
import {isKpexSlug} from '@/features/kpex/domain';
import {dukjilText} from '@/features/dukjil/ui/dukjil-copy';
import {KpexBanner,KpexBrands,KpexCategories} from '@/features/kpex/ui/kpex-home-sections';
import {KpexTicketAlert} from '@/features/kpex/ui/kpex-ticket-alert';
import {KpexRailGroup,KpexScheduleCard} from '@/features/kpex/ui/kpex-rail';
import benefitStyles from './group-benefits.module.css';
import {WaveMeetingsSection} from '@/features/wave-volunteer/ui/wave-meetings-section';
import {useWaveStanding} from '@/features/wave-volunteer/ui/wave-meeting-parts';
import dynamic from 'next/dynamic';
import type {MySummary} from '@/features/my/domain/my-summary';
import {CreatorBoardFooter} from './creator-board-footer';
import {CreatorScheduleCard} from './creator-schedule-card';
import {CreatorGroupHomeAside} from './creator-group-home-aside';
import {boardCopy} from './board-copy';
import {managementCopy} from './management-copy';
import type {Route} from 'next';
import {BookOpen,Pencil,ArrowRight} from 'lucide-react';
// The section 전체 보기 arrow is the shared FanSectionHeader one (갤러리 above uses it), not lucide's heavier arrow.
import {FanAction} from '@/components/fan-ui/fan-action';
import {FanHeading} from '@/components/fan-ui/fan-heading';
import { FanSectionLink } from "@/components/fan-ui/fan-section-link";
import type {AppLocale} from '@/i18n/locales';
import {toContentLocale} from '@/i18n/locales';
import type {PublishedCelebrity} from '@/server/content/content-domain';
import {CreatorMediaPanel,type CreatorMediaSelection} from '@/features/media/ui/creator-media-panel';
import {useCommunityResource} from '@/features/fanpage/ui/use-community-resource';
import {feedPageSchema,type FeedItem} from '@/features/fan-posts/domain/feed';
import {boardHref} from '@/features/fanpage/domain/board-navigation';
import {feedCopy} from '@/i18n/catalogs/features__fan_posts__feed';
import {walletCopy} from '@/features/group-wallet/ui/copy';
import {groupsCopy} from './copy';
import {groupHomeCopy,fanStories} from './home-copy';
import {BannerSlot} from '@/components/banner-slot/banner-slot';
import {EventLikeCard} from '@/features/reaction/ui/event-like-card';
import {ReactionAction} from '@/features/reaction/ui/reaction-action';
import {CreatorCommerceHome,CreatorLiveSlot} from '@/features/commerce/ui/creator-commerce-home';
import styles from './groups.module.css';
import homeStyles from './creator-group-home.module.css';
import { creatorPageFigma } from './creator-page-figma';
// 브랜드 페이지에만 있는 행사 칸. 그 안의 게시판 글 렌더러(Tiptap)를 팬페이지 홈 묶음에 넣지 않는다.
const GroupBrandHomeEvent=dynamic(()=>import('./group-home-panels').then(module=>module.GroupBrandHomeEvent));
const parse=(v:unknown)=>feedPageSchema.parse(v);
export function CreatorGroupHome({celebrity,locale,channelId,passportId,owned,onVideoSelect,schedule}:{celebrity:PublishedCelebrity;locale:AppLocale;channelId:string|null;passportId?:string|null;owned?:MySummary['creators'][number];onVideoSelect?:(media:CreatorMediaSelection)=>void;schedule?:{label:string;note:string}}){
 const returnParam=useSearchParams()?.get('returnTo');
 const [attendanceOpen,setAttendanceOpen]=useState(false);
 const attendanceTrigger=useRef<HTMLElement|null>(null);
 const compact=useCompactHeader();
 const frame=useOptionalGroupPage(),groupPage=frame?.detail?.page,brand=celebrity.roles.includes('brand');
 const proofHref=groupPage&&!(groupPage.kind==='fan'&&groupPage.slug===celebrity.slug&&groupPage.celebrityId)?`/pages/groups/${groupPage.id}/missions?locale=${locale}`:`/${celebrity.slug}?tab=certifications&locale=${locale}${returnParam?`&returnTo=${encodeURIComponent(returnParam)}`:""}`,passportHref=passportId?`/passports/${passportId}?locale=${locale}`:`/${celebrity.slug}?locale=${locale}&tab=certifications`;
 const t=groupsCopy(locale),c=groupHomeCopy(locale),w=walletCopy(locale),b=boardCopy(locale),m=managementCopy(locale),[filter,setFilter]=useState<'all'|'notice'|'fans'>('all'),[page,setPage]=useState(1),[search,setSearch]=useState('');
 // 한 쪽은 10개다. '전체'는 공식 글(공지·아티스트 소식) 최신 5개와 팬 글 최신 5개를 따로 읽고, 한쪽이 모자라도 다른 쪽으로 채우지 않는다(대표 11/17 00:29).
 // N쪽도 각자 이어지는 자리부터 읽고, 쪽 수는 두 쪽 중 더 긴 쪽을 따른다.
 // kyaa wave: the stories are round 1's notices and its participants' posts, and their API answers only to checked-in participants (12/23), so nobody else reads them.
 const kpex=isKpexSlug(celebrity.slug),wave=celebrity.slug===WAVE_FANPAGE_SLUG,waveStanding=useWaveStanding(wave),fansLane=!wave||waveStanding==='joined';
 // 1024 이상은 오른쪽 칸이 본문 칸보다 336px 길어, 팬 글을 14줄(44px씩)로 늘려 높이를 맞춘다(제보 202108). 390은 7줄 그대로다.
 // 폭을 알기 전(하이드레이션)에는 팬 글을 읽지 않고 기다려, 틀린 개수로 한 번 더 읽지 않는다.
 const compactKnown=useCompactHeaderKnown(),widthPending=fansLane&&filter==='all'&&compactKnown===null;
 const laneLimit=(lane:0|1)=>filter!=='all'?10:lane===0?3:compactKnown===false?14:7;
 const feedUrl=(lane:0|1)=>{
  if(!fansLane||filter!=='all'&&lane===1||widthPending&&lane===1)return null;
  const notices=filter==='notice'||(filter==='all'&&lane===0);
  const query=new URLSearchParams({locale:toContentLocale(locale),source:notices?'official':'fans',limit:String(laneLimit(lane)),offset:String((page-1)*laneLimit(lane))});
  if(notices)query.set('news','notice');
  if(search)query.set('q',search);
  return `/api/celebrities/${encodeURIComponent(celebrity.slug)}/feed?${query}`;
 };
 const urls=[feedUrl(0),feedUrl(1)] as const,lanes=[useCommunityResource(urls[0],parse,true,false,false,true),useCommunityResource(urls[1],parse,true,false,false,true)] as const,returnTo=boardHref(celebrity.slug,locale);
 const states=lanes.map((lane,index)=>urls[index]?lane.state:widthPending&&index===1?{status:'loading' as const}:{status:'ready' as const,data:{items:[] as FeedItem[],nextCursor:null,total:undefined as number|undefined}}),failed=states.some(state=>state.status==='error');
 const feed=states[0]!.status==='ready'&&states[1]!.status==='ready'?{items:[...states[0]!.data.items,...states[1]!.data.items]}:null;
 // 공식 글은 바로 온다. 팬 글을 기다리는 동안 공식 글을 먼저 그리고 팬 글 자리만 골격으로 둔다. 순서는 다 온 뒤와 같다(공식 다음 팬).
 const officialFirst=!feed&&!failed&&states[0]!.status==='ready'&&states[0]!.data.items.length>0?states[0]!.data.items:null;
 // 다음 쪽을 읽는 동안에도 번호 줄은 마지막으로 센 쪽 수 그대로 둔다. 세지 못한 응답은 다음 쪽이 있는지만 안다.
 const pagerKey=`${celebrity.slug}|${locale}|${filter}|${search}`,[counted,setCounted]=useState({key:'',pages:1});
 if(states.every(state=>state.status==='ready')&&!lanes.some(lane=>lane.pending)){
  const pages=Math.max(1,...states.map((state,index)=>state.status!=='ready'||!urls[index]?1:state.data.total===undefined?page+(state.data.nextCursor?1:0):Math.ceil(state.data.total/laneLimit(index as 0|1))));
  if(counted.key!==pagerKey||counted.pages!==pages)setCounted({key:pagerKey,pages});
 }
 const pageCount=counted.key===pagerKey?counted.pages:null;
 const itemView=(item:FeedItem)=>{
  if(item.kind==='fan_post')return {title:item.body.split('\n')[0],name:item.author.nickname,artist:item.artist,date:item.createdAt,count:item.commentCount,href:`/c/${celebrity.slug}/community/${item.id}?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}`};
  if(item.kind==='notice')return {title:item.title,name:kpex?'KPEX':'kyaa',date:item.publishedAt,count:item.commentCount,href:`/c/${celebrity.slug}/notices/${item.slug}?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}`};
  if(item.kind==='chzzk')return {title:item.text,name:celebrity.name,date:item.date,count:0,href:`/c/${celebrity.slug}/updates/chzzk/${item.id}?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}`};
  return {title:item.body.split('\n')[0],name:item.nickname,artist:item.artist,date:item.createdAt,count:item.replyCount,href:`/c/${celebrity.slug}/community/${item.id}?source=cheer&locale=${locale}&returnTo=${encodeURIComponent(returnTo)}`};
 };
 const postRows=(items:FeedItem[])=><FanSurface as='div' appearance='list' className={homeStyles.rows}>{[...items.filter(item=>item.kind==='notice'),...items.filter(item=>item.kind!=='notice')].map(item=>{const row=itemView(item);return <FanPostRow key={`${item.kind}:${item.id}`} href={row.href} locale={locale} title={row.title||feedCopy(locale).readPost} titleIsUiCopy={!row.title} thumbnail={feedItemThumbnail(item)} notice={item.kind==='notice'} commentCount={row.count} likes={item.kind==='notice'?item.likeCount:undefined} views={item.kind==='notice'?item.viewCount:undefined} author={row.name} authorTier={item.kind === "fan_post" ? item.author.tier : undefined} authorStage={item.kind === "fan_post" ? item.author.stage : undefined} authorArtist={'artist' in row&&row.artist} reactedBy={item.kind==='fan_post'&&item.artistReacted?celebrity.name:undefined} time={row.date} density='home'/>;})}</FanSurface>;
 // kyaa wave's gallery (round 1's photos and videos) and its fan stories (round 1's notices and participants' posts) come from APIs that answer only to checked-in
 // participants of round 1 (12/23: a private event), so only they see those sections. The 모임 section above is public.
 const participantsOnly=(node:ReactNode)=>fansLane?node:null;
 const composeHref=String(boardHref(celebrity.slug,locale,{source:'fans',compose:true}));
 const writeHref:string=frame&&frame.ready&&!frame.authenticated?fanLoginHref(locale,composeHref):composeHref;
 const filters:FanTabItem[]=(['all','notice','fans'] as const).map(value=>({key:value,label:value==='all'?t.all:value==='notice'?b.notice:b.free,onSelect:()=>{setPage(1);setFilter(value);}}));
 const shortcuts = <nav className={`${styles.creatorShortcuts} ${homeStyles.shortcutRow}`} aria-label={c.activity} data-figma-node={kpex?'28:880 28:555':undefined} data-kpex={kpex||undefined}><CheckinCorner locale={locale} figmaNode={creatorPageFigma.attendancePoints}><FanAction figmaNode={creatorPageFigma.attendance} href={`/my/wallet?view=attendance&locale=${locale}`} onClick={event=>{if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.currentTarget.target||event.currentTarget.hasAttribute('download'))return;event.preventDefault();attendanceTrigger.current=event.currentTarget;setAttendanceOpen(true);}} leadingIcon={<span className={styles.shortcutStamp} data-art="stamp"/>}>{kpex?dukjilText(locale,'dukjilTileAttendance'):c.stamps}</FanAction></CheckinCorner><FanAction figmaNode={creatorPageFigma.passport} href={passportHref} leadingIcon={<BookOpen/>}>{w.passport}</FanAction></nav>;
 // 첫 행동 하나: 390은 출석·패스포트 줄 바로 위, 1440은 오른쪽 칸 맨 위(Figma 65:884 · 65:1109).
 // 서버 HTML 은 폭을 모른다. 폭을 알기 전에는 본문 칸과 오른쪽 칸에 둘 다 두고 CSS 가 폭에 맞는 하나만 보인다(첫 그림부터 제자리). 폭을 안 뒤에는 하나만 남는다.
 const firstLike = (narrow:boolean) => frame?.firstLike && frame.firstLike !== 'no' && compactKnown !== !narrow ? <div className={`${homeStyles.firstLike} ${narrow ? homeStyles.firstLikeNarrow : ''}`} data-first-like={frame.firstLike}><ReactionAction figmaNode="65:884 65:1109 65:1946 65:2228" slug={celebrity.slug} locale={locale} variant="event" firstVisit/></div> : null;
 // 큰 좋아요가 있는 홈의 글쓰기는 회색(높이 44), 없으면 분홍(48)이다. 서버 HTML·하이드레이션 동안은 둘 다 두고 첫 그림 전 표식이 하나만 보인다.
 const writeAction=(variant:'primary'|'secondary')=><FanAction href={writeHref} variant={variant} trailingIcon={<Pencil/>}>{m.write}</FanAction>;
 const aside=<CreatorGroupHomeAside shortcuts={!compact && (!brand || wave) ? <>{firstLike(false)}{shortcuts}</> : undefined} minimal={wave} celebrity={celebrity} schedule={schedule} slug={celebrity.slug} locale={locale} passportId={passportId} owned={owned}/>;
 // KPEX: the rail is the only child of the benefits screen's side column (.pSide), so that column's sticky rule holds it under the header (group-benefits.module.css .pSide:has(> :only-child)).
 return <DukjilProvider slug={celebrity.slug} locale={locale}><div className={styles.creatorHomeLayout} data-wave-brand={wave||undefined}><div className={`${styles.creatorHomeMain} ${homeStyles.main}`} data-kpex={kpex||undefined}>
  {firstLike(true)}
  {kpex&&<><KpexBanner locale={locale}/><KpexBrands locale={locale}/>{compact&&<KpexTicketAlert locale={locale}/>}<KpexCategories locale={locale}/></>}
  {celebrity.slug===WAVE_FANPAGE_SLUG&&<WaveMeetingsSection locale={locale} now={Date.now()}/>}
  <CreatorLiveSlot slug={celebrity.slug} locale={locale}/>
  <EventLikeCard slug={celebrity.slug} locale={locale}/>
  {brand&&groupPage&&<GroupBrandHomeEvent pageId={groupPage.id} locale={locale}/>}
  {participantsOnly(<CreatorMediaPanel onVideoSelect={onVideoSelect} slug={celebrity.slug} locale={locale} channelId={channelId} socialLinks={celebrity.socialLinks} preview shortsOnly={!wave}/>)}
  <BrandShopPreview slug={celebrity.slug} name={celebrity.name} locale={locale}/>
  {!brand&&<BannerSlot slot='fanpage_below_gallery' locale={locale}/>}
  <CreatorCommerceHome slug={celebrity.slug} locale={locale}/>
  {participantsOnly(<section className={homeStyles.stories} data-figma-node={kpex?'28:997 28:486':creatorPageFigma.stories}>
   <header className={homeStyles.storiesHeader}><FanHeading>{fanStories[locale]}</FanHeading><FanSectionLink href={returnTo}>{viewAllText(locale)}</FanSectionLink></header>
   <div className={homeStyles.toolbar}><FanTabs variant='chip' label={fanStories[locale]} current={filter} items={filters}/><EarnBadgeCorner action='post' locale={locale}>{!kpex&&frame?.firstLike==='pending'?<><span className={homeStyles.writeUnlessFirstLike}>{writeAction('primary')}</span><span className={homeStyles.writeIfFirstLike}>{writeAction('secondary')}</span></>:writeAction(kpex||frame?.firstLike==='yes'?'secondary':'primary')}</EarnBadgeCorner></div>
   {feed?<>{feed.items.length?postRows(feed.items):<FanState inline compact kind='empty' title={noPostsText(locale)}/>}</>:failed?<FanState inline compact kind='error' title={t.error} actions={<FanAction variant='text' onClick={()=>lanes.forEach(lane=>lane.retry())}>{t.retry}</FanAction>}/>:officialFirst?<>{postRows(officialFirst)}<FanSkeletonRows rows={5} variant='post'/></>:<FanSkeletonRows rows={5} variant='post'/>}
   {pageCount!==null&&(kpex?pageCount>1:Boolean(feed?.items.length)||page>1||pageCount>1)&&<FanPagination page={page} pageCount={pageCount} onPage={setPage} locale={locale} label={t.more}/>}
   {!kpex&&<CreatorBoardFooter searchLabel={t.search} onSearch={value=>{setPage(1);setSearch(value.normalize('NFC'));}}/>}
  </section>)}
  {!brand&&<BannerSlot slot='fanpage_second' locale={locale}/>}
  <div className={styles.mobileParticipation}>{compact&&<>{!kpex&&<JjinfanGauge slug={celebrity.slug} locale={locale}/>}<FanMissions preview={3} moreFigmaNode="69:1826" locale={locale} slug={celebrity.slug} title={locale==='ko'?'팬 활동':t.activities} passportHref={passportHref} proofHref={proofHref} onAttendance={trigger=>{attendanceTrigger.current=trigger;setAttendanceOpen(true);}}/></>}{!wave&&(kpex?<KpexRailGroup><KpexScheduleCard locale={locale}/></KpexRailGroup>:<CreatorScheduleCard celebrity={celebrity} locale={locale} schedule={schedule}/>)}</div>
  {(compact || (brand && !wave)) && shortcuts}
 </div>{attendanceOpen&&<CreatorAttendanceEntry slug={celebrity.slug} pageName={celebrity.name} locale={locale} reviewHref={`/c/${encodeURIComponent(celebrity.slug)}/verify?locale=${locale}`} onClose={()=>{setAttendanceOpen(false);requestAnimationFrame(()=>attendanceTrigger.current?.focus());}}/>}{kpex?<div className={`${benefitStyles.pSide} ${styles.creatorHomeSide}`}>{aside}</div>:aside}</div></DukjilProvider>;
}

export function CreatorBrandNewsPreview({slug,locale}:{slug:string;locale:AppLocale}){const t=groupsCopy(locale),r=useCommunityResource(`/api/celebrities/${encodeURIComponent(slug)}/feed?locale=${toContentLocale(locale)}&source=official`,parse);return <section className={styles.brandCreatorNews}><h2>{t.news}</h2>{r.state.status==='ready'?r.state.data.items.slice(0,2).map(item=>{const href=item.kind==='notice'?`/c/${slug}/notices/${item.slug}?locale=${locale}`:item.kind==='chzzk'?`/c/${slug}/updates/chzzk/${item.id}?locale=${locale}`:boardHref(slug,locale,{source:'official'}),title=item.kind==='notice'?item.title:item.kind==='chzzk'?item.text:item.body;return <Link key={item.id} href={href as Route}><strong translate='no'>{title}</strong><ArrowRight size={16} aria-hidden='true'/></Link>;}):r.state.status==='error'?<div role='alert'><p>{t.error}</p><FanAction onClick={r.retry}>{t.retry}</FanAction></div>:<FanSkeletonRows rows={2} variant='plain'/>}</section>;}
