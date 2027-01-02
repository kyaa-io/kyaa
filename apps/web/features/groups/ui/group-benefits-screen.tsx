"use client";
import { ListScrollReturn, rememberListPosition } from "@/features/dukjil/ui/list-scroll-return";
import { useAdRewardRelease } from "@/features/home/ui/ad-reward-release";
import { SponsorFallback } from "@/components/banner-slot/sponsor-fallback";
import { ManagedHomeBanner } from "@/components/home-entry-cards/managed-home-banner";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import homeStyles from "@/components/guest-home.module.css";
import { useGoodsMenu } from "@/features/groups/goods-menu";
import {WalletBalances,WalletCard} from '@/features/group-wallet/ui/wallet-card';
import { EarnBadge } from "@/features/dukjil/ui/earn-badge";
import {StanWallet,type StanSlot} from '@/features/group-wallet/ui/stan-wallet';
import {openingPage} from '@/features/passport/ui/passport-mission-book';
import {passportRoadmapSchema} from '@/features/passport/domain/dukjil-types';
import {useSelectedBias,type SelectedBias,type SelectedBiasOption} from '@/features/selected-bias/ui/use-selected-bias';
import {createContext,useCallback,useContext,useEffect,useRef,useState,useId,type ReactNode} from 'react';
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type {Route} from 'next';
import {ChevronRight,Ticket} from 'lucide-react';
import {FanAppFrame,FanContentContainer} from '@/components/fan-shell/fan-app-shell';
import {FanAction} from '@/components/fan-ui/fan-action';
import {FanMissions,useChemiMission} from '@/features/dukjil/ui/fan-missions';
import {StanMissionStrip} from './stan-mission-strip';
import {StanPassportBook} from './stan-passport-book';
import {CreatorAttendanceEntry} from '@/features/dukjil/ui/creator-attendance-entry';
import {groupListSchema} from '@/features/groups/domain/contracts';
import {DukjilProvider,useDukjilStatus} from '@/features/dukjil/ui/dukjil-provider';
import {dukjilText} from '@/features/dukjil/ui/dukjil-copy';
import {FanHeading,FanSectionHeader} from '@/components/fan-ui/fan-heading';
import {CreatorAvatar} from '@/components/fan-ui/creator-avatar';
import {FanState} from '@/components/fan-ui/fan-state';
import {fanLoginHref} from '@/components/login-href';
import {type AppLocale} from '@/i18n/locales';
import {groupBenefitsCatalogSchema,type GroupBenefitsCatalog} from '@/server/group-benefits/domain';
import {walletSchema} from '@/server/group-wallet/domain';
import {walletCopy} from '@/features/group-wallet/ui/copy';
import {capsuleCopy} from '@/features/group-capsule/copy';
import {raffleCopy} from '@/features/group-raffle/copy';
import {GroupImage} from './group-image';
import {GROUP_WALLET_CHANGED_EVENT,useGroupRequest,useGroupResource} from './use-group-resource';
import {groupsCopy} from './copy';
import {FanSkeletonRows} from '@/components/fan-ui/fan-skeleton';
import {seeAllLabel} from './group-directory';
import {groupBenefitsCopy,benefitsRaffleState} from './group-benefits-copy';
import {StanLucky,stanFavorite} from './stan-lucky-cheer';
import {CAPSULE_DRAW_OPEN} from '@/features/capsule-machine/domain';
import {ThinBanner} from '@/features/home/ui/home-thin-banner';
import {isSameBannerCampaign,type HomeBanner} from '@/features/home/domain/home-banner';
import {FavoritePickMenu} from '@/features/selected-bias/ui/selected-bias-chip';
import {WalletHistoryPanel} from '@/features/group-wallet/ui/wallet-screen';
import {PartnerStrip,PastEventsGrid} from '@/features/past-events/ui/past-events';
import {GoodsShorts,SponsorBrands} from '@/features/past-events/ui/goods-showcase';
import {HomeNotices} from '@/features/home/ui/home-placeholder-blocks';
import {LuckyGuide} from './lucky-guide';
import {LuckyWallet} from './lucky-wallet';
import type {HomeNoticeSummary} from '@/features/home/domain/home-notice';
import styles from './group-benefits.module.css';
const parseWallet=(value:unknown)=>walletSchema.parse(value);
const parseRaffles=(value:unknown)=>groupBenefitsCatalogSchema.options[0].parse(value);
const parseJoined=(value:unknown)=>groupListSchema.parse(value);
const parseRoadmap=(value:unknown)=>passportRoadmapSchema.parse(value);
/** The favorite of this screen: while the browser signs in, the favorite the server read for this request (so the first HTML has it); a request the server saw signed out is a guest at once. */
function useStanBias(locale:AppLocale,initial:SelectedBiasOption|null,signedOut:boolean):SelectedBias{
 const live=useSelectedBias(locale);
 return live.status==='loading'&&initial?{...live,status:'ready',selected:initial}:live.status==='loading'&&signedOut?{...live,status:'guest'}:live;
}
/** Section failures: when every mounted section failed, the screen shows one alert (in the wallet slot) with one retry instead of one error per section. */
type SectionState={failed:boolean;retry:()=>void};
type SectionRegistry={report:(id:string,state:SectionState|null)=>void;allFailed:boolean;retryAll:()=>void};
const SectionContext=createContext<SectionRegistry|null>(null);
function BenefitsSections({children}:{children:ReactNode}){
 const [sections,setSections]=useState<Record<string,SectionState>>({});
 const report=useCallback((id:string,state:SectionState|null)=>setSections(current=>{if(state)return {...current,[id]:state};const {[id]:_removed,...rest}=current;return rest;}),[]);
 const states=Object.values(sections),allFailed=states.length>=2&&states.every(state=>state.failed),retryAll=()=>states.forEach(state=>state.retry());
 return <SectionContext.Provider value={{report,allFailed,retryAll}}>{children}</SectionContext.Provider>;
}
/** Reports one section's failure state; returns true when the combined alert replaces this section's own content (the section stays mounted, hidden, so its retry still works). */
function useSectionFailure(id:string,failed:boolean,retry:()=>void){
 const ctx=useContext(SectionContext),retryRef=useRef(retry),report=ctx?.report;
 useEffect(()=>{retryRef.current=retry;});
 useEffect(()=>{if(!report)return;report(id,{failed,retry:()=>retryRef.current()});return()=>report(id,null);},[report,id,failed]);
 return Boolean(ctx?.allFailed&&failed);
}
export function GroupBenefitsScreen({locale,initialHeart=null,signedOut=false,banner,sideBanner,additionalSideBanners=[],notices=[],hotBanner}:{locale:AppLocale;initialHeart?:SelectedBiasOption|null;signedOut?:boolean;/** 덕질배너1(dukjil_mid): the server reads it with the page; without one nothing is drawn, no row and no gap. */banner?:HomeBanner;/** 덕질배너2(dukjil_side, FB-N16): the vertical banner right of the body from 1280; without one nothing is drawn and the body stays centered at the same width. */sideBanner?:HomeBanner;additionalSideBanners?:readonly (HomeBanner|undefined)[];/** 굿즈 탭 맨 아래 공지(홈 공지 카드와 같은 최신 5건). 없으면 아무것도 그리지 않는다. */notices?:readonly HomeNoticeSummary[];hotBanner?:HomeBanner}){
 // 같은 캠페인의 오른쪽 배너가 이 탭 자신(/benefits)을 가리키면 눌러도 갈 곳이 없다. 띠를 숨겨도 안내로 가는 길이 남게 띠의 목적지를 이어받는다.
 const goodsMenu=useGoodsMenu();
 const featured=goodsMenu?hotBanner:undefined;
 if(featured&&banner&&isSameBannerCampaign(featured,banner,locale))banner=undefined;
 const sideBanners=[sideBanner,...additionalSideBanners].filter(side=>side!==undefined).filter(side=>!featured || !isSameBannerCampaign(featured,side,locale)).map(side=>banner&&isSameBannerCampaign(banner,side,locale)&&side.href==='/benefits'?{...side,href:banner.href}:side);
 // 대표 사용자 11/29: 1280+ 오른쪽 칸에 같은 캠페인 배너가 이미 있으면 본문 가로 띠는 그리지 않는다(같은 폭에서 같은 캠페인은 한 곳에만). 1279 이하는 칸이 없어 띠가 그대로 보인다.
 const sponsorMode=useAdRewardRelease();
 const sideHasAd=sideBanners.some(side=>side.category==='ad');
 const shownBanners=[...sideBanners,...(banner?[banner]:[]),...(featured?[featured]:[])];
 const bandRepeatsSide=Boolean(banner)&&sideBanners.some(side=>isSameBannerCampaign(banner!,side,locale));
 const auth=useGroupRequest(),c=groupBenefitsCopy(locale,goodsMenu),bias=useStanBias(locale,initialHeart,signedOut);
 // 대표 11/14 01:53 (replaces 사용자 11/13 11:2x's login gate): signed out, the tab opens as it is — locked balances, public mission points, no 내역 — and each action (교환·받기·응모·덕질 행) leads to the login, which returns to /benefits.
 const guest=(!auth.ready&&signedOut)||(auth.ready&&!auth.authenticated)||bias.status==='guest';
 const sections=<>{featured&&<div className={homeStyles.heroCarousel}><div className={homeStyles.heroViewport}><ManagedHomeBanner banner={featured} locale={locale} priority fullBleed/></div></div>}<BenefitsLucky locale={locale} bias={bias} signedOut={signedOut} wallet={goodsMenu?<GoodsMileage key={auth.ownerKey} locale={locale} signedOut={signedOut}/>:<BenefitsWallet key={`${locale}:${auth.ownerKey}:tickets`} part='tickets' locale={locale} signedOut={signedOut} bias={bias}/>}/>{banner&&<div className={styles.pBanner} data-dukjil-banner-slot='' data-side-repeat={bandRepeatsSide?'':undefined}><ThinBanner banner={banner} locale={locale} size='mid'/></div>}{sponsorMode&&banner?.category!=='ad'&&<div className={styles.sponsorBand} data-side-ad={sideHasAd?'':undefined}><SponsorFallback locale={locale} placement='dukjil_mid' horizontal exclude={shownBanners}/></div>}{goodsMenu?<><PastEventsGrid locale={locale} compact/><GoodsShorts locale={locale}/><SponsorBrands locale={locale}/><PartnerStrip locale={locale}/>{notices.length>0&&<HomeNotices locale={locale} notices={notices} flush/>}</>:<BenefitsDailyMissions locale={locale} bias={bias} signedOut={signedOut}/>}</>;
 return <FanAppFrame locale={locale} currentPath='/benefits' groupsEnabled mainId='benefits-main'><FanContentContainer as='main' onClickCapture={goodsMenu ? undefined : rememberListPosition} id='benefits-main' className={styles.page} data-goods-menu={goodsMenu || undefined} data-dukjil-side={sideBanners.length?'':undefined}>
 {!goodsMenu && <ListScrollReturn />}
 <header className={styles.srOnly}><FanHeading as='h1'>{c.title}</FanHeading></header>
 <BenefitsAlerts><BenefitsSections><BenefitsAlertList/>
 <div className={styles.main} data-dukjil-banner={banner?'':undefined}>{sections}{!goodsMenu&&!guest&&<BenefitsHistory locale={locale}/>}</div>
 </BenefitsSections></BenefitsAlerts>
 {(sideBanners.length>0||sponsorMode)&&<aside className={styles.pSide} data-dukjil-side-slot=''>{sideBanners.map(banner=><ThinBanner key={banner.placement} banner={banner} locale={locale} size='side'/>)}{!sideHasAd&&banner?.category!=='ad'&&<SponsorFallback locale={locale} placement='dukjil_side' exclude={shownBanners}/>}</aside>}
 </FanContentContainer></FanAppFrame>;
}
function GoodsMileage({locale,signedOut}:{locale:AppLocale;signedOut:boolean}){
 const auth=useGroupRequest();
 const wallet=useGroupResource(auth.ready&&auth.authenticated?'/api/me/wallet?delta=24h':null,parseWallet);
 useEffect(()=>{
   window.addEventListener(GROUP_WALLET_CHANGED_EVENT,wallet.retry);
   return ()=>window.removeEventListener(GROUP_WALLET_CHANGED_EVENT,wallet.retry);
 },[wallet.retry]);
 const locked=auth.ready?!auth.authenticated:signedOut;
 const state=locked?'locked':wallet.error?'missing':'loading';
 const copy=walletCopy(locale);
 return <FanSurface as="div" data-wallet-card="goods" aria-busy={state==='loading'&&!wallet.data}>
   {state==='missing'&&!wallet.data&&<p role="status" className={styles.walletError}>{copy.error} <FanAction variant="text" onClick={wallet.retry}>{copy.retry}</FanAction></p>}
   <WalletBalances locale={locale} points={wallet.data?.points??state} tickets={wallet.data?.tickets??state} pointsDelta={wallet.data?.pointsDelta24h} summary/>
 </FanSurface>;
}
/** Where every signed-out action goes: the app's login (the /login modal route), back to this tab. */
const benefitsLoginHref=(locale:AppLocale)=>fanLoginHref(locale,`/benefits?locale=${locale}`);
/** The numbers the wallet and the cheer card share (C9): stamps are the fan's cumulative stamps for the creator (the number the tier counts, not mission book slots), hearts come with the summary. */
function useStanNumbers(bias:SelectedBias,signedOut:boolean){
 const auth=useGroupRequest(),guest=(!auth.ready&&signedOut)||(auth.ready&&!auth.authenticated)||bias.status==='guest';
 const passportId=auth.authenticated?bias.selected?.passportId:undefined,roadmap=useGroupResource(passportId?`/api/me/passports/${encodeURIComponent(passportId)}/roadmap?stamps=1`:null,parseRoadmap);
 const page=roadmap.data?roadmap.data.pages[openingPage(roadmap.data.pages)]:undefined;
 const stamps:StanSlot=guest?'locked':!bias.selected?(bias.status==='loading'?'loading':0):roadmap.data?roadmap.data.stamps??'missing':roadmap.error?'missing':'loading';
 const hearts:StanSlot=guest?'locked':bias.status==='loading'?'loading':bias.selected?bias.selected.hearts??'missing':0;
 const stripSlots=page&&!page.claimed?page.slots.map(slot=>({kind:slot.kind,filled:slot.state==='filled'})):null;
 return {guest,stamps,hearts,passportId,stripSlots};
}
/** 럭키드로우 section (대표 11/13 09:39): its header, the wallet slot (마일리지 응모 안내와 내 마일리지), then the draw card and the past draws (StanLucky). */
function BenefitsLucky({locale,bias,signedOut,wallet}:{locale:AppLocale;bias:SelectedBias;signedOut:boolean;wallet:ReactNode}){
 const allFailed=Boolean(useContext(SectionContext)?.allFailed),{guest}=useStanNumbers(bias,signedOut),slug=guest?null:stanFavorite(bias)?.slug??null;
 const goodsMenu=useGoodsMenu();
 const heading=<FanSectionHeader title={groupBenefitsCopy(locale).lucky}/>;
 return <div className={`${styles.pLucky} ${styles.luckySection}`} hidden={allFailed} data-lucky-section=''>{goodsMenu?<>{wallet}{heading}</>:<>{heading}{wallet}</>}<StanLucky locale={locale} bias={bias} guest={guest} presentation='duo' paused={!CAPSULE_DRAW_OPEN}/>{goodsMenu&&<LuckyGuide locale={locale}/>}</div>;
}
/** 덕질 미션 section (대표 11/13 09:39): its header, the stamps → heart swap line, the mission book strip, then 오늘의 덕질 — every catalog
 *  activity for the viewer's favorite or first joined fan page; its rows lead to that page. Guests and viewers without a page see the same
 *  list and go to the login or the page directory. The header, swap line and strip stay when the attendance policy is off, and the list keeps only its 케미 row. */
export function MyDailyMissions({locale,signedOut=false}:{locale:AppLocale;signedOut?:boolean}){
 const live=useStanBias(locale,null,signedOut);
 const bias={...live,selected:live.selected??live.options[0]??null};
 return <BenefitsDailyMissions locale={locale} bias={bias} signedOut={signedOut}/>;
}
function BenefitsDailyMissions({locale,bias,signedOut}:{locale:AppLocale;bias:SelectedBias;signedOut:boolean}){
 const goodsMenu=useGoodsMenu(),auth=useGroupRequest(),status=useDukjilStatus(locale),joined=useGroupResource(auth.authenticated?'/api/groups?mine=joined&limit=50':null,parseJoined),[attendance,setAttendance]=useState(false),allFailed=Boolean(useContext(SectionContext)?.allFailed);
 const {guest,passportId,stripSlots}=useStanNumbers(bias,signedOut),headingId=useId();
 const stripHref=guest?benefitsLoginHref(locale):passportId?`/passports/${encodeURIComponent(passportId)}?locale=${locale}#mission-book`:`/passports?locale=${locale}`;
 const head=<FanSectionHeader id={headingId} title={dukjilText(locale,'stanMissionsSection')}/>;
 // Hold the list's place, at the height the loaded list takes (no jump below), until the policy, the favorite and the joined pages are known, so it does not appear late and push the page (V12).
 const pending=status==='loading'||!auth.ready||(auth.authenticated&&(joined.loading||bias.status==='loading'));
 // H6: the rows lead to the favorite chosen in the header (its passport first), then a followed creator, then the first joined creator page.
 const first=(joined.data?.items??[]).find(item=>item.celebrityId&&item.slug),chosen=bias.selected??bias.unverified;
 const page=chosen?{slug:chosen.slug,name:chosen.name}:first?{slug:first.slug,name:first.name}:null,slug=page?.slug??'',title=dukjilText(locale,'missionsTitle'),hasChemi=useChemiMission(slug),directory=`/pages/groups?locale=${locale}`;
 const favoriteAvatar=chosen?<CreatorAvatar slug={chosen.slug} src={chosen.image} photos={undefined} size={24}/>:null;
 const favorite=bias.status!=='guest'&&(stanFavorite(bias)||bias.options.length>0)?<span className={styles.favorite}><span aria-hidden="true">·</span>{bias.options.length?<FavoritePickMenu locale={locale} bias={bias} className={styles.favoritePick}>{favoriteAvatar}<span className={styles.favoriteName}>{stanFavorite(bias)?.name??dukjilText(locale,'heartPick')}</span><span aria-hidden="true">▾</span></FavoritePickMenu>:<>{favoriteAvatar}<span className={styles.favoriteName}>{stanFavorite(bias)?.name}</span></>}</span>:null;
 const list=pending?<div className={styles.missionsPending} aria-busy='true' data-missions-pending=''><FanHeading as='h3'>{title}</FanHeading><FanSkeletonRows rows={5}/></div>:status==='on'?<FanMissions all locale={locale} slug={slug} title={title} loginReturn={`${goodsMenu?"/my":"/benefits"}?locale=${locale}`} titleSuffix={favorite} passportHref={`/passports?locale=${locale}`} proofHref={`/${slug}?tab=certifications&locale=${locale}`} noPage={slug?undefined:directory} onAttendance={()=>setAttendance(true)}/>:hasChemi?<FanMissions chemiOnly locale={locale} slug={slug} title={title} passportHref={`/passports?locale=${locale}`} proofHref={`/${slug}?tab=certifications&locale=${locale}`} onAttendance={()=>setAttendance(true)}/>:null;
 return <section className={`${styles.pMissions} ${styles.missionsSection}`} hidden={allFailed} aria-label={goodsMenu?title:undefined} aria-labelledby={goodsMenu?undefined:headingId} data-missions-section=''>{!goodsMenu&&head}<DukjilProvider key={slug} slug={slug||undefined} accountToday={!slug&&!pending} locale={locale}>{goodsMenu?null:bias.selected?<StanPassportBook locale={locale} option={bias.selected}/>:<StanMissionStrip locale={locale} slots={stripSlots} href={stripHref}/>}{list}{attendance&&page&&<CreatorAttendanceEntry slug={slug} pageName={page.name} locale={locale} reviewHref={`/c/${encodeURIComponent(slug)}/verify?locale=${locale}`} onClose={()=>setAttendance(false)}/>}</DukjilProvider></section>;
}
/** 내역 (#wallet-history): the signed-in member's own point/ticket ledger; a guest never reaches it (the screen does not render it), so no request is made. */
function BenefitsHistory({locale}:{locale:AppLocale}){
 const auth=useGroupRequest(),w=walletCopy(locale),allFailed=Boolean(useContext(SectionContext)?.allFailed);
 if(!auth.ready)return <section className={styles.pHistory} aria-busy='true'><FanHeading><span id='wallet-history'>{locale==='ko'?'내역':w.history}</span></FanHeading><FanSkeletonRows rows={3}/></section>;
 return <div className={styles.pHistory} hidden={allFailed}><WalletHistoryPanel key={auth.ownerKey} locale={locale} preview={{rows:5,moreLabel:seeAllLabel[locale],lessLabel:locale==='ko'?'접기':'Show less'}}/></div>;
}
export function MyHeartExchange({locale}:{locale:AppLocale}){
 const auth=useGroupRequest(),live=useSelectedBias(locale);
 const bias={...live,selected:live.selected??live.options[0]??null};
 return <BenefitsWallet key={auth.ownerKey} locale={locale} part="hearts" bias={bias}/>;
}
/** Four wallet tiles; guests keep locked balances and use the profile login action. */
function BenefitsWallet({locale,signedOut=false,bias,part}:{locale:AppLocale;signedOut?:boolean;bias:SelectedBias;part:'tickets'|'hearts'}){
 const auth=useGroupRequest(),w=walletCopy(locale),wallet=useGroupResource(auth.authenticated?'/api/me/wallet':null,parseWallet);
 const {guest,stamps,hearts,passportId}=useStanNumbers(bias,signedOut);
 useEffect(()=>{window.addEventListener(GROUP_WALLET_CHANGED_EVENT,wallet.retry);return()=>window.removeEventListener(GROUP_WALLET_CHANGED_EVENT,wallet.retry);},[wallet.retry]);
 const sections=useContext(SectionContext),retryAll=()=>window.dispatchEvent(new Event(GROUP_WALLET_CHANGED_EVENT)),failed=auth.ready&&auth.authenticated&&!wallet.loading&&!wallet.data,allFailed=useSectionFailure(`wallet-${part}`,failed,retryAll),lifted=useLiftedAlert(`wallet-${part}`,{message:w.error,label:w.retry,retry:retryAll},failed&&!allFailed),walletAlert=lifted?null:<FanState inline kind='error' className={styles.inlineError} title={w.error} actions={<FanAction onClick={retryAll}>{w.retry}</FanAction>}/>;
 if(allFailed)return <div className={styles.pWallet}><FanState inline compact kind='error' title={w.error} actions={<FanAction variant='text' onClick={()=>sections?.retryAll()}>{w.retry}</FanAction>}/></div>;
 const loginPath=part==="hearts"?"/my":"/benefits";
 const loginHref:string=fanLoginHref(locale,`${loginPath}?locale=${locale}`);
 const card=(state:Parameters<typeof WalletCard>[0]['state'])=>part==='tickets'?<LuckyWallet locale={locale} state={state} loginHref={loginHref}/>:<StanWallet part={part} locale={locale} state={state} loginHref={loginHref} stamps={stamps} hearts={hearts} favoritePicker={!guest&&!bias.selected&&!bias.unverified&&(bias.status==='empty'||bias.status==='ready')?(bias.options.length?<FavoritePickMenu locale={locale} bias={bias} className={styles.favoritePick}><img src="/images/groups/join-community-cutout-20261113.webp" alt="" width={64} height={45}/>{dukjilText(locale,'heartPick')}</FavoritePickMenu>:<FanAction href={`/pages/groups?locale=${locale}`}><img src="/images/groups/join-community-cutout-20261113.webp" alt="" width={64} height={45}/>{dukjilText(locale,'heartPick')}</FanAction>):undefined} links={{hearts:passportId?`/passports/${encodeURIComponent(passportId)}?locale=${locale}#mission-book`:`/passports?locale=${locale}`}}/>;
 // The server saw no session: the signed-out card is drawn from the first HTML instead of a loading card of another height.
 if(!auth.ready&&signedOut||auth.ready&&!auth.authenticated)return card({kind:'guest',action:null});
 if(!auth.ready||wallet.loading)return card({kind:'loading'});
 if(!wallet.data)return lifted?card({kind:'failed'}):<>{walletAlert}</>;
 return card({kind:'ready',points:wallet.data.points,tickets:wallet.data.tickets,pointCost:wallet.data.pointCost});
}
/** Keeps a prepared 덕질 section visible but not usable until its operation is announced. */
type AlertEntry={message:string;label:string;retry:()=>void};
type AlertRegistry={register:(id:string,entry:AlertEntry)=>()=>void};
const AlertContext=createContext<AlertRegistry|null>(null);
type SoonSignal={report:(kind:'fail'|'content',delta:number)=>void};
const SoonContext=createContext<SoonSignal|null>(null);
const AlertEntriesContext=createContext<Record<string,AlertEntry>>({});
/** Tells the blurred wrapper that a section holds received content, which stays visible under the notice. */
function useSoonContent(active:boolean){
 const report=useContext(SoonContext)?.report;
 useEffect(()=>{if(!active)return;report?.('content',1);return()=>report?.('content',-1);},[report,active]);
}
/** Registers a failure with the screen-level list; returns true when the list shows it instead of the caller. */
function useLiftedAlert(id:string,entry:AlertEntry,enabled:boolean){
 const registry=useContext(AlertContext),retryRef=useRef(entry.retry),{message,label}=entry;
 retryRef.current=entry.retry;
 const lifted=enabled&&!!registry;
 useEffect(()=>{if(!lifted)return;return registry.register(id,{message,label,retry:()=>retryRef.current()});},[registry,lifted,id,message,label]);
 return lifted;
}
function SoonAlert({id,message,retryLabel,onRetry,blocking=true}:{id:string;message:string;retryLabel:string;onRetry:()=>void;blocking?:boolean}){
 const report=useContext(SoonContext)?.report,lifted=useLiftedAlert(id,{message,label:retryLabel,retry:onRetry},blocking);
 useEffect(()=>{if(!lifted)return;report?.('fail',1);return()=>report?.('fail',-1);},[report,lifted]);
 return lifted?<span hidden data-lifted-alert=''/>:<FanState inline kind='error' className={styles.inlineError} title={message} actions={<FanAction onClick={onRetry}>{retryLabel}</FanAction>}/>;
}
/** Collects failures from every benefits section so the screen shows one alert per distinct message. */
function BenefitsAlerts({children}:{children:ReactNode}){
 const [entries,setEntries]=useState<Record<string,AlertEntry>>({});
 const registry=useRef<AlertRegistry>({register:(id,entry)=>{setEntries(current=>({...current,[id]:entry}));return()=>setEntries(current=>{const {[id]:_removed,...rest}=current;return rest;});}}).current;
 return <AlertContext.Provider value={registry}><AlertEntriesContext.Provider value={entries}>{children}</AlertEntriesContext.Provider></AlertContext.Provider>;
}
/** One alert per distinct message; its retry calls every failed request that shares the message. */
function BenefitsAlertList(){
 const entries=useContext(AlertEntriesContext),groups=new Map<string,AlertEntry[]>();
 for(const entry of Object.values(entries))groups.set(entry.message,[...(groups.get(entry.message)??[]),entry]);
 if(groups.size===0)return null;
 return <div className={styles.alertList}>{[...groups].map(([message,list])=><FanState inline key={message} kind='error' className={styles.inlineError} title={message} actions={<FanAction onClick={()=>list.forEach(entry=>entry.retry())}>{list[0].label}</FanAction>}/>)}</div>;
}
export function BenefitsComingSoon({locale,children,grouped}:{locale:AppLocale;children:ReactNode;grouped?:boolean}){
 const [counts,setCounts]=useState({fail:0,content:0}),report=useRef<SoonSignal['report']>((kind,delta)=>setCounts(current=>({...current,[kind]:Math.max(0,current[kind]+delta)}))).current,failed=counts.fail>0&&counts.content===0;
 const outer=useContext(AlertContext),block=<SoonContext.Provider value={{report}}><div className={grouped?`${styles.soon} ${styles.soonGroup}`:styles.soon} data-failed={failed?'':undefined}><div className={styles.soonContent} inert aria-hidden='true'>{children}</div>{!failed&&<p className={styles.soonNotice}>{groupBenefitsCopy(locale).soon}</p>}</div></SoonContext.Provider>;
 return outer?block:<BenefitsAlerts><BenefitsAlertList/>{block}</BenefitsAlerts>;
}

function BenefitsSkeleton({kind,label}:{kind:'wallet'|'event'|'support';label:string}){
 return <div role='status' aria-label={label} aria-busy='true' className={`${styles.loadingSkeleton} ${styles[`loading_${kind}`]}`}><div aria-hidden='true'>{(kind==='wallet'?[0,1,2]:kind==='event'?[0]:[0,1]).map(item=><div key={item}><i/><span><i/><i/></span></div>)}</div></div>;
}
/** Summary used by the local preview: the same balance cells as the wallet card. */
export function BenefitsSummary({locale,points,tickets,locked=false}:{locale:AppLocale;points?:string;tickets?:string;locked?:boolean}){
 const slot=(value?:string)=>locked?'locked' as const:value&&/\d/.test(value)?Number(value.replace(/\D/g,'')):'missing' as const;
 return <WalletBalances locale={locale} points={slot(points)} tickets={slot(tickets)}/>;
}
export function BenefitsCatalog({kind,locale,heading}:{kind:'raffles';locale:AppLocale;heading?:string}){
 const c=groupBenefitsCopy(locale),t=groupsCopy(locale),r=raffleCopy(locale),w=walletCopy(locale);
 const [cursor,setCursor]=useState<string>(),[previous,setPrevious]=useState<Array<GroupBenefitsCatalog['items'][number]>>([]);
 const resource=useGroupResource<GroupBenefitsCatalog>(`/api/groups/benefits?kind=${kind}${cursor?`&cursor=${encodeURIComponent(cursor)}`:''}`,parseRaffles);
 const items=[...new Map([...previous,...(resource.data?.items??[])].map(item=>[item.id,item])).values()];
 const more=resource.data?.nextCursor?<FanAction variant='text' className={styles.linkChip} onClick={()=>{setPrevious(items);setCursor(resource.data!.nextCursor!);}}>{t.more}</FanAction>:null;
 useSoonContent(items.length>0);
 const retry=()=>{if(cursor&&resource.failure?.code==='GROUP_BENEFITS_NOT_FOUND'){setPrevious([]);setCursor(undefined);resource.retry();}else resource.retry();};
 return <section className={styles.section} aria-label={kind==='raffles'?c.lucky:c.events}>
 {(heading||more)&&<div className={styles.sectionHead}>{heading&&<FanHeading>{heading}</FanHeading>}{more}</div>}
 <div className={kind==='raffles'?styles.raffleCards:styles.events}>
 {kind==='raffles'&&<Link className={styles.raffleCard} href={`/my/capsules?locale=${locale}` as Route}><img src='/images/groups/capsule-closed.png' alt='' width={80} height={80}/><strong>{capsuleCopy(locale).title}</strong><span>{w.tickets}</span><ChevronRight aria-hidden='true'/></Link>}
 {items.map(item=><Link className={kind==='raffles'?styles.raffleCard:styles.event} href={`${item.href}?locale=${locale}` as Route} key={`${kind}:${item.id}`}>
 {item.imageUrl?<GroupImage className={styles.eventImage} src={item.imageUrl} locale={locale} alt='' width={80} height={60}/>:<Ticket aria-hidden='true'/>}
 <span className={styles.raffleTitle}><small className={styles.eventType}>{kind==='raffles'?c.lucky:c.events} · {item.pageName}</small><strong>{item.title}</strong></span><span className={styles.raffleDetails}>{item.description&&<small>{item.description}</small>}{'rewardPoints' in item&&<small><EarnBadge variant="inline" locale={locale} points={item.rewardPoints}/></small>}{'closesAt' in item&&<small>{benefitsRaffleState(locale,item.status)} · {locale==='ko'?'마감':r.deadline} <time dateTime={item.closesAt}>{new Date(item.closesAt).toLocaleString(locale,{month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Seoul'})}</time></small>}</span><ChevronRight aria-hidden='true'/></Link>)}
 </div>
 {resource.loading&&(items.length?<p role='status'>{t.loading}</p>:<BenefitsSkeleton kind='event' label={t.loading}/>)}
 {resource.error&&<SoonAlert id='catalog' message={w.error} retryLabel={t.retry} onRetry={retry} blocking={items.length===0}/>}
 {resource.data&&!items.length&&<FanState inline kind='empty' title={c.empty}/>}
 </section>;
}
