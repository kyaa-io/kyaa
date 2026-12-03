"use client";
import { SponsorFallback } from "@/components/banner-slot/sponsor-fallback";
import { useRankingResource } from "@/features/rankings/ui/use-ranking-resource";
import { rankingsText } from "@/features/rankings/ui/rankings-copy";
import { activeJjinfanChallengesSchema } from "@/features/rankings/domain/types";
import {WalletAttendanceDialog} from "@/features/group-wallet/ui/wallet-screen";
import motionStyles from "@/components/fan-ui/event-blink.module.css";
import { liveEventLabel } from "@/features/home/domain/event-day";
import { openPageLikeEvent, pageLikeEventWindows } from "@/features/reaction/domain/page-like-event";
import { ThinBanner } from "@/features/home/ui/home-thin-banner";
import type { HomeBanner } from "@/features/home/domain/home-banner";
import { useSyncExternalStore, useEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from "react";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { useSearchParams } from "next/navigation";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import { paginationCopy } from "@/i18n/catalogs/common__pagination";
import { ChevronLeft, ChevronRight, ArrowRight, Search,CircleAlert } from "lucide-react";
import { ArrowDownUp } from "@/components/fan-ui/fan-icons";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSelectMenu } from "@/components/fan-ui/fan-select-menu";
import { FanEntityCard } from "@/components/fan-ui/fan-entity-card";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import cornerStyles from "@/components/fan-ui/earn-corner.module.css";
import { checkinNumbers } from "@/features/dukjil/domain/dukjil-ui";
import { DukjilProvider, useDukjil } from "@/features/dukjil/ui/dukjil-provider";
import { EarnBadge } from "@/features/dukjil/ui/earn-badge";
import { groupApplyText } from "./group-apply-copy";
import directoryStyles from "./group-directory.module.css";
import { fanLoginHref } from "@/components/login-href";
import type { AppLocale } from "@/i18n/locales";
import { groupApiQuery, groupHref, groupListSchema, type GroupList } from "../domain/contracts";
import { useGroupResource } from "./use-group-resource";
import { groupsCopy } from "./copy";
import { GroupShell } from "./group-shell";
import { HotPosts, MyArtists, ThinCarousel } from "./directory-top";
import { CreatorPromoBanners } from "./creator-promo-banners";
import { DirectorySearchUsers, userSearchLabels } from "./directory-search-users";
import { DirectorySearchPosts } from "./directory-search-posts";
import { creatorRoleFilterLabel } from "@/features/creator/domain/creator-role";
import { challengeBadge, discoveryCopy } from "./discovery-copy";
import { walletCopy } from "@/features/group-wallet/ui/copy";
import styles from "./groups.module.css";
import creationStyles from "./group-creation-banner.module.css";
import stateStyles from "./group-directory-state.module.css";
import {SourceStatePanel} from "./source-state-panel";
import {GroupApplicationDialog} from "./group-application-dialog";
const eventBoundaries = Object.values(pageLikeEventWindows).flatMap(({ from, to }) => [Date.parse(from), Date.parse(to)]).sort((a, b) => a - b);
const parseChallenges=(value:unknown)=>activeJjinfanChallengesSchema.parse(value);
export const seeAllLabel:Record<AppLocale,string>={ko:'전체 보기',get mn() { return this.en; }, en:'View all',ja:'すべて見る','zh-Hans':'查看全部','zh-Hant':'查看全部',es:'Ver todo',id:'Lihat semua',vi:'Xem tất cả',th:'ดูทั้งหมด',pt:'Ver tudo',fr:'Tout voir',ru:'Все страницы'};
const fanpageLabel:Record<AppLocale,string>={ko:'팬페이지',get mn() { return this.en; }, en:'Fan pages',ja:'ファンページ','zh-Hans':'粉丝主页','zh-Hant':'粉絲專頁',es:'Páginas de fans',id:'Halaman penggemar',vi:'Trang người hâm mộ',th:'แฟนเพจ',pt:'Páginas de fãs',fr:'Pages de fans',ru:'Фан-страницы'};
const resetFiltersLabel:Record<AppLocale,string>={ko:'필터 초기화',get mn() { return this.en; }, en:'Reset filters',ja:'フィルターをリセット','zh-Hans':'重置筛选','zh-Hant':'重設篩選',es:'Restablecer filtros',id:'Atur ulang filter',vi:'Đặt lại bộ lọc',th:'รีเซ็ตตัวกรอง',pt:'Redefinir filtros',fr:'Réinitialiser les filtres',ru:'Сбросить фильтры'};
function DirectorySkeleton({label}:{label:string}) {
 return <FanSkeletonRows rows={6} variant="tile" ariaLabel={label} className={directoryStyles.list}/>;
}
// Check-in is a catalog rule and not an action, and this button covers every page, so it shows the points and no done state.
function CheckinCorner({locale,children}:{locale:AppLocale;children:ReactNode}){
 const {points}=checkinNumbers(useDukjil()?.catalog);
 return <span className={`${cornerStyles.host} ${directoryStyles.attendanceAction}`}>{children}{points!==undefined&&<EarnBadge variant="corner" locale={locale} points={points}/>}</span>;
}
// Marks a sideways-scrolling row with data-scrolls so its end keeps room after the last chip.
function useOverflowHint(){
 const ref=useRef<HTMLDivElement|null>(null);
 useEffect(()=>{const node=ref.current;if(!node)return;
  const update=()=>{node.removeAttribute('data-scrolls');node.toggleAttribute('data-scrolls',node.scrollWidth>node.clientWidth+1);};
  update();const observer=typeof ResizeObserver==='undefined'?undefined:new ResizeObserver(update);observer?.observe(node);
  return()=>observer?.disconnect();},[]);
 return ref;
}
const parseList = (value:unknown)=>groupListSchema.parse(value);
const SEARCH_DELAY_MS=300;
// 상점 그림(파일 이름은 처음 만든 때의 것)을 브랜드 신청 배너에 그대로 쓴다.
const creationArt={fan:'/images/groups/create-fan.webp',brand:'/images/groups/create-hobby.webp'} as const;
// 언더아이돌 칩은 현재 빼 둔다(사용자 11/30 195734). 역할 값과 등록된 페이지는 그대로이고 '전체'에 남는다.
const ROLE_FILTERS=['all','idol','creator','brand'] as const;
const searchTabs:Record<AppLocale,{artists:string;posts:string}>={ko:{artists:'아티스트',posts:'게시글'},get mn() { return this.en; }, en:{artists:'Artists',posts:'Posts'},ja:{artists:'アーティスト',posts:'投稿'},'zh-Hans':{artists:'艺人',posts:'帖子'},'zh-Hant':{artists:'藝人',posts:'貼文'},es:{artists:'Artistas',posts:'Publicaciones'},id:{artists:'Artis',posts:'Postingan'},vi:{artists:'Nghệ sĩ',posts:'Bài viết'},th:{artists:'ศิลปิน',posts:'โพสต์'},pt:{artists:'Artistas',posts:'Publicações'},fr:{artists:'Artistes',posts:'Publications'},ru:{artists:'Артисты',posts:'Публикации'}};
const desktopQuery = "(min-width: 1024px)";
function subscribeDesktop(notify: () => void) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}
export function GroupDirectory({locale,initialOwned=false,banners=[],sidebarBanner,promoOrder=[],initialList}:{locale:AppLocale;banners?:HomeBanner[];sidebarBanner?:HomeBanner;promoOrder?:readonly string[];initialList?:GroupList;initialMine?:"joined"|"bookmarked";initialType?:"all"|"fan"|"brand";initialSearch?:string;initialSort?:"popular"|"recent";initialOwned?:boolean}) {
  const t=groupsCopy(locale),c=discoveryCopy(locale),w=walletCopy(locale);
 const [attendanceOpen,setAttendanceOpen]=useState(false);
 const attendanceTrigger=useRef<HTMLAnchorElement|null>(null);
 const filterBar=useOverflowHint();
  const query=useSearchParams();
  const directoryLoginQuery=new URLSearchParams(query?.toString()??'');directoryLoginQuery.set('locale',locale);
  const directoryLogin=fanLoginHref(locale,`/pages/groups?${directoryLoginQuery}`);
  // 취미 분야는 없앴다(사용자 11/28 195105). 옛 `?type=hobby` 링크와 모르는 값은 전체로 읽는다.
  const requestedType=query.get("type"),type=requestedType==="fan"||requestedType==="brand"?requestedType:"all",search=query.get("search")??"",sort=query.get("sort")??"recent",mine=query.get("mine")??undefined,requestedRole=query.get("artistRole"),artistRole=ROLE_FILTERS.find(role=>role!=='all'&&role===requestedRole);
  const [searchTab,setSearchTab]=useState<'artists'|'posts'|'users'>('artists');
  const nonFanType=type==='brand';
  const activeRole=!nonFanType?ROLE_FILTERS.find(role=>role!=='all'&&role===artistRole):undefined;
  const [draftState,setDraftState]=useState({search,value:search}),[composing,setComposing]=useState(false);
  const [application,setApplication]=useState<{kind:"fan"|"brand";name?:string}|null>(null);
  const openApplication=(event:MouseEvent<HTMLAnchorElement>,kind:"fan"|"brand")=>{if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;event.preventDefault();setApplication({kind});};
  // The URL value follows our own typing (trimmed); only an outside change (reset, navigation) replaces what the user typed.
  if(draftState.search!==search)setDraftState({search,value:draftState.value.trim()===search?draftState.value:search});
  const draft=draftState.value;
  const setDraft=(value:string)=>setDraftState({search,value});
  const updateQuery=(key:string,value:string|undefined)=>{const url=new URL(window.location.href);if(value)url.searchParams.set(key,value);else url.searchParams.delete(key);window.history.replaceState(null,'',url.pathname+url.search+url.hash);};
  const setType=(value:string)=>updateQuery('type',value),setSearch=(value:string)=>updateQuery('search',value),setSort=(value:string)=>updateQuery('sort',value),setMine=(value:string|undefined)=>updateQuery('mine',value);
  const [cursor,setCursor]=useState<string>(),[previous,setPrevious]=useState<{ownerKey:string;items:GroupList["items"]}>({ownerKey:"",items:[]});
  // A role filters fan pages, so choosing one on the all tab reads the fan list.
  const listType=type==='all'&&artistRole?'fan':type;
  const desktop = useSyncExternalStore(subscribeDesktop, () => window.matchMedia(desktopQuery).matches, () => false);
  const [priorCursors,setPriorCursors]=useState<(string|undefined)[]>([]);
  const listKey=[type,search,sort,mine,artistRole,initialOwned,desktop].join('|');
  // Any change of the list, also from a link, starts again at its first page. The screen itself stays mounted.
  const [cursorKey,setCursorKey]=useState(listKey);
  if(cursorKey!==listKey){setCursorKey(listKey);setPriorCursors([]);setCursor(undefined);setPrevious({ownerKey:"",items:[]});}
  const listQuery=groupApiQuery({type:listType,search,sort:mine||initialOwned||sort!=='recent'?sort:'discovery',mine,cursor,limit:'20',artistRole:listType==='fan'?artistRole:undefined,owned:initialOwned?"1":undefined});
  const resource=useGroupResource(listQuery,parseList);
  const filtersActive=Boolean(search||type!=='all'||mine||artistRole);
  // Once a search, filter or order is used, the list keeps a screen of height for the rest of the visit, so narrowing it never pulls the page up.
  const [holdHeight,setHoldHeight]=useState(filtersActive||sort!=='recent');
  if(!holdHeight&&(filtersActive||sort!=='recent'))setHoldHeight(true);
  const submit=(event:FormEvent)=>{event.preventDefault();setSearch(draft.trim());};
  // Typing searches by itself after a pause; never while a Korean/Japanese/Chinese composition is still open.
  useEffect(()=>{
    const next=draft.trim();if(composing||next===search)return;
    const timer=window.setTimeout(()=>{setSearch(next);},SEARCH_DELAY_MS);
    return ()=>window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- setSearch only writes the URL
  },[draft,search,composing]);
  // While another search or filter loads, keep the cards already on screen.
  const [shown,setShown]=useState<{query:string;ownerKey:string;data:GroupList}>();
  if(resource.data&&shown?.query!==listQuery)setShown({query:listQuery,ownerKey:resource.ownerKey,data:resource.data});
  // The first guest page of the default list arrives with the HTML, so the directory reads before any script runs; the reader's own read replaces it.
  const seed=!resource.data&&!resource.error&&!filtersActive&&sort==='recent'&&!initialOwned&&cursor===undefined?initialList:undefined;
  const listData=resource.data??(resource.loading&&shown?.ownerKey===resource.ownerKey?shown.data:undefined)??seed,refreshing=!resource.data&&Boolean(listData)&&!seed;
  const items=[...(previous.ownerKey===resource.ownerKey?previous.items:[]),...(listData?.items??[])];
  const listedCount=listData?.totalCount??items.length;
  // The joined and bookmarked switch stays once shown, so turning it off moves nothing below.
  const [mineRow,setMineRow]=useState(Boolean(mine||initialOwned));
  if(mine&&!mineRow)setMineRow(true);
  // 찐팬 100 challenge (C7): fan pages an administrator turned on carry a tag in every list on this screen.
  const challenges=useRankingResource(`/api/rankings/challenges?locale=${locale}`,parseChallenges),challengeSlugs=new Set(challenges.state.status==='ready'?challenges.state.data.items.map(item=>item.slug):[]);
  const [eventTime, setEventTime] = useState<number>();
  useEffect(() => {
    let timer: number | undefined;
    const update = () => {
      const now = Date.now();
      setEventTime(now);
      const next = eventBoundaries.find(boundary => boundary > now);
      if (next !== undefined) timer = window.setTimeout(update, Math.min(next - now, 2 ** 31 - 1));
    };
    update();
    return () => window.clearTimeout(timer);
  }, []);
  const pageCard = (page: GroupList["items"][number]) => {
    const isFan = page.kind === "fan";
    // kyaa official: a fan or brand page tied to a creator or brand record kyaa registered. Pages people open themselves have no such record.
    const verified = page.kind !== "hobby" && Boolean(page.celebrityId) && !page.unverified && !page.noOfficialMark;
    const challenge = isFan && (page.challenge ?? (!!page.slug && challengeSlugs.has(page.slug)));
    const event = isFan && page.slug && eventTime !== undefined && openPageLikeEvent(page.slug, eventTime);
    const badge = event
      ? <FanTag tone="fan" className={motionStyles.eventBlink}>{liveEventLabel(locale)}</FanTag>
      : challenge ? <FanTag tone="fan"><span aria-label={rankingsText(locale, "jjTag")}>{challengeBadge[locale]}</span></FanTag> : undefined;
    return <FanEntityCard key={page.id} size="tile" href={groupHref(page, locale)} image={{ src: page.imageUrl, slug: page.slug }} name={page.name} kind={page.kind} locale={locale} newBadge={isFan && page.isNew === true && !badge} badge={badge} verified={verified}/>;
  };
  const applyKind=nonFanType?'brand':'fan';
  const applyLabel=nonFanType?t.apply:groupApplyText(locale,'fanPageApply');
  const attendanceAction=!resource.authenticated?<FanAction className={styles.discoveryAttendanceGuest} variant="neutral" href={directoryLogin}><span className={directoryStyles.attendanceIcon} aria-hidden="true"/><span className={directoryStyles.attendanceLabel}>{w.attendance}</span></FanAction>:<FanAction href={`/my/wallet?view=attendance&locale=${locale}`} onClick={event=>{if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.currentTarget.target||event.currentTarget.hasAttribute('download'))return;event.preventDefault();attendanceTrigger.current=event.currentTarget;setAttendanceOpen(true);}} variant="primary"><span className={directoryStyles.attendanceIcon} aria-hidden="true"/><span className={directoryStyles.attendanceLabel}>{w.attendance}</span></FanAction>;
  const artists = <MyArtists locale={locale} loginPath={`/pages/groups?${directoryLoginQuery}`}/>;
  return <GroupShell locale={locale}>
    <header className={styles.discoveryIntro}><FanHeading as="h1">{c.title}</FanHeading></header>
    <CreatorPromoBanners locale={locale} order={promoOrder}/>
    {!desktop && artists}
    <div className={`${styles.layout} ${styles.discoveryLayout}`}><section className={styles.main} aria-label={t.explore} id="directory-explore" data-directory-explore="" data-filtered={holdHeight||undefined}>
      <div className={styles.discoveryZone}><HotPosts locale={locale}/><ThinCarousel banners={banners} locale={locale}/></div>
      <div className={styles.discoveryRest}>
      <div className={styles.discoveryHeading}><h2>{t.explore}</h2>{!(search.trim()&&searchTab!=='artists')&&listData&&!resource.error&&<output aria-live="polite" className={styles.meta}>{t.all} {listedCount.toLocaleString(locale)}{listData.totalCount===undefined&&listData.nextCursor?'+':''}</output>}</div>
      <div className={directoryStyles.controls}>
      <form className={`${styles.search} ${directoryStyles.search}`} onSubmit={submit}><input className={`${styles.input} ${directoryStyles.searchInput}`} aria-label={t.searchPlaceholder} placeholder={t.searchPlaceholder} value={draft} onChange={e=>setDraft(e.target.value)} onCompositionStart={()=>setComposing(true)} onCompositionEnd={()=>setComposing(false)} maxLength={100}/><button className={directoryStyles.searchIcon} aria-label={t.search}><Search size={18}/></button></form>
      <FanSelectMenu label={t.popular} accessibleName={sort==='popular'?t.popular:c.defaultSort} value={sort==='popular'?'popular':'recent'} onValueChange={value=>{if(value==='recent'||value==='popular')setSort(value);}} options={[{value:'recent',label:c.defaultSort},{value:'popular',label:t.popular}]} active={sort==='popular'} icon={ArrowDownUp} collapseNarrow align='end'/>
      {!search.trim()&&<div ref={filterBar} className={directoryStyles.filterBar} aria-label={t.explore}><button className={`${styles.chip} ${directoryStyles.chip}`} aria-pressed={type==='all'} onClick={()=>setType('all')}>{t.all}</button><button className={`${styles.chip} ${directoryStyles.chip}`} aria-pressed={type==='fan'} onClick={()=>setType('fan')}>{fanpageLabel[locale]}</button><button className={`${styles.chip} ${directoryStyles.chip}`} aria-pressed={type==='brand'} onClick={()=>{if(artistRole)updateQuery('artistRole',undefined);setType('brand');}}>{t.brand}</button>
<FanSelectMenu label={groupApplyText(locale,'roleFilter')} triggerLabel={activeRole?creatorRoleFilterLabel(activeRole,locale):groupApplyText(locale,'roleFilter')} accessibleName={`${groupApplyText(locale,'roleFilter')}: ${creatorRoleFilterLabel(activeRole??'all',locale)}`} value={activeRole??'all'} onValueChange={value=>updateQuery('artistRole',value==='all'?undefined:String(value))} options={ROLE_FILTERS.map(role=>({value:role,label:creatorRoleFilterLabel(role,locale)}))} active={Boolean(activeRole)} disabled={nonFanType}/></div>}
      </div>
      {search.trim()&&<FanTabs variant="segment" label={t.search} current={searchTab} items={[{key:'artists',label:t.explore,onSelect:()=>setSearchTab('artists')},{key:'posts',label:searchTabs[locale].posts,onSelect:()=>setSearchTab('posts')},{key:'users',label:userSearchLabels[locale],onSelect:()=>setSearchTab('users')}]} />}
      {searchTab==='users'&&search.trim()?<DirectorySearchUsers locale={locale} search={search}/>:searchTab==='posts'&&search.trim()?<DirectorySearchPosts locale={locale} search={search}/>:<>
      {mineRow&&<div className={styles.toolbar}><button className={styles.chip} aria-pressed={mine==="joined"} onClick={()=>setMine(mine==="joined"?undefined:"joined")}>{t.joinedPages}</button><button className={styles.chip} aria-pressed={mine==="bookmarked"} onClick={()=>setMine(mine==="bookmarked"?undefined:"bookmarked")}>{t.bookmark}</button></div>}
      {resource.error?<SourceStatePanel sourceId="J4WKn" className={stateStyles.fullWidth} title={locale==='ko'?'페이지 목록을 불러오지 못했어요':t.error} description={locale==='ko'?'목록을 다시 불러와 주세요.':t.error} icon={<CircleAlert size={24}/>} feedback="danger" role="alert" actions={[{label:t.retry,onClick:resource.retry,variant:'primary'}]}/>:resource.loading&&!listData&&!items.length?<DirectorySkeleton label={t.loading}/>:items.length?<div key="list" className={[directoryStyles.list,refreshing?directoryStyles.refreshing:''].filter(Boolean).join(' ')} data-directory-list aria-busy={refreshing||undefined}>{items.map(page=>pageCard(page))}</div>:<div key="empty" className={refreshing?directoryStyles.refreshing:undefined} aria-busy={refreshing||undefined}><SourceStatePanel className={stateStyles.fullWidth} sourceId={mine==='joined'?'C41qR2':'nHfwZ'} title={locale==='ko'?mine==='joined'?'아직 가입한 페이지가 없어요':'검색 결과가 없어요':t.empty} illustration={mine==='joined'?'page':'search'} role="status" actions={mine==='joined'?[{label:locale==='ko'?'전체 보기':t.all,href:`/pages/groups?locale=${locale}`,variant:'primary'}]:[...(filtersActive?[{label:resetFiltersLabel[locale],onClick:()=>{const url=new URL(window.location.href);for(const key of ['search','type','mine','artistRole'])url.searchParams.delete(key);window.history.replaceState(null,'',url.pathname+url.search+url.hash);setDraft('');},variant:'primary' as const}]:[]),{label:applyLabel,onClick:()=>setApplication({kind:applyKind,name:search||undefined}),...(filtersActive?{}:{variant:'primary' as const})}]} /></div>}
      {desktop && (priorCursors.length > 0 || resource.data?.nextCursor) && <nav className={directoryStyles.listPager} aria-label={t.explore}>
        <FanIconButton aria-label={paginationCopy(locale).previous} disabled={!priorCursors.length} onClick={() => {setCursor(priorCursors.at(-1));setPriorCursors(priorCursors.slice(0,-1));}}><ChevronLeft/></FanIconButton>
        <span aria-current="page">{priorCursors.length + 1}{listData?.totalCount !== undefined && ` / ${Math.max(1, Math.ceil(listData.totalCount / 20))}`}</span>
        <FanIconButton aria-label={paginationCopy(locale).next} disabled={!resource.data?.nextCursor} onClick={() => {setPriorCursors([...priorCursors,cursor]);setCursor(resource.data?.nextCursor ?? undefined);}}><ChevronRight/></FanIconButton>
      </nav>}
      {!desktop&&resource.data?.nextCursor&&<FanAction className={styles.more} fullWidth onClick={()=>{setPrevious({ownerKey:resource.ownerKey,items});setCursor(resource.data?.nextCursor??undefined);}} trailingIcon={<ArrowRight/>}>{t.more}</FanAction>}
      </>}
      </div>
    </section><aside className={styles.discoveryAside}>
      <div className={styles.discoveryRailZone}>
      {desktop && artists}
      <section className={styles.discoveryAttendance}><div><h3>{c.attendance}</h3></div><DukjilProvider locale={locale}><CheckinCorner locale={locale}>{attendanceAction}</CheckinCorner></DukjilProvider></section>
      {sidebarBanner ? <div className={directoryStyles.sidebarAd}><ThinBanner locale={locale} banner={sidebarBanner} sponsored size="sidebar-ad" adPlacement="groups_sidebar" /></div> : <SponsorFallback locale={locale} placement="groups_sidebar" exclude={banners} />}
      </div>
      <div className={creationStyles.creation}>
        {(['fan', 'brand'] as const).map(kind => {
          const title=groupApplyText(locale,kind==='fan'?'fanPageApply':'brandPageApply');
          return <Link key={kind} className={creationStyles.banner} href={`/pages/groups/apply?locale=${locale}&kind=${kind}` as Route} onClick={event=>openApplication(event,kind)} aria-label={title}>
            <img className={creationStyles.art} src={creationArt[kind]} alt="" width={144} height={144}/>
            <span className={creationStyles.copy}><strong>{title}</strong></span>
            <span className={creationStyles.arrow} aria-hidden="true"><ArrowRight size={20}/></span>
          </Link>;
        })}
      </div>
    </aside></div>
    {application&&<GroupApplicationDialog locale={locale} initialKind={application.kind} initialName={application.name} onClose={()=>setApplication(null)}/>}
  {attendanceOpen&&<WalletAttendanceDialog locale={locale} open onClose={()=>{setAttendanceOpen(false);requestAnimationFrame(()=>attendanceTrigger.current?.focus());}}/>}
  </GroupShell>;
}
