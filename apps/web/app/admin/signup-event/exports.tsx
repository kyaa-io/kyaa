'use client';
import { useRef, useState } from 'react';
import { useByUsAuth } from '@/features/auth/client/cognito-auth';
import { FanAction } from '@/components/fan-ui/fan-action';
/** 이 관리자 화면은 한국어만 쓴다. */
const firstDrawQuestionKo='추첨은 한 번만 저장되고 되돌릴 수 없습니다. 지금 추첨할까요?';
/** 첫 추첨 전에만 묻는다. 이미 저장된 추첨이 있으면 같은 명단을 다시 받는 것이라 바로 내려받는다. 상태를 못 읽으면 묻는다. */
async function confirmFirstDraw(token:string){
 try{
  const response=await fetch('/api/admin/signup-event?kind=draw',{headers:{authorization:`Bearer ${token}`}});
  if(response.ok&&(await response.json() as {drawn?:unknown}).drawn===true)return true;
 }catch{/* 아래 확인 창으로 */}
 return window.confirm(firstDrawQuestionKo);
}
export function SignupEventExports() {
 const auth=useByUsAuth();
 const [pending,setPending]=useState(false),[error,setError]=useState('');
 const requestId=useRef<string|null>(null);
 async function download(draw:boolean) {
  if(!auth.authenticated){auth.login();return;}
  setPending(true);setError('');
  try {
   const token=await auth.getAccessToken();if(!token)throw new Error('auth');
   if(draw&&!await confirmFirstDraw(token))return;
   if(draw)requestId.current??=crypto.randomUUID();
   const response=await fetch('/api/admin/signup-event',{method:draw?'POST':'GET',headers:{authorization:`Bearer ${token}`,...(draw?{'content-type':'application/json'}:{})},...(draw?{body:JSON.stringify({quantity:17,requestId:requestId.current})}:{})});
   if(!response.ok)throw new Error('export');
   const url=URL.createObjectURL(await response.blob());
   const anchor=document.createElement('a');anchor.href=url;anchor.download=draw?'signup-winners.csv':'signup-participants.csv';anchor.click();URL.revokeObjectURL(url);
   if(draw)requestId.current=null;
  }catch{setError('내려받지 못했어요. 다시 시도해 주세요.');}
  finally{setPending(false);}
 }
 return <>
  <FanAction type="button" disabled={pending||!auth.ready} onClick={()=>download(false)}>응모자 내려받기</FanAction>

  <FanAction type="button" disabled={pending||!auth.ready} onClick={()=>download(true)}>17명 추첨 명단 내려받기</FanAction>
  <p role="status">{error}</p>
 </>;
}
