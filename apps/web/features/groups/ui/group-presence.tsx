"use client";
import { FanText } from '@/components/fan-ui/fan-text';
import { fanUiText } from '@/components/fan-ui/fan-ui-copy';
import { RollingNumber } from '@/components/fan-ui/rolling-number';
import { FanSkeleton, FanSkeletonStatus } from '@/components/fan-ui/fan-skeleton';
import Link from '@/components/fan-ui/hover-prefetch-link';
import type { Route } from 'next';
import { Radio } from 'lucide-react';
import type { AppLocale } from '@/i18n/locales';
import { useGroupPresence } from './use-group-presence';
import { useOptionalGroupPage } from './group-page-context';
import { groupsCopy } from './copy';
import { presenceCopy, presenceUnavailableCopy } from './presence-copy';
import { membersAndRank } from './home-copy';
import { PageChallengeStat } from './page-challenge-stat';
import styles from './group-presence.module.css';

function metric(locale:AppLocale,key:'fanCount'|'presenceNow'|'presenceToday',value:number){
  const [before,after]=fanUiText(locale,key,['\u0001']).split('\u0001');
  return <>{before}<RollingNumber value={value} format={n=>n.toLocaleString(locale)} initialFromZero emphasized />{after}</>;
}

function VisitMetrics({data,locale}:{data:{onlineCount:number;todayCount:number};locale:AppLocale}) {
 return <>
  {data.onlineCount>0&&<span className={styles.item} data-presence='online'><span className={styles.onlineDot} aria-hidden="true"/>{metric(locale,'presenceNow',data.onlineCount)}</span>}
  {data.todayCount>0&&<span className={styles.item} data-presence='today'>{metric(locale,'presenceToday',data.todayCount)}</span>}
 </>;
}

/** 머리의 수치 한 줄(261107-2 U1, FB-1129): `팬 123 · 지금 접속 4 · 오늘 방문 31 · 찐팬 100 도전 중 1/100`. 팬 수는 늘 첫 값이고 같은 수를 머리의 다른 곳에 다시 적지 않는다.
 * 0인 접속·방문은 그리지 않는다. 한 줄 24px에서 시작하고 좁으면 값이 통째로 다음 줄로 내려간다.
 * `noPage`: 이 주소에는 모임 기록이 없어(kyaa wave 브랜드 홈: groups/resolve 404) 읽을 접속 현황이 없다. 뼈대 없이 팬 수만 그린다.
 * `memberCount={null}`: 팬 수를 읽지 못했다. 그 칸을 뼈대로 두지 않고 비운다. */
export function GroupPresence({pageId,locale,member=false,mode="compact",memberCount,challengeSlug,linkMembers=false,noPage=false}:{pageId:string|null;locale:AppLocale;member?:boolean;mode?:"hidden"|"compact";memberCount?:number|null;linkMembers?:boolean;/** 찐팬 100 챌린지 항목을 읽을 팬페이지(VISUAL-K ②). */challengeSlug?:string;noPage?:boolean}){
 const r=useGroupPresence(pageId,true,member),t=groupsCopy(locale),c=presenceCopy(locale);
 // 팬페이지면 연결 계정 닉네임 대신 그 페이지의 표시 이름(예: 엘리나)을 쓴다(11/13 감독).
 const group=useOptionalGroupPage(),pageName=group?.celebrity?.name;
 // 팬페이지에는 '팬·랭킹' 탭이 없어 팬 수가 팬 목록의 입구다.
 let membersHref:Route|undefined;
 if((linkMembers||challengeSlug)&&group)membersHref=group.hrefFor('members');
 if(mode==='hidden')return null;
 const fanClass=`${styles.item} ${styles.fanCount}`;
 const fans=memberCount===null?null:memberCount===undefined?<span className={styles.item}><FanSkeleton width={56} height={16}/></span>:membersHref&&group
  ?<Link className={`${fanClass} ${styles.fanLink}`} href={membersHref} scroll={false} title={membersAndRank[locale]} aria-current={group.activeTab==='members'?'page':undefined} onNavigate={()=>group.selectTab('members')} onPointerEnter={()=>group.preloadTab('members')} data-fan-count=''>{metric(locale,'fanCount',memberCount)}</Link>
  :<span className={fanClass} data-fan-count=''>{metric(locale,'fanCount',memberCount)}</span>;
 if(!r.data&&noPage){
  if(!fans&&!challengeSlug)return null;
  return <section className={styles.line} aria-label={t.groups}>{fans}{challengeSlug&&<PageChallengeStat slug={challengeSlug} locale={locale} className={styles.item}/>}</section>;
 }
 if(!r.data)return <section className={styles.line} aria-label={t.groups} aria-busy={r.error?undefined:true}>{fans}{r.error
  ?<span className={styles.error} role='status'><span className={styles.errorText}>{presenceUnavailableCopy[locale]}</span><button type='button' className={styles.retry} onClick={r.retry}>{t.retry}</button></span>
  :<><span className={styles.pending}><FanSkeleton width={72} height={16}/></span><FanSkeletonStatus locale={locale}/></>}</section>;
 const seen=r.data.artists.filter(artist=>artist.online||artist.visitedToday),live=seen.some(artist=>artist.online)?seen.filter(artist=>artist.online):seen,online=live.some(artist=>artist.online);
 // 아티스트 표시는 팬 수 바로 뒤에 둔다(390에서 줄 끝에 잘리지 않게). 지금 접속 중이면 핑크 알약 + 점이 세 번 퍼진다.
 return <section className={styles.line} aria-label={t.groups}>{fans}
  {live.length>0&&<span className={styles.artist} data-online={online} role={online?'status':undefined}>{online?<span className={styles.liveDot} aria-hidden='true'/>:<Radio size={16} aria-hidden='true'/>}<strong className={styles.artistName}>{pageName??live.map(artist=>artist.nickname).join(', ')}</strong><span className={styles.artistState}>{online?c.connected:c.visited}</span></span>}
  <VisitMetrics data={r.data} locale={locale}/>
  {challengeSlug&&<PageChallengeStat slug={challengeSlug} locale={locale} className={styles.item}/>}
 </section>;
}
