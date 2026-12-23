// FIX-WAVE-PRESENCE-SKELETON-1223: a fan page whose `groups/resolve` answers 404 (the kyaa wave brand home has no page record)
// must not leave the head's '팬 N' line as a loading skeleton forever. Renders the real GroupPresence under the real head.
import {render} from '@testing-library/react';
import {beforeEach,expect,it,vi} from 'vitest';
import {CreatorGroupHeader} from './creator-group-header';
const state=vi.hoisted(()=>({data:undefined as any,error:false,failure:undefined as any,loading:false,fans:{status:'loading'} as any,urls:[] as (string|null)[]}));
vi.mock('next/navigation',()=>({useSearchParams:()=>new URLSearchParams('')}));
vi.mock('./use-group-resource',()=>({GroupRequestError:class extends Error{},useGroupRequest:()=>({request:vi.fn(),authenticated:false,ready:true,ownerKey:'local'}),useGroupResource:(url:string|null)=>{state.urls.push(url);return {data:url?state.data:undefined,error:state.error,failure:state.failure,loading:state.loading,ownerKey:'local',authenticated:false,ready:true,request:vi.fn(),retry:vi.fn()};}}));
vi.mock('./use-group-preload',()=>({usePreloadGroupResource:()=>vi.fn()}));
vi.mock('./use-chat-unread',()=>({useChatUnread:()=>0}));
vi.mock('@/features/commerce/ui/use-brand-shop',()=>({useHasBrandShop:()=>false}));
vi.mock('@/features/fanpage/ui/use-community-resource',()=>({useCommunityResource:(url:string|null)=>{state.urls.push(url);return {state:url?state.fans:{status:'loading'},retry:vi.fn()};}}));
vi.mock('./page-challenge-stat',()=>({PageChallengeStat:()=><span data-testid='challenge'/>}));
vi.mock('./proof-tab-label',()=>({ProofTabLabel:({label}:any)=>label}));
vi.mock('./group-page-menu',()=>({GroupPageMenu:()=>null,useCompactHeader:()=>false}));
vi.mock('@/features/reaction/ui/reaction-action',()=>({ReactionAction:()=>null}));
vi.mock('@/components/operator/operator-entry-links',()=>({FanPageOperatorLink:()=>null}));
vi.mock('@/features/auth/client/cognito-auth',()=>({useByUsAuth:()=>({ready:true,authenticated:false,user:null,getAccessToken:async()=>null})}));
vi.mock('@/components/fan-ui/use-owned-fan-resource',()=>({useOwnedFanResource:()=>({state:{status:'loading'},retry:()=>{}})}));
vi.mock('@/features/content-safety/ui/use-automatic-translation',()=>({TranslationControl:()=>null,useAutomaticTranslation:({texts}:{texts:readonly string[]})=>({observeElement:()=>{},eligible:false,showing:false,texts,busy:false,error:'',toggle:()=>{}})}));
const wave={slug:'kyaa-wave-fanpage',name:'kyaa wave',summary:'',roles:['brand'],image:{url:'/fixture.png'},socialLinks:[]} as any;
const elina={slug:'elina',name:'엘리나',summary:'',roles:['creator'],image:{url:'/fixture.png'},socialLinks:[]} as any;
const notFound=()=>Object.assign(state,{error:true,failure:{status:404,code:'GROUPS_NOT_FOUND'},loading:false});
const line=()=>document.querySelector('[data-fan-count]')?.closest('section')??null;
beforeEach(()=>{Object.assign(state,{data:undefined,error:false,failure:undefined,loading:false,fans:{status:'loading'},urls:[]});});

it.each([['wave brand home',wave],['an ordinary fan page',elina]])('%s: a 404 resolve ends the loading line once the fan count arrives',(_name,celebrity)=>{
 notFound();state.fans={status:'ready',data:{likeCount:25}};
 render(<CreatorGroupHeader celebrity={celebrity} locale='ko' tab='home'/>);
 expect(state.urls).toContain(`/api/groups/resolve/${celebrity.slug}`);
 expect(line()).not.toBeNull();expect(line()).not.toHaveAttribute('aria-busy');
 expect(document.querySelector('[aria-busy="true"]')).toBeNull();
 expect(line()).toHaveTextContent('팬');expect(document.querySelector('[data-fan-skeleton]')).toBeNull();
 expect(document.body).not.toHaveTextContent('불러오는 중');
 expect(state.urls.some(url=>url?.endsWith('/presence'))).toBe(false);
});
it.each([['wave brand home',wave],['an ordinary fan page',elina]])('%s: a 404 resolve with a failed fan count leaves no skeleton either',(_name,celebrity)=>{
 notFound();state.fans={status:'error',code:'UNAVAILABLE'};
 render(<CreatorGroupHeader celebrity={celebrity} locale='ko' tab='home'/>);
 expect(document.querySelector('[aria-busy="true"]')).toBeNull();expect(document.querySelector('[data-fan-skeleton]')).toBeNull();
 expect(document.body).not.toHaveTextContent('불러오는 중');
});
it('keeps the loading line while the page is still resolving',()=>{
 state.loading=true;
 render(<CreatorGroupHeader celebrity={elina} locale='ko' tab='home'/>);
 expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
});
