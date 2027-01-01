import {render,screen,fireEvent} from '@testing-library/react';
import {renderToString} from 'react-dom/server';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {CreatorGroupHome} from './creator-group-home';
import {legacyVisualCreator,legacyVisualFixture} from '../../../e2e/groups-local/legacy-visual-fixtures';
import {feedPageSchema} from '@/features/fan-posts/domain/feed';
const resource=vi.hoisted(()=>({read:vi.fn(),data:undefined as unknown}));
// 폭 기준은 useCompactHeader 와 같은 (max-width:1023px). 시험 기본은 1440 이고, 390 은 viewport.compact=true 로 바꾼다.
const viewport=vi.hoisted(()=>({compact:false}));
// 머리·탭을 그리는 틀이 주는 값 가운데 홈이 읽는 것만. null 이면 틀 없이 그린다(기본).
const frame=vi.hoisted(()=>({value:null as null|{firstLike:'no'|'pending'|'yes'}}));
vi.mock('./group-page-context',async(importOriginal)=>({...await importOriginal<typeof import('./group-page-context')>(),useOptionalGroupPage:()=>frame.value}));
vi.mock('@/features/reaction/ui/reaction-action',()=>({ReactionAction:({variant,firstVisit}:{variant?:string;firstVisit?:boolean})=>variant==='event'&&firstVisit?<button data-testid='large-like'>좋아요</button>:null}));
beforeEach(()=>{viewport.compact=false;frame.value=null;vi.stubGlobal('matchMedia',(query:string)=>({matches:query==='(max-width:1023px)'&&viewport.compact,media:query,addEventListener:()=>{},removeEventListener:()=>{}}));});
afterEach(()=>{vi.unstubAllGlobals();});
vi.mock('./creator-group-home-aside',()=>({CreatorGroupHomeAside:({shortcuts}:{shortcuts?:React.ReactNode})=><aside>{shortcuts}</aside>}));
vi.mock('@/features/media/ui/creator-media-panel',()=>({CreatorMediaPanel:()=>null}));
vi.mock('@/features/fanpage/ui/use-community-resource',()=>({useCommunityResource:(url:string|null)=>{if(url)resource.read(url);const data=typeof resource.data==='function'?(resource.data as (url:string|null)=>unknown)(url):resource.data;return {state:data==='loading'?{status:'loading'}:{status:'ready',data},retry:()=>{}};}}));
it('uses the existing creator feed and original detail URLs for the compact home, without copying group posts',async()=>{
 resource.data=feedPageSchema.parse(await legacyVisualFixture(new URL('http://localhost/api/celebrities/elina/feed'),'GET','ko','creator')!.json());
 render(<CreatorGroupHome celebrity={legacyVisualCreator('ko')} locale='ko' channelId={null} passportId='10000000-0000-4000-8000-000000000001'/>);
 expect(resource.read).toHaveBeenCalledWith('/api/celebrities/elina/feed?locale=ko&source=official&limit=3&offset=0&news=notice');expect(resource.read).toHaveBeenCalledWith('/api/celebrities/elina/feed?locale=ko&source=fans&limit=14&offset=0');expect(screen.getAllByRole('link',{name:/처음 오셨다면/})[0]).toHaveAttribute('href',expect.stringContaining('/c/elina/notices/fixture-welcome?locale=ko'));
 expect(screen.getAllByRole('link',{name:/오늘 같이 본 영상 이야기해요/})[0]).toHaveAttribute('href',expect.stringContaining('/c/elina/community/e9600000-0000-4000-8000-000000000002?source=cheer&locale=ko&returnTo='));
 expect(screen.getByRole('link',{name:/출석 스탬프/})).toHaveAttribute('href','/my/wallet?view=attendance&locale=ko');expect(screen.getByRole('link',{name:/내 패스포트/})).toHaveAttribute('href','/passports/10000000-0000-4000-8000-000000000001?locale=ko');expect(screen.getAllByText(/오늘 같이 본 영상 이야기해요/)).toHaveLength(2);fireEvent.click(screen.getByRole('button',{name:'공지'}));expect(resource.read).toHaveBeenLastCalledWith('/api/celebrities/elina/feed?locale=ko&source=official&limit=10&offset=0&news=notice');
});

it('submits normalized search, resets pagination, and retains a composer intent link',()=>{
 resource.read.mockClear();resource.data=feedPageSchema.parse({items:[],nextCursor:'next-page',total:25});
 render(<CreatorGroupHome celebrity={legacyVisualCreator('ko')} locale='ko' channelId={null}/>);
 fireEvent.click(screen.getByRole('button',{name:'2'}));
 expect(resource.read).toHaveBeenLastCalledWith(expect.stringContaining('source=fans&limit=14&offset=14'));
 fireEvent.change(screen.getByRole('searchbox'),{target:{value:'  cafe\u0301  '}});
 fireEvent.submit(screen.getByRole('search'));
 const url=resource.read.mock.calls.at(-1)![0] as string;
 expect(new URL(url,'http://localhost').searchParams.get('q')).toBe('café');
 expect(new URL(url,'http://localhost').searchParams.get('offset')).toBe('0');
 expect(screen.getAllByRole('link',{name:'글쓰기'})).toHaveLength(1);
 expect(screen.getByRole('link',{name:'글쓰기'})).toHaveAttribute('href',expect.stringContaining('source=fans&locale=ko&compose=1'));
 expect(screen.queryByRole('link',{name:'게시판 전체 보기'})).toBeNull();
});

it('draws the home board as post rows: bold notice with a tag, no table, no dash columns',()=>{
 resource.data=feedPageSchema.parse({items:[{kind:'notice',noticeKind:'standard',id:'10000000-0000-4000-8000-000000000001',slug:'first',title:'공지 제목',postType:'notice',visibility:'public',revision:1,publishedAt:'2026-11-01T10:00:00Z',body:{},commentCount:2,likeCount:0,liked:false,pinned:false}],nextCursor:null});
 const view=render(<CreatorGroupHome celebrity={legacyVisualCreator('ko')} locale='ko' channelId={null}/>);
 expect(view.container.querySelector('table')).toBeNull();expect(view.container.textContent).not.toContain('—');
 const row=view.container.querySelector('[data-fan-post-row]')!;expect(row).toHaveAttribute('data-notice');expect(row.querySelector('[data-fan-tag="notice"]')).toHaveTextContent('공지');expect(row.querySelector('[aria-label="댓글 2"]')).toHaveTextContent('2');
});

const notice=(n:number)=>({kind:'notice',noticeKind:'standard',id:`10000000-0000-4000-8000-0000000000${String(n).padStart(2,'0')}`,slug:`n${n}`,title:`공지 ${n}`,postType:'notice',visibility:'public',revision:1,publishedAt:'2026-11-01T10:00:00Z',body:{},commentCount:0,likeCount:0,liked:false,pinned:false});
it('at 390 shows up to three notices and seven fan posts per page, never fills one side from the other, and numbers pages by the longer side',async()=>{
 const fixture=feedPageSchema.parse(await legacyVisualFixture(new URL('http://localhost/api/celebrities/elina/feed'),'GET','ko','creator')!.json()),fan=fixture.items.find(item=>item.kind!=='notice')!;
 viewport.compact=true;
 const later=(url:string)=>new URL(url,'http://localhost').searchParams.get('offset')!=='0';
 resource.read.mockClear();resource.data=(url:string|null)=>!url?undefined:url.includes('source=official')?feedPageSchema.parse({items:later(url)?[]:[1,2].map(notice),nextCursor:null,total:2}):{items:Array.from({length:7},(_,i)=>({...fan,id:`e9600000-0000-4000-8000-0000000000${later(url)?'2':'1'}${i}`})),nextCursor:later(url)?null:'fans-2',total:14};
 const view=render(<CreatorGroupHome celebrity={legacyVisualCreator('ko')} locale='ko' channelId={null}/>);
 const rows=()=>[...view.container.querySelectorAll('[data-fan-post-row]')];
 const numbers=()=>[...view.container.querySelectorAll('[data-fan-pagination] button')].map(button=>button.textContent);
 expect(rows()).toHaveLength(9);expect(rows().map(row=>row.hasAttribute('data-notice'))).toEqual([true,true,false,false,false,false,false,false,false]);
 expect(numbers()).toEqual(['1','2']);
 resource.read.mockClear();fireEvent.click(screen.getByRole('button',{name:'2'}));
 expect(rows()).toHaveLength(7);expect(view.container.querySelector('[data-notice]')).toBeNull();
 const reads=resource.read.mock.calls.map(([url])=>new URL(String(url),'http://localhost').searchParams);
 expect(reads.some(query=>query.get('source')==='official'&&query.get('offset')==='3')).toBe(true);
 expect(reads.some(query=>query.get('source')==='fans'&&query.get('offset')==='7')).toBe(true);
 expect(numbers()).toEqual(['1','2']);
 expect(screen.getByRole('button',{name:'2'})).toHaveAttribute('aria-current','page');
 fireEvent.click(screen.getByRole('button',{name:'1'}));expect(rows()).toHaveLength(9);
 resource.data=undefined;
});
it('draws official posts at once while the fan lane is still loading, and keeps the fan place as a skeleton',async()=>{
 resource.data=(url:string|null)=>!url?undefined:url.includes('source=official')?feedPageSchema.parse({items:[1,2].map(notice),nextCursor:null}):'loading';
 const view=render(<CreatorGroupHome celebrity={legacyVisualCreator('ko')} locale='ko' channelId={null}/>);
 const stories=view.container.querySelector('[data-fan-post-row]')!.closest('section')!;
 expect(stories.querySelectorAll('[data-fan-post-row][data-notice]')).toHaveLength(2);
 expect(stories.querySelector('[data-fan-skeleton="post"]')).not.toBeNull();
 expect(view.container.querySelector('[data-fan-pagination]')).toBeNull();
 resource.data=undefined;
});

it('reads 14 fan posts at 1024 and wider so the board column meets the right column, and 7 below that',()=>{
 resource.read.mockClear();resource.data=feedPageSchema.parse({items:[],nextCursor:'next-page',total:40});
 const wide=render(<CreatorGroupHome celebrity={legacyVisualCreator('ko')} locale='ko' channelId={null}/>);
 expect(resource.read).toHaveBeenCalledWith('/api/celebrities/elina/feed?locale=ko&source=official&limit=3&offset=0&news=notice');
 expect(resource.read).toHaveBeenCalledWith('/api/celebrities/elina/feed?locale=ko&source=fans&limit=14&offset=0');
 expect(resource.read).not.toHaveBeenCalledWith(expect.stringContaining('source=fans&limit=7'));
 fireEvent.click(screen.getByRole('button',{name:'2'}));
 expect(resource.read).toHaveBeenLastCalledWith(expect.stringContaining('source=fans&limit=14&offset=14'));
 wide.unmount();resource.read.mockClear();viewport.compact=true;
 render(<CreatorGroupHome celebrity={legacyVisualCreator('ko')} locale='ko' channelId={null}/>);
 expect(resource.read).toHaveBeenCalledWith('/api/celebrities/elina/feed?locale=ko&source=fans&limit=7&offset=0');
 expect(resource.read).not.toHaveBeenCalledWith(expect.stringContaining('limit=14'));
});

it('keeps the notice tab at 10 rows on any width',()=>{
 resource.read.mockClear();resource.data=feedPageSchema.parse({items:[],nextCursor:null,total:4});
 render(<CreatorGroupHome celebrity={legacyVisualCreator('ko')} locale='ko' channelId={null}/>);
 fireEvent.click(screen.getByRole('button',{name:'공지'}));
 expect(resource.read).toHaveBeenLastCalledWith(expect.stringContaining('source=official&limit=10'));
});

// 인스타·SNS 첫 방문 큰 좋아요의 자리. 서버 HTML(폭·판정을 모름)에는 두 자리에 다 있고 CSS 가 고르며, 브라우저가 폭과 판정을 안 뒤에는 한 벌만 남는다.
const firstLikePlaces=(html:string)=>html.match(/data-first-like="[a-z]+"/g)??[];
it('holds the large like in both places and both write buttons in the server HTML while the answer is pending',()=>{
 frame.value={firstLike:'pending'};
 const html=renderToString(<CreatorGroupHome celebrity={legacyVisualCreator('ko')} locale='ko' channelId={null}/>);
 expect(firstLikePlaces(html)).toEqual(['data-first-like="pending"','data-first-like="pending"']);
 // 본문 칸의 것(좁은 폭 자리)이 먼저고 오른쪽 칸의 것이 뒤다.
 expect(html.indexOf('firstLikeNarrow')).toBeGreaterThan(-1);
 expect(html.indexOf('firstLikeNarrow')).toBeLessThan(html.indexOf('<aside'));
 expect(html.match(/data-testid="large-like"/g)).toHaveLength(2);
 expect(html.match(/<span class="[^"]*write(?:Unless|If)FirstLike[^"]*">/g)).toHaveLength(2);
 expect(html.match(/글쓰기/g)).toHaveLength(2);
});
it('holds no place for the large like in the server HTML of a browser the server saw signed in or not on a first visit page',()=>{
 for(const firstLike of ['no',undefined] as const){
  frame.value=firstLike?{firstLike}:null;
  const html=renderToString(<CreatorGroupHome celebrity={legacyVisualCreator('ko')} locale='ko' channelId={null}/>);
  expect(firstLikePlaces(html)).toEqual([]);expect(html).not.toContain('large-like');expect(html.match(/글쓰기/g)).toHaveLength(1);
 }
});
it.each([[true,'main'],[false,'aside']] as const)('keeps one large like once the width is known (compact %s → %s) and one write button',(compact,place)=>{
 viewport.compact=compact;frame.value={firstLike:'yes'};
 const view=render(<CreatorGroupHome celebrity={legacyVisualCreator('ko')} locale='ko' channelId={null}/>);
 const like=screen.getByTestId('large-like');
 expect(Boolean(like.closest('aside'))).toBe(place==='aside');
 expect(like.parentElement).toHaveAttribute('data-first-like','yes');
 const writes=()=>[...view.container.querySelectorAll('[class*="toolbar"] a')];
 expect(writes()).toHaveLength(1);
 expect(writes()[0].className).toMatch(/neutral/);
 // 판정이 아니오로 끝나면 자리도 글쓰기 두 벌도 없다.
 frame.value={firstLike:'no'};view.rerender(<CreatorGroupHome celebrity={legacyVisualCreator('ko')} locale='ko' channelId={null}/>);
 expect(screen.queryByTestId('large-like')).toBeNull();
 expect(writes()).toHaveLength(1);
 expect(writes()[0]).toHaveAttribute('data-fan-action-emphasis','primary');
});
