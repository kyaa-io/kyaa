import {expect,it,vi,afterEach} from 'vitest';
import BenefitsPage from '@/app/benefits/page';
vi.mock('@/features/benefit/ui/benefit-screen',()=>({BenefitsScreen:()=>null}));
vi.mock('@/server/my/server-selected-bias',()=>({loadServerSelectedBias:async()=>null}));
vi.mock('server-only',()=>({}));
vi.mock('@/server/home/home-public-reads',()=>({readHomePublic: (_name:unknown,_locale:unknown,_variant:unknown,load:()=>unknown)=>load()}));
vi.mock('@/server/signup-event/entrant-count',()=>({readEntrantCount:async()=>42}));
const slots=vi.hoisted(()=>({listSlots:vi.fn(),list:vi.fn()}));
vi.mock('@/server/config/env',()=>({loadServerEnv:()=>({SUPABASE_URL:'http://local',SUPABASE_SERVICE_ROLE_KEY:'key'})}));
vi.mock('@/server/content/home-banner-repository',()=>({createHomeBannerRepository:()=>slots}));
const news=vi.hoisted(()=>({listPublished:vi.fn(),withThumbnails:vi.fn()}));
vi.mock('@/server/home-notice/home-notice-repository',()=>({createHomeNoticeRepository:()=>news}));
vi.mock('next/headers',()=>({cookies:async()=>({has:()=>false})}));
afterEach(()=>{vi.unstubAllEnvs();slots.listSlots.mockReset();slots.list.mockReset();news.listPublished.mockReset();news.withThumbnails.mockReset();});
it('selects the actual group benefits screen under the release gate',async()=>{
 vi.stubEnv('KYAA_GROUPS_ENABLED','true');
 slots.listSlots.mockResolvedValueOnce({});
 const result=await BenefitsPage({searchParams:Promise.resolve({locale:'ja'})});
 expect(result.type.name).toBe('GroupBenefitsScreen');
 expect(result.props.locale).toBe('ja');
 // No session cookie: the guest-only parts are drawn in the first HTML, and no favorite was read on the server.
 expect(result.props.signedOut).toBe(true);
 expect(result.props.initialHeart).toBeNull();
});
it('retains the legacy screen and validated creator filter with the gate off',async()=>{
 vi.stubEnv('KYAA_GROUPS_ENABLED','false');
 const result=await BenefitsPage({searchParams:Promise.resolve({locale:'ko',celebrity:'nchive'})});
 expect(result.type.name).toBe('BenefitsScreen');
 expect(result.props.initialCelebrity).toBe('nchive');
});
it('reads the 덕질배너1 slot with the page and treats a failed read as an empty slot',async()=>{
 vi.stubEnv('KYAA_GROUPS_ENABLED','true');
 slots.listSlots.mockResolvedValueOnce({dukjil_mid:{id:'banner-1'},dukjil_side:{id:'banner-2'}});
 const filled=await BenefitsPage({searchParams:Promise.resolve({locale:'en'})});
 expect(slots.listSlots).toHaveBeenCalledWith('en','dukjil');
 expect(filled.props.banner).toEqual({id:'banner-1'});
 expect(filled.props.sideBanner).toEqual({id:'banner-2'});
 slots.listSlots.mockRejectedValueOnce(new Error('down'));
 const failed=await BenefitsPage({searchParams:Promise.resolve({locale:'ko'})});
 expect(failed.props.banner).toBeUndefined();
 expect(failed.props.sideBanner).toBeUndefined();
});
it('굿즈 메뉴가 켜지면 공지 최신 5건을 함께 읽고, 못 읽거나 메뉴가 꺼지면 빈 목록이다',async()=>{
 vi.stubEnv('KYAA_GROUPS_ENABLED','true');
 slots.listSlots.mockResolvedValue({});
 vi.stubEnv('KYAA_GOODS_MENU','false');
 expect((await BenefitsPage({searchParams:Promise.resolve({locale:'ko'})})).props.notices).toEqual([]);
 expect(news.listPublished).not.toHaveBeenCalled();
 vi.stubEnv('KYAA_GOODS_MENU','true');
 news.listPublished.mockResolvedValueOnce({items:[{slug:'a'}],nextCursor:null});
 news.withThumbnails.mockImplementationOnce(async(_locale:string,items:unknown[])=>items);
 expect((await BenefitsPage({searchParams:Promise.resolve({locale:'ja'})})).props.notices).toEqual([{slug:'a'}]);
 expect(news.listPublished).toHaveBeenCalledWith('en',{limit:5});
 news.listPublished.mockRejectedValueOnce(new Error('down'));
 expect((await BenefitsPage({searchParams:Promise.resolve({locale:'ko'})})).props.notices).toEqual([]);
});

it('shares the home CMS event order and leaves the goods slot empty when no event can be shown',async()=>{
 vi.stubEnv('KYAA_GROUPS_ENABLED','true');
 vi.stubEnv('KYAA_GOODS_MENU','true');
 vi.stubEnv('KYAA_FEATURE_SIGNUP_RAFFLE','false');
 slots.listSlots.mockResolvedValue({});
 const featured={id:'featured',category:'event'};
 const inactive={id:'inactive',category:'event',endsAt:'2000-01-01T00:00:00Z'};
 const signup={id:'signup',category:'event',href:'/s/raffle'};
 slots.list.mockResolvedValueOnce([{id:'guide',category:'guide'},signup,inactive,featured]);
 const page=()=>BenefitsPage({searchParams:Promise.resolve({locale:'ja'})});
 expect((await page()).props.hotBanner).toEqual(featured);
 expect(slots.list).toHaveBeenCalledWith('en');
 slots.list.mockResolvedValueOnce([signup,inactive]);
 expect((await page()).props.hotBanner).toBeUndefined();
 slots.list.mockRejectedValueOnce(new Error('down'));
 expect((await page()).props.hotBanner).toBeUndefined();
});
