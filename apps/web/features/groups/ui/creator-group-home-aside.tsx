"use client";
import {CreatorAttendanceDialog} from "@/features/dukjil/ui/creator-attendance-dialog";
import {WalletAttendanceDialog} from "@/features/group-wallet/ui/wallet-screen";
import {DukjilProvider} from "@/features/dukjil/ui/dukjil-provider";
import {FanMissions} from "@/features/dukjil/ui/fan-missions";
import {PointsUseEntry} from "@/features/group-wallet/ui/points-use-entry";
import {JjinfanGauge} from "@/features/rankings/ui/jjinfan-gauge";
import {useDukjil} from "@/features/dukjil/ui/dukjil-provider";
import {useRef,useState} from "react";
import {useOptionalGroupPage} from './group-page-context';
import {useCompactHeader} from './group-page-menu';
import {useSearchParams} from "next/navigation";
import {CreatorScheduleCard} from './creator-schedule-card';
import type {PublishedCelebrity} from '@/server/content/content-domain';
import {z} from 'zod';
import {BookOpen,ArrowRight} from 'lucide-react';
import {FanAction} from '@/components/fan-ui/fan-action';
import {PassportIdentityArtwork} from '@/features/passport/ui/passport-identity-artwork';
import {StampArtwork} from '@/features/passport/ui/passport-stamp-artwork';
import {stampTypeSchema} from '@/features/passport/domain/passport-read-model';
import {firstReactionStampSchema,passportStampDisplay} from '@/features/passport/domain/first-like-stamp';
import {CommunityStampArtwork} from '@/features/community-stamps/ui/community-stamp-artwork';
import {useCommunityStamps} from '@/features/community-stamps/ui/use-community-stamps';
import type {MySummary} from '@/features/my/domain/my-summary';
import type {AppLocale} from '@/i18n/locales';
import {toContentLocale} from '@/i18n/locales';
import {walletCopy} from '@/features/group-wallet/ui/copy';
import {capsuleCopy} from '@/features/group-capsule/copy';
import {raffleCopy} from '@/features/group-raffle/copy';
import {useGroupResource} from './use-group-resource';
import {groupsCopy} from './copy';
import {FanGradeCard} from '@/features/rewards/ui/fan-grade-card';
import {filledSlotArt,nextTierStep,usePassportBook} from '@/features/my/ui/my-passport-card';
import {creatorAsideCopy} from './creator-aside-copy';
import styles from './groups.module.css';
const schema=z.object({passport:z.object({id:z.uuid(),stamps:z.array(z.object({id:z.uuid(),type:stampTypeSchema,issuedAt:z.string()})),activities:z.array(z.object({stampId:z.uuid().nullable(),points:z.number().int()})),stampSummary:z.object({total:z.number().int().nonnegative()}),firstReaction:firstReactionStampSchema.nullable().optional()})}),parse=(v:unknown)=>schema.parse(v).passport;
export function CreatorGroupHomeAside(props:Parameters<typeof CreatorGroupHomeAsideBody>[0]){return <DukjilProvider slug={props.slug} locale={props.locale} hasPassport={props.owned?Boolean(props.owned.passport):undefined}><CreatorGroupHomeAsideBody {...props}/></DukjilProvider>;}
/** `minimal`(kyaa wave 브랜드 홈, Figma 58:1586): 바로가기·팬 활동·팬등급만 두고 일정·찐팬 게이지·패스포트·포인트 칸은 뺀다. */
function CreatorGroupHomeAsideBody({slug,locale,owned,passportId,compact=false,minimal=false,schedule,celebrity,shortcuts}:{shortcuts?:React.ReactNode;minimal?:boolean;slug:string;locale:AppLocale;celebrity?:PublishedCelebrity;compact?:boolean;schedule?:{label:string;note:string};owned?:MySummary['creators'][number];passportId?:string|null}){
 const returnParam=useSearchParams()?.get('returnTo'),dukjil=useDukjil();
 const [attendanceOpen,setAttendanceOpen]=useState(false);
 const attendanceTrigger=useRef<HTMLElement|null>(null);
 const closeAttendance=()=>{setAttendanceOpen(false);requestAnimationFrame(()=>attendanceTrigger.current?.focus());};
 const book=usePassportBook(owned?.passport?.id);
 const bookArt=filledSlotArt(book.page);
 const t=groupsCopy(locale),c=creatorAsideCopy(locale),w=walletCopy(locale),framed=useOptionalGroupPage(),groupData=framed?.detail,narrow=useCompactHeader(),r=useGroupResource(owned?.passport?`/api/passports/${owned.passport.id}?locale=${toContentLocale(locale)}&tierStages=1`:null,parse),community=useCommunityStamps(),records=community.state.status==='ready'?community.state.data.stamps.filter(stamp=>stamp.kind==='welcome'||['first_comment','daily_checkin'].includes(stamp.kind)&&stamp.celebritySlug===slug):[],milestones=['welcome','first_comment','daily_checkin'].flatMap(kind=>{const list=records.filter(stamp=>stamp.kind===kind).sort((a,b)=>b.issuedAt.localeCompare(a.issuedAt));return list[0]?[list[0]]:[];}),legacy=r.data?passportStampDisplay({...r.data,stamps:r.data.stamps.map(stamp=>({...stamp,points:r.data!.activities.find(item=>item.stampId===stamp.id)?.points}))}):{stamps:[],totalCount:0},passportHref=passportId?`/passports/${passportId}?locale=${locale}`:`/${slug}?locale=${locale}&tab=certifications`;
 return <aside className={`${styles.creatorHomeAside} ${compact?styles.creatorPostAside:""}`}>{shortcuts}{!compact&&!minimal&&celebrity&&<CreatorScheduleCard celebrity={celebrity} locale={locale} schedule={schedule}/>}<FanMissions locale={locale} slug={slug} title={locale==='ko'?'팬 활동':t.activities} passportHref={passportHref} proofHref={groupData&&!(groupData.page.kind==='fan'&&groupData.page.slug===slug&&groupData.page.celebrityId)?`/pages/groups/${groupData.page.id}/missions?locale=${locale}`:`/${slug}?tab=certifications&locale=${locale}${returnParam?`&returnTo=${encodeURIComponent(returnParam)}`:""}`} onAttendance={trigger=>{attendanceTrigger.current=trigger;setAttendanceOpen(true);}} footer={<FanGradeCard locale={locale} href={owned?.passport?`/guide/jjinfan?locale=${locale}`:passportHref} tier={owned?.passport?.tier} stage={owned?.passport?.stageProgress} step={owned?.passport?nextTierStep(locale,owned.passport):null}/>}/>{!narrow&&!minimal&&<JjinfanGauge slug={slug} locale={locale}/>}{!compact&&!minimal&&<section className={styles.creatorPassportCard}><h2>{c.passport}</h2>{owned?.passport&&r.data?<div className={styles.asidePassportBook}><PassportIdentityArtwork celebrity={owned.celebrity} level={owned.passport.tier} stamps={[]} slotArt={bookArt} totalCount={book.page?.filled??legacy.totalCount+milestones.length} locale={locale}/><ul className={styles.asidePassportStamps}>{milestones.map(stamp=><li key={stamp.id}><CommunityStampArtwork kind={stamp.kind} locale={locale} size={48} decorative/></li>)}{legacy.stamps.slice(0,Math.max(0,9-milestones.length)).map(stamp=><li key={stamp.id}><StampArtwork type={stamp.type} locale={locale} celebrityName={owned.celebrity.name} issuedAt={stamp.issuedAt} points={stamp.points} compact/></li>)}</ul></div>:<BookOpen size={40} aria-hidden='true'/>}{r.error&&<FanAction onClick={r.retry}>{t.retry}</FanAction>}<FanAction variant="text" href={passportHref} trailingIcon={<ArrowRight/>}>{c.open}</FanAction></section>}{!minimal&&<PointsUseEntry locale={locale}/>}{attendanceOpen&&(dukjil?.status==='on'?<CreatorAttendanceDialog pageName={celebrity?.name??framed?.celebrity?.name??framed?.page?.name} reviewHref={passportHref} open onClose={closeAttendance}/>:<WalletAttendanceDialog locale={locale} open onClose={closeAttendance}/>)}</aside>;
}
