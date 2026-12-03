import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {beforeEach,expect,it,vi} from 'vitest';
import {CommentLike} from './comment-like';
const state=vi.hoisted(()=>({calls:[] as unknown[][],result:null as unknown,celebrated:[] as unknown[]}));
vi.mock('@/components/fan-ui/reward-celebration',()=>({celebrateReward:(value:unknown)=>{state.celebrated.push(value);}}));
vi.mock('@/features/content-safety/ui/use-content-mutation',()=>({useContentMutation:()=>({busy:false,error:'',request:async(...args:unknown[])=>{state.calls.push(args);return state.result;}})}));
beforeEach(()=>{state.calls=[];state.result=null;state.celebrated=[];});
it('saves the heart through the comment reaction API and keeps the server count',async()=>{
 state.result={commentId:'c1',reactions:[{emoji:'❤',count:3,selected:true}]};
 render(<CommentLike commentId='c1' locale='ko' reactions={[{emoji:'❤',count:2,selected:false}]}/>);
 const button=screen.getByRole('button',{name:'좋아요'});
 fireEvent.click(button);
 expect(button).toHaveAttribute('aria-pressed','true');
 await waitFor(()=>expect(button).toHaveTextContent('3'));
 expect(state.calls[0]).toEqual(['/api/post-comments/c1/reaction','PUT',{emoji:'❤'}]);
});
it('removes the heart with a null emoji and reverts when saving fails',async()=>{
 render(<CommentLike commentId='c1' locale='ko' reactions={[{emoji:'❤',count:1,selected:true}]}/>);
 const button=screen.getByRole('button',{name:'좋아요'});
 fireEvent.click(button);
 await waitFor(()=>expect(button).toHaveAttribute('aria-pressed','true'));
 expect(state.calls[0]).toEqual(['/api/post-comments/c1/reaction','PUT',{emoji:null}]);
 expect(button).toHaveTextContent('1');
});
it('shows the reward badge until the heart is on, without rebuilding the button, and none without a reward',async()=>{
 state.result={commentId:'c1',reactions:[{emoji:'❤',count:1,selected:true}]};
 const {container}=render(<CommentLike commentId='c1' locale='ko' reactions={[]} reward={1}/>);
 expect(container.querySelector('[data-earn-badge="corner"]')).toHaveTextContent('+1');
 const button=screen.getByRole('button',{name:'좋아요'});
 fireEvent.click(button);
 await waitFor(()=>expect(container.querySelector('[data-earn-badge="corner"]')).toBeNull());
 expect(screen.getByRole('button',{name:'좋아요'})).toBe(button);
});
it('draws no badge on one\'s own comment (no reward) or on a heart already given',()=>{
 const own=render(<CommentLike commentId='c1' locale='ko' reactions={[]}/>);
 expect(own.container.querySelector('[data-earn-badge]')).toBeNull();
 own.unmount();
 const given=render(<CommentLike commentId='c1' locale='ko' reactions={[{emoji:'❤',count:1,selected:true}]} reward={1}/>);
 expect(given.container.querySelector('[data-earn-badge]')).toBeNull();
});
it('celebrates only what the server paid, so the header balance is read again, and keeps the badge off after a cancel',async()=>{
 const hearts=(selected:boolean)=>[{emoji:'❤',count:selected?1:0,selected}];
 state.result={commentId:'c1',reactions:hearts(true),reward:{points:1,stamps:0}};
 const {container}=render(<CommentLike commentId='c1' locale='ko' reactions={[]} reward={1}/>);
 const button=screen.getByRole('button',{name:'좋아요'});
 fireEvent.click(button);
 await waitFor(()=>expect(state.celebrated).toHaveLength(1));
 expect(state.celebrated[0]).toMatchObject({locale:'ko',points:1,stamps:0,anchor:button});
 state.result={commentId:'c1',reactions:hearts(false)};
 fireEvent.click(button);
 await waitFor(()=>expect(button).toHaveAttribute('aria-pressed','false'));
 expect(container.querySelector('[data-earn-badge]')).toBeNull();
});
it('celebrates nothing when the server paid nothing (an earlier heart on this comment), and the badge does not come back',async()=>{
 const closed=vi.fn();
 state.result={commentId:'c1',reactions:[{emoji:'❤',count:1,selected:true}]};
 const {container}=render(<CommentLike commentId='c1' locale='ko' reactions={[]} reward={1} onEarnClosed={closed}/>);
 const button=screen.getByRole('button',{name:'좋아요'});
 fireEvent.click(button);
 await waitFor(()=>expect(state.calls).toHaveLength(1));
 state.result={commentId:'c1',reactions:[{emoji:'❤',count:0,selected:false}]};
 fireEvent.click(button);
 await waitFor(()=>expect(button).toHaveAttribute('aria-pressed','false'));
 expect(state.celebrated).toEqual([]); expect(closed).not.toHaveBeenCalled();
 expect(container.querySelector('[data-earn-badge]')).toBeNull();
});
it.each(['daily_limit','passport_required'])('tells the post that no comment heart pays when the server answers %s',async skippedReason=>{
 const closed=vi.fn();
 state.result={commentId:'c1',reactions:[{emoji:'❤',count:1,selected:true}],reward:{points:0,stamps:0,skippedReason}};
 render(<CommentLike commentId='c1' locale='ko' reactions={[]} reward={1} onEarnClosed={closed}/>);
 fireEvent.click(screen.getByRole('button',{name:'좋아요'}));
 await waitFor(()=>expect(closed).toHaveBeenCalledTimes(1));
 expect(state.celebrated).toEqual([]);
});
