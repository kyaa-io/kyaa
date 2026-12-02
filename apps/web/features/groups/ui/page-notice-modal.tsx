"use client";
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {useGroupRequest} from './use-group-resource';
import {FanDialog} from '@/components/fan-ui/fan-dialog';
import {FanText} from '@/components/fan-ui/fan-text';
import {cheerEventCopy} from '@/features/fanpage/domain/cheer-event-copy';
import {claimAutoModalSlot} from '@/features/notice/auto-modal-policy';
import type {AppLocale} from '@/i18n/locales';
import styles from './page-notice-modal.module.css';

const STORAGE_PREFIX='kyaa:page-notice:';
function remembered(key:string){try{return window.localStorage.getItem(STORAGE_PREFIX+key)==='seen';}catch{return false;}}
function remember(key:string){try{window.localStorage.setItem(STORAGE_PREFIX+key,'seen');}catch{/* Closing still works without storage. */}}

export function pageNoticeBlocked(){return document.querySelector('[role="dialog"], [role="alertdialog"], [data-overlay-host], [data-analytics-consent-bar]')||document.activeElement?.matches('input,textarea,select,[contenteditable="true"]');}

/** Closing by any route remembers this round; signed-in readers also sync with the server. */
export function PageNoticeModal({locale,storageKey,title,description,actionLabel,actionHref,enabled=true}:{locale:AppLocale;storageKey:string;title:string;description?:string;actionLabel:string;actionHref:string;enabled?:boolean}){
 const {request,authenticated,ready,ownerKey}=useGroupRequest();
 const key=`${ownerKey.split(':')[0]}:${storageKey}`,url=`/api/me/page-notices?key=${encodeURIComponent(storageKey)}`;
 const [open,setOpen]=useState(false),shown=useRef<string|null>(null);
 const [closedKey,setClosedKey]=useState<string|null>(null);
 const [verified,setVerified]=useState<string|null>(null);
 const dismissed=closedKey===key||(verified===key&&!open&&remembered(key));
 useEffect(()=>{
  if(!ready||!enabled)return;
  let active=true;
  setOpen(false);
  if(!authenticated){setVerified(key);return;}
  const sync=async()=>{
   try{
    if(remembered(key)){await request(url,{method:'POST'});}
    else {const value=await request(url) as {seen:boolean};if(value.seen)remember(key);}
   }catch{/* Local history remains usable when the server is unavailable. */}
   if(active)setVerified(key);
  };
  void sync();return()=>{active=false;};
 },[ready,enabled,authenticated,key,url,request]);
 useEffect(()=>{
  if(!enabled||!ready||verified!==key||shown.current===key)return;
  const check=()=>{
   if(shown.current===key||remembered(key)||document.visibilityState==='hidden')return;
   if(pageNoticeBlocked()||!claimAutoModalSlot(key))return;
   shown.current=key;setOpen(true);
  };
  check();
  const observer=new MutationObserver(check);
  observer.observe(document.body,{childList:true,subtree:true});
  const interval=window.setInterval(check,30_000);
  return()=>{observer.disconnect();window.clearInterval(interval);};
 },[enabled,ready,verified,key]);
 const close=()=>{remember(key);setClosedKey(key);setOpen(false);if(authenticated)void request(url,{method:'POST'}).catch(()=>undefined);};
 if(!enabled)return null;
 return <>
  {!dismissed && <span hidden data-page-notice-priority="" />}
  <PageNoticeDialog open={open&&verified===key} onClose={close} locale={locale} title={title}
    description={description} actionLabel={actionLabel} actionHref={actionHref}/>
 </>;
}

/** 홍보·공지 창의 공통 모양은 `FanDialog md`다(DESIGN.md 7). `secondary`는 바닥의 보조 선택(숨김 기간·다시 보지 않기)이다.
 * 보조 선택이 있는 창은 사용자가 열지 않은 홍보라 뒤로 가기 기록을 넣지 않는다. */
export function PageNoticeDialog({open,onClose,locale,title,description,actionLabel,actionHref,children,secondary}:{
 open:boolean;onClose:()=>void;locale:AppLocale;title:string;description?:string;
 actionLabel:string;actionHref:string;children?:ReactNode;secondary?:ReactNode;
}){
 const copy=cheerEventCopy(locale,false);
 return <FanDialog open={open} size='md' trackHistory={!secondary} onOpenChange={next=>{if(!next)onClose();}} title={title} closeLabel={copy.close}
   primary={{label:actionLabel,href:actionHref,onClick:onClose}} footerStart={secondary}>
  {children||description?<div className={styles.content}>
   {children}
   {description?<FanText as='p' role='body' className={styles.description}>{description}</FanText>:null}
  </div>:null}
 </FanDialog>;
}
