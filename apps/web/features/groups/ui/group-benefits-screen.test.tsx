import {act,configure,fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {clearResources} from "@/components/fan-ui/resource-cache";

import {beforeEach,expect,it,vi} from 'vitest';
import {APP_LOCALES} from '@/i18n/locales';
import {signupRaffleHomeBanner} from '@/features/home/domain/signup-raffle-home-banner';
import {GoodsMenuProvider} from '@/features/groups/goods-menu';
import {ChemiReleaseProvider} from '@/features/chemi/ui/chemi-release';
import {MyDailyMissions,MyHeartExchange,GroupBenefitsScreen,BenefitsCatalog,BenefitsComingSoon} from './group-benefits-screen';
import {useGroupRequest} from './use-group-resource';
import type {AppLocale} from '@/i18n/locales';
import {groupBenefitsCopy} from './group-benefits-copy';
import {walletCopy} from '@/features/group-wallet/ui/copy';
import {heldTicketsText,luckyEntryText} from './lucky-guide-copy';
import {goodsMileageBalance} from '@/features/groups/goods-menu-copy';
import {rewardedExchangeCopy} from '@/features/group-wallet/ui/rewarded-copy';
import {resetDukjilCatalogCache} from '@/features/dukjil/ui/dukjil-provider';// Blurred sections stay mounted as aria-hidden; their data contracts are still asserted here.
configure({defaultHidden:true});
const capsule=vi.hoisted(()=>({open:false}));
vi.mock('@/features/capsule-machine/domain',async(original)=>{const actual=await original<typeof import('@/features/capsule-machine/domain')>();return {...actual,get CAPSULE_DRAW_OPEN(){return capsule.open;}};});
const adUnit=vi.hoisted(()=>({value:'/123/rewarded' as string|undefined}));
vi.mock('@/features/group-wallet/ui/google-rewarded-ad',()=>({rewardedAdUnit:()=>adUnit.value}));
const bias=vi.hoisted(()=>({value:{status:'error',options:[],selected:null,unverified:null,select:()=>{},retry:()=>{}} as any}));
vi.mock('@/features/selected-bias/ui/use-selected-bias',()=>({useSelectedBias:()=>bias.value}));
const auth=vi.hoisted(()=>({ready:true,authenticated:true,user:{id:'owner-a'},getAccessToken:vi.fn(async()=> 'synthetic-token')}));
const session=vi.hoisted(()=>({ready:true,ownerId:'owner-a',generation:0}));
vi.mock('@/features/auth/client/cognito-auth',()=>({useByUsAuth:()=>auth}));
vi.mock('@/components/byus-session-provider',()=>({useByUsSession:()=>session}));
vi.mock('@/components/fan-shell/fan-app-shell',()=>({fixedMenuLabel:{chemi:'케미'},FanAppFrame:({children}:any)=><div>{children}</div>,FanContentContainer:({children,id,'data-dukjil-side':side}:any)=><main id={id} data-dukjil-side={side}>{children}</main>}));
const id='10000000-0000-4000-8000-000000000001',second='10000000-0000-4000-8000-000000000002';
const wallet={sequence:1,points:137,tickets:7,policyVersion:'group-wallet-v1',pointCost:100,writeFenced:false,attendance:{date:'2026-11-01',checkedIn:true,streak:1,nextBonusIn:6}};
const raffle={id,pageId:id,pageName:'Actual page',title:'First raffle',description:'Original description',imageUrl:null,href:`/pages/groups/${id}/raffles/${id}`,status:'open',closesAt:'2100-12-31T00:00:00Z'};
const uid=(n:number)=>`50000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const joined=(count:number)=>Array.from({length:count},(_,i)=>({id:uid(i+1),kind:'fan',celebrityId:uid(i+101),slug:`c${i+1}`,name:`Creator ${i+1}`,description:'d',imageUrl:null,question:null,memberCount:1}));
const rankRows=(count:number)=>Array.from({length:count},(_,i)=>({rank:i+1,slug:`r${i+1}`,name:`Ranked ${i+1}`,imageUrl:null,score:100-i,jjinfanCount:i,myHearts:rankMine}));
let fail=false,failCreators=false,empty=false,invalidCursor=false,joinedCount=0,rankCount=0,catalogOn=true,spotlightCount=0,spotlightFails=false,rankMine:number|null=null;
const requests:string[]=[];
// E4: the favorite's creator lucky draws (open, upcoming, closed, cancelled) and its row in the home creator ranking.
const day=86_400_000,iso=(offset:number)=>new Date(Date.now()+offset).toISOString();
const pickupPolicy={version:'test-pickup-v1',method:'on_site_pickup',shippingCountry:null,requiresShippingAcknowledgment:false,recipientWindowDays:7,pickupEndsOn:'2100-01-01',pickupVenue:{ko:'v',en:'v'},pickupInstructions:{ko:'i',en:'i'}};
const creatorRaffle=(n:number,status:string,opens:number,closes:number)=>({id:uid(300+n),benefitId:uid(400+n),title:`Gift ${n}`,summary:'s',imageUrl:null,winnerQuantity:3,status,entryOpensAt:iso(opens),entryClosesAt:iso(closes),resultsPublishedAt:null,fulfillmentMethod:'on_site_pickup',perFanTicketLimit:null,requiresFanVerification:true,fulfillmentPolicy:pickupPolicy});
const allRaffles=()=>[creatorRaffle(3,'closed',-10*day,-2*day),creatorRaffle(2,'preparing',3*day,10*day),creatorRaffle(1,'open',-day,7*day),creatorRaffle(4,'cancelled',-day,7*day)];
let creatorRaffles:unknown[]=[],homeRows:unknown[]=[],roadmapBody:unknown=null;
let homeComparable=true;
beforeEach(()=>{capsule.open=false;homeComparable=true;creatorRaffles=allRaffles();homeRows=[{rank:3,slug:'bias-x',name:'Bias X',imageUrl:null,score:125,hearts:795,challenge:false,delta:1,weekGain:null}];roadmapBody=null;bias.value={status:'error',options:[],selected:null,unverified:null,select:()=>{},retry:()=>{}};resetDukjilCatalogCache();fail=false;failCreators=false;empty=false;invalidCursor=false;joinedCount=0;rankCount=0;catalogOn=true;spotlightCount=0;spotlightFails=false;rankMine=null;requests.length=0;auth.authenticated=true;session.ownerId='owner-a';session.generation=0;
 vi.stubGlobal('fetch',vi.fn(async(url:string,init?:RequestInit)=>{
  expect(init?.method??'GET').toBe('GET');requests.push(url);
  if(url==='/api/me/wallet/history')return Response.json({entries:[]});
  if(url.startsWith('/api/benefits?')){
   expect(new URL(url,'https://local.test').searchParams.get('celebrity')).toBeTruthy();
   return Response.json({benefits:[]});
  }
  if(url==='/api/me/wallet')return Response.json(wallet);
  // 굿즈 탭 요약 카드만 24시간 증감을 함께 묻는다(제보 199427).
  if(url==='/api/me/wallet?delta=24h')return Response.json({...wallet,pointsDelta24h:27});
  if(url.startsWith('/api/me/dukjil/today'))return Response.json({kstDate:'2026-11-06',policyActive:true,totalPoints:0,actions:{},attendance:null,hasPassport:null});
  if(url.startsWith('/api/dukjil/catalog'))return Response.json(catalogOn?{version:1,rules:{checkin:{points:2},post:{points:20},comment:{points:3},share:{points:10}},missionBook:null}:{version:null,rules:{},missionBook:null});
  if(url.startsWith('/api/groups?limit=4&type=fan&sort=today'))return spotlightFails?Response.json({error:{code:'X'}},{status:500}):Response.json({items:joined(spotlightCount).map(page=>({...page,memberCount:1200000})),nextCursor:null});
  if(url.startsWith('/api/groups?mine=joined&limit=50'))return Response.json({items:joined(joinedCount),nextCursor:null});
  if(url.startsWith('/api/me/attendance?creators='))return Response.json({kstDate:'2026-11-06',items:joined(joinedCount).map((page,i)=>({celebrityId:page.celebrityId,attendedToday:i===0,streak:i===0?3:0,nextBonusIn:4,hasPassport:true}))});
  if(/^\/api\/celebrities\/[^/]+\/raffles/.test(url))return Response.json({raffles:creatorRaffles});
  if(url.startsWith('/api/rankings/home'))return Response.json({day:'2026-11-08',computedAt:'2026-11-08T00:00:00Z',comparable:homeComparable,weekGainDays:null,rows:homeRows});
  if(url.startsWith('/api/groups/capsules'))return Response.json({items:[],nextCursor:null}); // B2 capsule machine: none public
  if(/^\/api\/me\/passports\/[^/]+\/roadmap/.test(url))return Response.json(roadmapBody);
  if(url.startsWith('/api/rankings/creators'))return Response.json({period:'week',periodStart:'2026-11-02',computedAt:'2026-11-06T00:00:00Z',rows:rankRows(rankCount)});
  if(url.includes('/api/public/celebrities')&&failCreators)return Response.json({error:{code:'UNAVAILABLE'}},{status:503});
  if(url.includes('/api/public/celebrities'))return Response.json({celebrities:[{slug:'synthetic-creator',name:'Actual creator'}]});
  const q=new URL(url,'https://local.test').searchParams,kind=q.get('kind');
  if(invalidCursor&&q.has('cursor'))return Response.json({error:{code:'GROUP_BENEFITS_NOT_FOUND'}},{status:404});
  if(fail)return Response.json({error:{code:'UNAVAILABLE'}},{status:503});
  if(empty)return Response.json({kind,items:[],nextCursor:null});
  if(kind==='missions')return Response.json({kind,items:[{id,pageId:id,pageName:'Actual page',title:'Survey',description:'Original question',imageUrl:null,href:`/pages/groups/${id}/missions/${id}`,status:'published',submissionKind:'survey',rewardPoints:0}],nextCursor:null});
  return Response.json({kind,items:[q.has('cursor')?{...raffle,id:second,title:'Second raffle'}:raffle],nextCursor:q.has('cursor')?null:id});
 }));
});
function LuckyCatalog({locale}:{locale:AppLocale}){const owner=useGroupRequest();return <BenefitsComingSoon locale={locale} grouped><section><BenefitsCatalog key={`raffles:${owner.ownerKey}`} kind='raffles' locale={locale} heading={groupBenefitsCopy(locale).lucky}/></section></BenefitsComingSoon>;}
const renderCatalog=(locale:AppLocale='ko')=>render(<LuckyCatalog locale={locale}/>);
const favorite={slug:'bias-x',name:'Bias X',image:'/x.webp',passportId:uid(900),tier:'Silver',stage:null,hearts:3};
const withFavorite=()=>{bias.value={status:'ready',options:[favorite],selected:favorite,unverified:null,select:()=>{},retry:()=>{}};};
function duoData() {
 withFavorite(); joinedCount=2;
 const base=fetch;
 vi.stubGlobal('fetch',vi.fn((url:string,init?:RequestInit)=>{
  if(url.includes('/fans?'))return Promise.resolve(Response.json({likeCount:0,fanCount:12,publicFanCount:12,fans:[]}));
  if(url.startsWith('/api/groups/resolve/'))return Promise.resolve(Response.json({page:joined(1)[0],membership:null,bookmarked:false}));
  if(url.includes('/public-people?'))return Promise.resolve(Response.json({items:Array.from({length:5},(_,i)=>({nickname:'Fan '+(i+1),avatarUrl:null,tier:'Silver',hearts:3280-i,stamps:4,first_jjinfan_at:null})),nextCursor:null}));
  if(url.includes('/leaderboard?'))return Promise.resolve(Response.json({membershipCount:12,fanCount:12,available:false,asOf:'2026-11-10T00:00:00Z',rows:[],me:null}));
  if(url==='/api/me/wallet/history')return Promise.resolve(Response.json({entries:[1,2,3].map((n)=>({id:uid(n),asset:'fan_point',amount:20,sourceType:'dukjil_action',sourceId:uid(n+100),celebrityId:null,actionKey:'post',createdAt:'2026-11-09T10:'+String(35-n)+':00Z'}))}));
  return base(url,init);
 }));
}
it.each([true,false])('사용자 11/30 23:1x: 덕질 탭 지갑 칸은 마일리지 응모 하나이고 응모권 교환이 없다. 보유 응모권은 장수만 적고 응모 내역으로 간다(굿즈 메뉴 켜짐 %s)',async(goods)=>{
 duoData();const view=render(<GoodsMenuProvider enabled={goods}><GroupBenefitsScreen locale='ko' hotBanner={signupRaffleHomeBanner('ko')}/></GoodsMenuProvider>);
 await screen.findByText(goods ? '137' : goodsMileageBalance('ko',137),{selector:'[data-wallet-card] *'});
 const lucky=view.container.querySelector('[data-lucky-section]') as HTMLElement,text=luckyEntryText('ko');
 expect(lucky).toHaveTextContent(text.entry);expect(lucky).toHaveTextContent(text.earn);
 const hero=view.container.querySelector('[data-home-hero-banner][data-full-bleed]');
 if(goods) expect(hero!.compareDocumentPosition(lucky)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 else expect(hero).toBeNull();
 const held=lucky.querySelector('[data-held-tickets]')!;
 expect(goods ? held : held.querySelector('a')).toHaveAttribute('href','/my/raffles?locale=ko');
 if(goods) {
  expect(within(lucky).getByRole('heading',{name:'럭키드로우'})).toBeVisible();
  expect(lucky.querySelectorAll('[data-wallet-card="goods"] dd')[1]).toHaveTextContent(/^7장$/);
  expect(lucky.querySelector('[data-wallet-card="goods"] [data-summary="points"] [data-points-delta="up"]')).toHaveTextContent(/^27$/);
  expect(requests).toContain('/api/me/wallet?delta=24h');
 } else expect(held).toHaveTextContent(/^보유 응모권 7장›$/);
 expect(lucky.textContent).not.toMatch(/교환|획득|응모권 1장|100 ?마일리지 ?사용/);
 expect(within(lucky).queryByRole('button',{name:/교환/})).toBeNull();
 expect(view.container.querySelector('[data-column="tickets"]')).toBeNull();
});
it.each(APP_LOCALES)('덕질 탭 지갑 칸(%s)은 팬페이지·덕질미션북과 같은 원본 문장을 쓰고 광고 교환 라벨이 없다',async(locale)=>{
 duoData();const view=render(<GroupBenefitsScreen locale={locale}/>);
 await waitFor(()=>expect(view.container.querySelector('[data-held-tickets]')).not.toBeNull());
 expect(view.container.querySelector('[data-held-tickets]')!.textContent).toContain(heldTicketsText(locale,7));
 const card=view.container.querySelector('[data-wallet-card="lucky"]') as HTMLElement,{title,entry,earn}=luckyEntryText(locale);
 for(const line of [title,entry,earn,goodsMileageBalance(locale,137)])expect(card.textContent).toContain(line);
 expect(card.textContent).not.toContain(rewardedExchangeCopy(locale).adExchange);
});
it('보유 응모권이 0장이면 그 줄은 없다',async()=>{
 duoData();const base=fetch;
 vi.stubGlobal('fetch',vi.fn((url:string,init?:RequestInit)=>url==='/api/me/wallet'?Promise.resolve(Response.json({...wallet,tickets:0})):base(url,init)));
 const view=render(<GroupBenefitsScreen locale='ko'/>);await screen.findByText(goodsMileageBalance('ko',137),{selector:'[data-wallet-card] *, [class*="goodsMileage"]'});
 expect(view.container.querySelector('[data-held-tickets]')).toBeNull();
 expect(view.container.querySelector('[data-wallet-card]')!.textContent).not.toContain('보유 응모권');
});
it('MY 의 하트 칸에는 교환·받기 버튼이 없다',async()=>{
 withFavorite();roadmapBody={passportId:uid(900),celebrityId:uid(901),hearts:3,pages:[{pageNo:1,slots:Array.from({length:9},(_,i)=>({slotNo:i+1,kind:null,state:'filled',stampId:null,clearedAt:null})),filled:9,claimable:true,claimed:false,locked:false,lockedReason:null}]};
 render(<MyHeartExchange locale='ko'/>);
 await waitFor(()=>expect(document.querySelector('[data-wallet-part="hearts"] a')).not.toBeNull());
 expect(document.querySelector('[data-cell="hearts"]')).toBeNull();
 expect(within(document.body).queryByRole('button',{name:/교환|준비 중/})).toBeNull();
 expect(within(document.body).queryByRole('link',{name:'받기'})).toBeNull();
});
it('preserves the lucky draw and mission order with one check-in action',async()=>{
 duoData(); const v=render(<GroupBenefitsScreen locale='ko'/>);
 await screen.findByText('글쓰기');
 const blocks=v.container.querySelectorAll('[data-duo-profile],[data-duo-lucky],[data-wallet-card],[data-fan-missions],[data-duo-today],[data-duo-rail],[data-duo-history]');
 expect([...blocks].map(el=>el.getAttributeNames().find(n=>n.startsWith('data-duo-')||n==='data-wallet-card'||n==='data-fan-missions'))).toEqual(['data-wallet-card','data-duo-lucky','data-fan-missions']);
 expect(v.container.querySelector('[data-wallet-card]')).toHaveAttribute('data-wallet-card','lucky');
 // C4: no blur, no cover, no inert ancestor; only the enter button rests, with its reason attached.
 const card=v.container.querySelector('[data-duo-lucky]') as HTMLElement;
 expect(card.closest('[inert],[aria-hidden="true"],[aria-disabled="true"]')).toBeNull();
 expect(screen.queryByRole('status')).toBeNull();
 const enter=within(card).getByRole('button',{name:'응모하러 가기'});
 expect(enter).toBeDisabled();expect(enter).not.toHaveAttribute('href');
 expect(document.getElementById(enter.getAttribute('aria-describedby')!)).toHaveTextContent('준비 중');
 expect(card).toHaveAttribute('data-lucky-paused');expect(card).toHaveAttribute('data-lucky-module');
 expect(card.querySelector('[data-lucky-stage]')).not.toBeNull();
 expect(v.container.querySelectorAll('[data-mission="checkin"]')).toHaveLength(1);
 expect(v.container.querySelector('[data-duo-today]')).toBeNull();
 expect(v.container.querySelector('[data-wallet-card]')?.querySelector('.lucide-chevron-right')).toBeNull();
});
it('대표 11/14 22:25 덕질배너1: the banner sits between the lucky draw and the missions, and without one there is no row, no wrapper and no grid flag',async()=>{
 duoData(); const asset={id:uid(900),url:'/dukjil-banner.webp',width:716,height:320,mimeType:'image/webp',revision:1};
 const banner={id:uid(901),kind:'announcement' as const,celebrityId:null,placement:'dukjil_mid' as const,category:'event' as const,title:'영수증 버리지 마세요',description:'',ctaLabel:'보기',href:'/guide/dukjil',alt:'영수증 버리지 마세요',desktopImage:{...asset,width:2720,height:480},mobileImage:asset};
 const v=render(<GroupBenefitsScreen locale='ko' banner={banner}/>);
 await screen.findByText('글쓰기');
 const slot=v.container.querySelector('[data-dukjil-banner-slot]')!,lucky=v.container.querySelector('[data-lucky-section]')!,missions=v.container.querySelector('[data-missions-section]')!;
 expect(lucky.compareDocumentPosition(slot)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(slot.compareDocumentPosition(missions)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(slot.querySelector('a')).toHaveAttribute('href','/guide/dukjil?locale=ko');
 expect(slot.querySelector('[data-banner-size="mid"]')).not.toHaveAttribute('data-split');
 expect(v.container.querySelector('[data-dukjil-banner]')).not.toBeNull();
 v.unmount();
 const none=render(<GroupBenefitsScreen locale='ko'/>);
 await screen.findByText('글쓰기');
 expect(none.container.querySelector('[data-dukjil-banner-slot]')).toBeNull();
 expect(none.container.querySelector('[data-dukjil-banner]')).toBeNull();
});
it('대표 11/15 17:34 덕질배너2: the vertical banner is its own column after the body, flags the page, and without one nothing is drawn',async()=>{
 duoData(); const asset={id:uid(910),url:'/dukjil-side.webp',width:720,height:1200,mimeType:'image/webp',revision:1};
 const side={id:uid(911),kind:'announcement' as const,celebrityId:null,placement:'dukjil_side' as const,category:'event' as const,title:'덕후인증 +100 마일리지',description:'',ctaLabel:'보기',href:'/guide/dukjil',alt:'덕후인증 +100 마일리지',desktopImage:asset,mobileImage:null};
 const v=render(<GroupBenefitsScreen locale='ko' sideBanner={side}/>);
 await screen.findByText('글쓰기');
 const slot=v.container.querySelector('[data-dukjil-side-slot]')!,main=v.container.querySelector('#benefits-main')!,body=v.container.querySelector('[data-lucky-section]')!.parentElement!;
 expect(main).toHaveAttribute('data-dukjil-side','');
 expect(slot.parentElement).toBe(main);
 expect(body.compareDocumentPosition(slot)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(slot.querySelector('[data-banner-size="side"]')).not.toBeNull();
 expect(slot.querySelector('a')).toHaveAttribute('href','/guide/dukjil?locale=ko');
 expect(slot.querySelector('source')).toHaveAttribute('srcset','/dukjil-side.webp');
 expect(slot.querySelector('source')).toHaveAttribute('media','(min-width: 80rem)');
 expect(slot.querySelector('img')).not.toHaveAttribute('src');
 expect(v.container.querySelector('[data-dukjil-banner-slot]')).toBeNull();
 v.unmount();
 const ads=[
  {...side,id:uid(912),placement:'dukjil_side_2' as const,category:'ad' as const,href:'https://example.com/second'},
  {...side,id:uid(913),placement:'dukjil_side_3' as const,category:'ad' as const,href:'https://example.com/third'},
 ];
 const stacked=render(<GroupBenefitsScreen locale='ko' sideBanner={side} additionalSideBanners={ads}/>);
 const rail=stacked.container.querySelector('[data-dukjil-side-slot]')!;
 expect(Array.from(rail.querySelectorAll('[data-banner-id]'),banner=>banner.getAttribute('data-banner-id'))).toEqual([side.id,ads[0].id,ads[1].id]);
 expect(rail.querySelectorAll('a[rel~=sponsored]')).toHaveLength(2);
 stacked.unmount();
 const none=render(<GroupBenefitsScreen locale='ko'/>);
 await screen.findByText('글쓰기');
 expect(none.container.querySelector('[data-dukjil-side-slot]')).toBeNull();
 expect(none.container.querySelector('#benefits-main')).not.toHaveAttribute('data-dukjil-side');
});
it('사용자 11/29 덕후인증 좌우 중복: 띠와 오른쪽 칸이 같은 캠페인(같은 목적지 또는 같은 제목)이면 띠에 표시를 달아 1280+ 에서 숨기고, 다른 캠페인이면 표시하지 않는다',async()=>{
 duoData(); const asset={id:uid(920),url:'/dukjil-band.webp',width:716,height:320,mimeType:'image/webp',revision:1};
 // DEV 11/29 의 두 칸 그대로: 제목은 같고 목적지·버튼 문구·그림이 다르다(R1·R2 는 목적지만 비교해 둘 다 보였다).
 const band={id:uid(921),kind:'announcement' as const,celebrityId:null,placement:'dukjil_mid' as const,category:'guide' as const,title:'덕후인증 특별 이벤트 +1,000P',description:'',ctaLabel:'구매 인증하기',href:'/guide/dukjil',alt:'덕후인증 특별 이벤트 +1,000P',desktopImage:{...asset,width:2720,height:480},mobileImage:asset};
 const side={...band,id:uid(922),placement:'dukjil_side' as const,ctaLabel:'혜택 보기',href:'/benefits',desktopImage:{...asset,url:'/dukjil-side.webp',width:1440,height:2400},mobileImage:null};
 const other={...side,title:'칠사 CHILLSA',href:'https://example.com/ad'};
 const marked=async(sides:{side:typeof side|typeof other,more?:(typeof side)[]})=>{
  const view=render(<GroupBenefitsScreen locale='ko' banner={band} sideBanner={sides.side} additionalSideBanners={sides.more}/>);
  await screen.findByText('글쓰기');
  const result=view.container.querySelector('[data-dukjil-banner-slot]')!.hasAttribute('data-side-repeat');
  expect(view.container.querySelector('[data-dukjil-side-slot]')).not.toBeNull();
  view.unmount();return result;
 };
 expect(await marked({side})).toBe(true);
 expect(await marked({side:{...side,title:'다른 안내',href:'/guide/dukjil'}})).toBe(true);
 expect(await marked({side:other,more:[{...side,placement:'dukjil_side' as const}]})).toBe(true);
 expect(await marked({side:other})).toBe(false);
 const bandOnly=render(<GroupBenefitsScreen locale='ko' banner={band}/>);
 await screen.findByText('글쓰기');
 expect(bandOnly.container.querySelector('[data-dukjil-banner-slot]')).not.toHaveAttribute('data-side-repeat');
});
it('숨긴 띠의 목적지: 같은 캠페인의 오른쪽 배너가 이 탭 자신을 가리키면 띠의 목적지를 이어받고, 다른 곳을 가리키거나 띠가 없으면 제 목적지를 그대로 둔다',async()=>{
 duoData(); const asset={id:uid(930),url:'/dukjil-side.webp',width:1440,height:2400,mimeType:'image/webp',revision:1};
 // DEV 11/29: 오른쪽 배너는 /benefits(보고 있는 탭)라 띠를 숨기면 1280+ 에 안내(/guide/dukjil)로 가는 배너가 없어진다.
 const band={id:uid(931),kind:'announcement' as const,celebrityId:null,placement:'dukjil_mid' as const,category:'guide' as const,title:'덕후인증 특별 이벤트 +1,000P',description:'',ctaLabel:'구매 인증하기',href:'/guide/dukjil',alt:'덕후인증 특별 이벤트 +1,000P',desktopImage:asset,mobileImage:null};
 const side={...band,id:uid(932),placement:'dukjil_side' as const,ctaLabel:'혜택 보기',href:'/benefits'};
 const sideHref=async(props:{banner?:typeof band,sideBanner:typeof side|typeof band})=>{
  const view=render(<GroupBenefitsScreen locale='ko' {...props}/>);
  await screen.findByText('글쓰기');
  const href=view.container.querySelector('[data-dukjil-side-slot] a')!.getAttribute('href');
  view.unmount();return href;
 };
 expect(await sideHref({banner:band,sideBanner:side})).toBe('/guide/dukjil?locale=ko');
 expect(await sideHref({banner:band,sideBanner:{...side,href:'/notices'}})).toBe('/notices?locale=ko');
 expect(await sideHref({banner:band,sideBanner:{...side,title:'다른 안내'}})).toBe('/benefits?locale=ko');
 expect(await sideHref({sideBanner:side})).toBe('/benefits?locale=ko');
});
it('대표 11/30 굿즈 PC: 지난 이벤트는 작은 카드(compact)이고, 광고·협업 문의 아래에 공지가 이어진다. 공지가 없으면 그 구역은 없다',async()=>{
 duoData(); const notice={id:uid(940),slug:'kyaa-wave',category:'event' as const,pinned:false,publishedAt:'2026-10-29T00:00:00Z',title:'KYAA WAVE 개최'};
 const view=render(<GoodsMenuProvider enabled><GroupBenefitsScreen locale='ko' notices={[notice]}/></GoodsMenuProvider>);
 await waitFor(()=>expect(view.container.querySelector('[data-home-block="notices"]')).not.toBeNull());
 const events=view.container.querySelector('[data-past-events]')!,partner=view.container.querySelector('[data-ad-placement="past_events_partner"]')!,block=view.container.querySelector('[data-home-block="notices"]')!;
 expect(events).toHaveAttribute('data-compact','true');
 expect(partner.compareDocumentPosition(block)&Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
 expect(within(block as HTMLElement).getByRole('link',{name:/KYAA WAVE 개최/})).toHaveAttribute('href','/notices/kyaa-wave?locale=ko');
 expect(within(block as HTMLElement).getByRole('link',{name:/전체 보기/})).toHaveAttribute('href','/notices?locale=ko');
 view.unmount();
 const none=render(<GoodsMenuProvider enabled><GroupBenefitsScreen locale='ko'/></GoodsMenuProvider>);
 await waitFor(()=>expect(none.container.querySelector('[data-past-events]')).not.toBeNull());
 expect(none.container.querySelector('[data-home-block="notices"]')).toBeNull();
});
it('대표 11/30 196121: 굿즈 럭키드로우 칸 아래에 마일리지 응모 하나(설정값)·확률 오픈 때 공개 안내와 준비 중 후보 상품 표가 있고, 응모 버튼은 그대로 비활성이다. 굿즈 메뉴가 꺼지면 없다',async()=>{
 duoData();
 const view=render(<GoodsMenuProvider enabled><GroupBenefitsScreen locale='ko'/></GoodsMenuProvider>);
 await waitFor(()=>expect(view.container.querySelector('[data-lucky-guide]')).not.toBeNull());
 const guide=view.container.querySelector('[data-lucky-guide]') as HTMLElement,lucky=view.container.querySelector('[data-lucky-section]')!;
 expect(lucky).toContainElement(guide);
 expect(Array.from(guide.querySelectorAll('li'),item=>item.textContent)).toEqual(['1회 10 마일리지(10연속 100 마일리지)로 응모해요.','마일리지는 출석·글·응원·광고 시청 등으로 모을 수 있어요.','하루 응모 한도는 최애 등급에 따라 100~300회예요.','당첨 확률: 오픈 때 공개']);
 expect(guide.textContent).not.toContain('%');
 expect(guide.textContent).not.toContain('응모권');
 expect(guide.querySelector('caption')).toHaveTextContent('출시 후보 상품준비 중');
 expect(Array.from(guide.querySelectorAll('tbody tr'),row=>Array.from(row.children,cell=>cell.textContent))).toEqual([['스타벅스 쿠폰','엘리나 x 비피오 케이스'],['칠사 모자','창하 비공개 사진'],['뱅크시 의류','최애 커피챗 티켓'],['','최애 팬미팅 티켓']]);
 expect(guide.querySelector('img, svg')).toBeNull();
 expect(within(lucky as HTMLElement).getByRole('button',{name:'응모하러 가기'})).toBeDisabled();
 view.unmount();
 const off=render(<GroupBenefitsScreen locale='ko'/>);
 await screen.findByText('글쓰기');
 expect(off.container.querySelector('[data-lucky-guide]')).toBeNull();
});
it('DUO: while the draw rests the card says so with one disabled enter button and no allowance',async()=>{
 duoData();render(<GroupBenefitsScreen locale='ko'/>);
 const lucky=await screen.findByRole('region',{name:groupBenefitsCopy('ko').lucky});
 expect(lucky).toHaveAttribute('data-lucky-paused');
 expect(within(lucky).getByText('다음 럭키드로우를 준비 중이에요.')).toBeInTheDocument();
 expect(within(lucky).queryByRole('link',{name:/응모하러 가기/})).toBeNull();
 expect(within(lucky).getByRole('button',{name:/응모하러 가기/})).toBeDisabled();
 expect(lucky.querySelector('[data-raffle-cost]')).toBeNull();
});
it('DUO: when the draw is open it highlights the nearest open draw, actual allowance and exactly one primary action',async()=>{
 capsule.open=true;duoData();render(<GroupBenefitsScreen locale='ko'/>);
 const lucky=await screen.findByRole('region',{name:groupBenefitsCopy('ko').lucky});
 await waitFor(()=>expect(lucky.querySelector('[data-raffle-cost]')).toHaveTextContent('응모권 1장 · 지금 7번 가능'));
 expect(within(lucky).getByText('Gift 1')).toBeInTheDocument();expect(within(lucky).queryByText('Gift 2')).toBeNull();
 expect(within(lucky).queryByRole('button',{name:/응모하러 가기/})).toBeNull();
 expect(within(lucky).getAllByRole('link',{name:/응모하러 가기/})).toHaveLength(1);
 expect(lucky.querySelector('strong')).toHaveTextContent('7');
});
it('DUO: when the draw is open it keeps policy entry restrictions in the spotlight',async()=>{
 capsule.open=true;duoData();creatorRaffles=[{...creatorRaffle(1,'open',-day,7*day),fulfillmentPolicy:null}];render(<GroupBenefitsScreen locale='ko'/>);
 await screen.findByText('받는 방법이 정해지면 응모할 수 있어요');expect(screen.queryByRole('link',{name:/응모하러 가기/})).toBeNull();
 expect(screen.queryByRole('button',{name:/응모하러 가기/})).toBeNull();
});
it('DUO: with no draw the past-draws link still opens and the resting button sends nothing',async()=>{
 duoData();creatorRaffles=[];render(<GroupBenefitsScreen locale='ko'/>);
 const past=await screen.findByRole('link',{name:/지난 럭키드로우/});expect(past).toHaveAttribute('href','/c/bias-x/raffles?locale=ko');
 const enter=screen.getByRole('button',{name:'응모하러 가기'});expect(enter).toBeDisabled();
 const before=[...requests];fireEvent.click(enter);expect(requests).toEqual(before);
 expect(vi.mocked(fetch).mock.calls.every(([,init])=>(init?.method??'GET')==='GET')).toBe(true);
});
it('DUO: the lucky wallet follows the shared wallet event without any exchange request',async()=>{
 duoData();const base=fetch;let points=99;
 vi.stubGlobal('fetch',vi.fn((url:string,init?:RequestInit)=>url==='/api/me/wallet'?Promise.resolve(Response.json({...wallet,points})):base(url,init)));
 render(<GroupBenefitsScreen locale='ko'/>);await screen.findByText(goodsMileageBalance('ko',99));
 points=100;act(()=>window.dispatchEvent(new Event('kyaa:group-wallet-changed')));
 await screen.findByText(goodsMileageBalance('ko',100));
 expect(requests.some(p=>p.includes('/exchange')||p.includes('/ad-session'))).toBe(false);
});
it.each(APP_LOCALES)('DUO: keeps the signed-out layout and locks balances in %s without private reads',async(locale)=>{
 auth.authenticated=false;session.ownerId=null as any;bias.value={...bias.value,status:'guest'};
 const v=render(<GroupBenefitsScreen locale={locale}/>);await waitFor(()=>expect(v.container.querySelectorAll('[data-wallet-card] a[href^="/login"]').length).toBe(1));
 // 사용자 11/30 23:1x: signed out, the wallet slot keeps the entry sentences with a locked balance and one sign-in action — no exchange.
 expect(v.container.querySelector('[data-wallet-card]')).toHaveTextContent(luckyEntryText(locale).entry);
 expect(v.container.querySelector('[data-wallet-card]')?.textContent).not.toContain(rewardedExchangeCopy(locale).adExchange);
 expect(v.container.querySelector('[data-held-tickets]')).toBeNull();
 expect(v.container.querySelector('[data-wallet-card] a[href^="/login"]')).toHaveTextContent(walletCopy(locale).login);
 expect(v.container.querySelector('[data-wallet-card]')?.textContent).not.toContain('137');
 // 대표 11/14 01:53 (replaces 사용자 11/13 11:2x's gate): no gate, blur or inert backdrop — the page is open, and each action (로그인·받기·mission rows) is a link to the login that comes back to /benefits.
 expect(v.container.querySelector('[data-login-gate]')).toBeNull();
 expect(v.container.querySelector('[inert],[aria-hidden="true"][class*="gateBackdrop"]')).toBeNull();
 await waitFor(()=>{expect(v.container.querySelector('[data-fan-missions] a')).not.toBeNull();});
 const loginTo=(el:Element|null)=>{const href=el?.getAttribute('href')??'';return href.startsWith('/login')&&decodeURIComponent(href).includes(`/benefits?locale=${locale}`);};
 const wallets=[...v.container.querySelectorAll('[data-wallet-card]')];
 expect(wallets).toHaveLength(1);
 for(const wallet of wallets){expect(wallet.querySelectorAll('a[href^="/login"]')).toHaveLength(1);for(const link of wallet.querySelectorAll('a'))expect(loginTo(link)).toBe(true);}
 expect(loginTo(v.container.querySelector('[data-fan-missions] a'))).toBe(true);
 expect(v.container.querySelector('#wallet-history')).toBeNull();
 expect(requests.some(url=>url.startsWith('/api/me/'))).toBe(false);
 expect(requests.some(url=>url.includes('mine=joined')||url.includes('/leaderboard')||url.includes('/public-people'))).toBe(false);
});
it('DUO: the server signed-out hint shows login prompts before client auth is ready',()=>{
 auth.ready=false;auth.authenticated=false;session.ready=false;session.ownerId=null as any;
 bias.value={...bias.value,status:'loading'};
 const v=render(<GroupBenefitsScreen locale='ko' signedOut/>);
 try{
  expect(v.container.querySelector('[data-duo-profile]')).toBeNull();
  expect(requests).toHaveLength(0);
 }finally{v.unmount();auth.ready=true;session.ready=true;}
});
it.each([true,false])('keeps the passport link without a heart claim when claimed is %s',async(claimed)=>{
 withFavorite();roadmapBody={passportId:uid(900),celebrityId:uid(901),hearts:3,pages:[{pageNo:1,slots:Array.from({length:9},(_,i)=>({slotNo:i+1,kind:null,state:'filled',stampId:null,clearedAt:null})),filled:9,claimable:!claimed,claimed,locked:false,lockedReason:null}]};
 render(<MyHeartExchange locale='ko'/>);
 await waitFor(()=>expect(document.querySelector('[data-wallet-part="hearts"] a')).toHaveAttribute('href',expect.stringContaining('/passports/')));
 const card=document.querySelector('[data-wallet-part="hearts"]')!;
 expect(card.querySelector('[data-cell="hearts"]')).toBeNull();
 expect(card.querySelector('a')).toHaveAttribute('href',expect.stringContaining('/passports/'));
 expect(within(card as HTMLElement).queryByRole('button',{name:'받기'})).toBeNull();
});

it('사용자 11/13 13:2x: with a favorite the 덕질 기록 is the MY passport body (art, tier, gauge, nine slots) and no longer the one-line stamp strip',async()=>{
 withFavorite();roadmapBody={passportId:uid(900),celebrityId:uid(901),hearts:3,pages:[{pageNo:1,slots:Array.from({length:9},(_,i)=>({slotNo:i+1,kind:null,state:i<6?'filled':'empty',stampId:null,clearedAt:null})),filled:6,claimable:false,claimed:false,locked:false,lockedReason:null}]};
 render(<GroupBenefitsScreen locale='ko'/>);
 const book=await waitFor(()=>{const el=document.querySelector('[data-stan-passport-book]');expect(el).toBeTruthy();return el as HTMLElement;});
 await waitFor(()=>expect(book.querySelectorAll('ul li[data-state]').length).toBe(9));
 expect(book.querySelector(`[data-my-passport-book="${uid(900)}"]`)).toHaveAttribute('href',`/passports/${uid(900)}?locale=ko#mission-book`);
 expect(document.querySelector('[data-mission-strip]')).toBeNull();
});

it('uses validated catalog values, real scoped links, zero rewards and independent cursor pages',async()=>{
 renderCatalog('ja');await screen.findByText('First raffle');
 expect(requests.some(url=>url.includes('kind=missions'))).toBe(false);expect(screen.queryByText('Survey')).not.toBeInTheDocument();
 const section=screen.getByRole('region',{name:groupBenefitsCopy('ja').lucky});
 expect(within(section).getAllByRole('link').some(link=>link.getAttribute('href')===`${raffle.href}?locale=ja`)).toBe(true);
 fireEvent.click(within(section).getByRole('button'));
 await screen.findByText('Second raffle');expect(screen.getByText('First raffle')).toBeInTheDocument();
 expect(requests).toContain(`/api/groups/benefits?kind=raffles&cursor=${id}`);
});

it('distinguishes errors from empty and retries the failing catalog',async()=>{
 fail=true;renderCatalog();await screen.findAllByRole('alert');
 expect(screen.queryByText(groupBenefitsCopy('ko').empty.replace(/[.。]$/,''))).not.toBeInTheDocument();
 fail=false;fireEvent.click(within(screen.getAllByRole('alert')[0]).getByRole('button'));await screen.findByText('First raffle');
});

it('shows one alert for a failing catalog and retries it from the alert',async()=>{
 fail=true;renderCatalog();
 await screen.findByRole('alert');
 expect(screen.getAllByRole('alert')).toHaveLength(1);
 expect(screen.queryByText(groupBenefitsCopy('ko').soon)).toBeNull();
 fail=false;requests.length=0;
 fireEvent.click(within(screen.getByRole('alert')).getByRole('button'));
 await screen.findByText('First raffle');
 expect(requests.some(url=>url.includes('kind=raffles'))).toBe(true);
 await waitFor(()=>expect(screen.queryByRole('alert')).toBeNull());
});

it('restarts a catalog whose cursor anchor is no longer available',async()=>{
 renderCatalog();await screen.findByText('First raffle');
 invalidCursor=true;fireEvent.click(screen.getByRole('button',{name:'더 보기'}));
 const section=screen.getByRole('region',{name:groupBenefitsCopy('ko').lucky});
 await within(section).findByRole('alert');empty=true;requests.length=0;
 fireEvent.click(within(section).getByRole('button',{name:'다시 시도'}));
 await within(section).findByText(groupBenefitsCopy('ko').empty.replace(/[.。]$/,''));
 expect(screen.queryByText('First raffle')).toBeNull();expect(requests).toContain('/api/groups/benefits?kind=raffles');
 expect(requests.some(url=>url.includes('cursor='))).toBe(false);
});

it('keeps the same cursor and accumulated entries on a transient error',async()=>{
 renderCatalog();await screen.findByText('First raffle');fail=true;
 fireEvent.click(screen.getByRole('button',{name:'더 보기'}));const section=screen.getByRole('region',{name:groupBenefitsCopy('ko').lucky});
 await within(section).findByRole('alert');fail=false;requests.length=0;
 fireEvent.click(within(section).getByRole('button',{name:'다시 시도'}));await screen.findByText('Second raffle');
 expect(screen.getByText('First raffle')).toBeInTheDocument();expect(requests).toContain(`/api/groups/benefits?kind=raffles&cursor=${id}`);
});


it('drops accumulated pages immediately when the owner changes',async()=>{
 const view=renderCatalog();await screen.findByText('First raffle');fireEvent.click(screen.getByRole('button',{name:'더 보기'}));await screen.findByText('Second raffle');
 empty=true;session.ownerId='owner-b';session.generation++;
 view.rerender(<LuckyCatalog locale='ko'/>);expect(screen.queryByText('First raffle')).not.toBeInTheDocument();expect(screen.queryByText('Second raffle')).not.toBeInTheDocument();await screen.findAllByText(groupBenefitsCopy('ko').empty.replace(/[.。]$/,''));
});

it('refreshes balances after the shared wallet mutation event',async()=>{
 render(<GroupBenefitsScreen locale='ko'/>);await screen.findAllByText(goodsMileageBalance('ko',137));requests.length=0;
 await act(async()=>window.dispatchEvent(new Event('kyaa:group-wallet-changed')));
 expect(requests).toContain('/api/me/wallet');
});

it('has complete localized interface labels',()=>{for(const locale of APP_LOCALES)expect(Object.values(groupBenefitsCopy(locale)).every(value=>value.trim())).toBe(true);});


it('retains real raffles and removes point-event requests',async()=>{renderCatalog();await screen.findByText('First raffle');expect(screen.queryByRole('region',{name:'포인트 이벤트'})).toBeNull();expect(requests.some(url=>url.includes('kind=missions'))).toBe(false);expect(screen.getByRole('link',{name:/캡슐/})).toHaveAttribute('href','/my/capsules?locale=ko');expect(screen.getByText(/응모 접수 중/)).toBeInTheDocument();});

it('labels preparing entries and preserves raffle errors',async()=>{const original=globalThis.fetch;let phase='preparing';vi.stubGlobal('fetch',vi.fn((url:string,init?:RequestInit)=>url.includes('kind=raffles')?Promise.resolve(phase==='preparing'?Response.json({kind:'raffles',items:[{...raffle,status:'preparing'}],nextCursor:null}):Response.json({error:{code:'UNAVAILABLE'}},{status:503})):original(url,init)));const v=renderCatalog();expect(await screen.findByText(/준비 중/)).toBeInTheDocument();expect(screen.queryByText(/응모 접수 중/)).toBeNull();v.unmount();clearResources();phase='failure';renderCatalog();await screen.findByRole('alert');expect(screen.queryByRole('region',{name:'포인트 이벤트'})).toBeNull();});


it('hides 오늘의 덕질 while the attendance policy is off',async()=>{
 catalogOn=false;render(<GroupBenefitsScreen locale='ko'/>);await screen.findAllByText(goodsMileageBalance('ko',137));
 await waitFor(()=>expect(screen.queryByRole('region',{name:'오늘의 덕질'})).toBeNull());expect(requests.some(url=>url.includes('/api/me/attendance'))).toBe(false);
});

const missionScreens:[string,()=>React.JSX.Element][]=[['/benefits',()=><GroupBenefitsScreen locale='ko'/>],['MY',()=><GoodsMenuProvider enabled><MyDailyMissions locale='ko'/></GoodsMenuProvider>]];
const pickFavorite=(slug:string)=>{const item={...favorite,slug};bias.value={...bias.value,status:'ready',options:[item],selected:item};};
const missionKeys=()=>[...document.querySelectorAll('li[data-mission]')].map(row=>row.getAttribute('data-mission'));
it.each(missionScreens.flatMap(([name,screenOf])=>['changha','elina','yuna'].map(slug=>[name,slug,screenOf] as const)))('%s keeps only the 케미 row, with no reward, for %s while the mileage policy is off',async(_,slug,screenOf)=>{
 catalogOn=false;pickFavorite(slug);render(<ChemiReleaseProvider enabled>{screenOf()}</ChemiReleaseProvider>);
 await waitFor(()=>expect(missionKeys()).toEqual(['chemi']));
 const row=document.querySelector('li[data-mission="chemi"]')!,list=document.querySelector('[data-fan-missions]')!;
 expect(row.textContent).toBe('케미');
 expect(row.querySelector('a')).toHaveAttribute('href','/chemi?locale=ko');
 expect(within(list as HTMLElement).getByRole('heading',{name:'오늘의 덕질'})).toBeInTheDocument();
 expect(list.querySelector('[data-point-pill],[role=progressbar],[data-mission-stamp],button')).toBeNull();
 // The 케미 row shows no attendance, so the list does not read it.
 expect(requests.some(url=>url.includes('/api/me/attendance'))).toBe(false);
});
it.each(missionScreens.flatMap(([name,screenOf])=>([['another creator','bias-x',true],['the 케미 switch off','changha',false]] as const).map(([why,slug,enabled])=>[name,why,slug,enabled,screenOf] as const)))('%s stays without a list for %s while the mileage policy is off',async(_,_why,slug,enabled,screenOf)=>{
 catalogOn=false;pickFavorite(slug);render(<ChemiReleaseProvider enabled={enabled}>{screenOf()}</ChemiReleaseProvider>);
 await waitFor(()=>expect(document.querySelector('[data-missions-section]')).not.toBeNull());
 await waitFor(()=>expect(document.querySelector('[data-missions-pending]')).toBeNull());
 expect(document.querySelector('[data-fan-missions]')).toBeNull();
});
it.each(missionScreens)('%s lists 케미 with +3 among the other missions while the mileage policy is on',async(_,screenOf)=>{
 pickFavorite('changha');render(<ChemiReleaseProvider enabled>{screenOf()}</ChemiReleaseProvider>);
 await waitFor(()=>expect(document.querySelector('li[data-mission="chemi"]')).toHaveTextContent('+3'));
 expect(missionKeys().filter(key=>key==='chemi')).toHaveLength(1);
 expect(missionKeys()).toEqual(expect.arrayContaining(['checkin','post','comment','share']));
});

it('V12: holds the missions section in place while the policy is still loading', () => {
 render(<GroupBenefitsScreen locale='ko'/>);
 const pending=document.querySelector('[data-missions-pending]');
 expect(pending).not.toBeNull();
 expect(pending).toHaveTextContent('오늘의 덕질');
});
it('shows one favorite selector beside the daily missions title and preserves the selected page',async()=>{
 duoData();render(<GroupBenefitsScreen locale='ko'/>);
 const section=await screen.findByRole('region',{name:'오늘의 덕질'});
 const selector=within(section).getByRole('button',{name:/Bias X/});
 expect(selector).toHaveAttribute('data-favorite-pick');
 expect(selector.querySelector('[data-creator-avatar] img')).toHaveAttribute('alt','');
 expect(selector.querySelector('[data-creator-avatar]')).toHaveStyle('--avatar-size: 24px');
 expect(document.querySelectorAll('[data-favorite-pick]')).toHaveLength(1);
 expect(within(section).getByRole('heading',{name:'오늘의 덕질'}).parentElement).toContainElement(selector);
 expect(requests).toContain('/api/benefits?celebrity=bias-x&locale=ko');
});
it('draws the followed creator photo beside 오늘의 덕질 when the viewer holds no passport yet',async()=>{
 bias.value={...bias.value,status:'empty',options:[],selected:null,unverified:{slug:'bias-x',name:'Bias X',image:'/x.webp'}};
 duoData();render(<GroupBenefitsScreen locale='ko'/>);
 const section=await screen.findByRole('region',{name:'오늘의 덕질'});
 expect(section.querySelector('[data-creator-avatar="bias-x"] img')).not.toBeNull();
});
it('shows one favorite picker instead of stamp and heart numbers when no favorite exists',async()=>{
 bias.value={...bias.value,status:'empty'};
 const view=render(<MyHeartExchange locale='ko'/>);
 await screen.findByText('모임에 가입해보세요');
 const picker=view.container.querySelector('[data-cell="favorite-picker"]') as HTMLElement;
 expect(within(picker).getByRole('link',{name:'모임에 가입해보세요'})).toHaveAttribute('href','/pages/groups?locale=ko');
 expect(picker).toHaveTextContent(/^모임에 가입해보세요$/);
 expect(view.container.querySelector('[data-wallet-card] [data-cell="stamps"]')).toBeNull();
 expect(view.container.querySelector('[data-wallet-card] [data-cell="hearts"]')).toBeNull();
});
