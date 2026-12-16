import { cleanup,fireEvent,render,screen,waitFor } from '@testing-library/react';
import { afterEach,expect,it,vi } from 'vitest';
vi.mock('@/features/auth/client/cognito-auth',()=>({useByUsAuth:()=>({ready:true,authenticated:true,getAccessToken:async()=>'t'})}));
import { SignupEventExports } from './exports';
it('exports entrants and the approved 17 winners without a different quantity input',()=>{
 render(<SignupEventExports />);expect(screen.getByRole('button',{name:'응모자 내려받기'})).not.toBeDisabled();
 expect(screen.getByRole('button',{name:'17명 추첨 명단 내려받기'})).not.toBeDisabled();expect(screen.queryByRole('spinbutton')).toBeNull();
});
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();cleanup();});
const question='추첨은 한 번만 저장되고 되돌릴 수 없습니다. 지금 추첨할까요?';
const server=(drawn:boolean)=>vi.fn(async(url:string,init?:RequestInit)=>url.endsWith('?kind=draw')?new Response(JSON.stringify({drawn})):new Response(init?.method==='POST'?'winners':'participants'));
it('asks once before the first draw and sends nothing when the admin cancels',async()=>{
 vi.stubGlobal('URL',Object.assign(URL,{createObjectURL:()=>'blob:x',revokeObjectURL:()=>{}}));
 const fetcher=server(false);vi.stubGlobal('fetch',fetcher);
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(false);
 render(<SignupEventExports />);
 fireEvent.click(screen.getByRole('button',{name:'17명 추첨 명단 내려받기'}));
 await waitFor(()=>expect(confirm).toHaveBeenCalledExactlyOnceWith(question));
 await waitFor(()=>expect(screen.getByRole('button',{name:'17명 추첨 명단 내려받기'})).not.toBeDisabled());
 expect(fetcher.mock.calls.some(call=>call[1]?.method==='POST')).toBe(false);
 confirm.mockReturnValue(true);
 fireEvent.click(screen.getByRole('button',{name:'17명 추첨 명단 내려받기'}));
 await waitFor(()=>expect(fetcher.mock.calls.some(call=>call[1]?.method==='POST')).toBe(true));
});
it('downloads the same winners again without asking once a draw is stored, and never asks for the entrant list',async()=>{
 vi.stubGlobal('URL',Object.assign(URL,{createObjectURL:()=>'blob:x',revokeObjectURL:()=>{}}));
 const fetcher=server(true);vi.stubGlobal('fetch',fetcher);
 const confirm=vi.spyOn(window,'confirm');
 render(<SignupEventExports />);
 fireEvent.click(screen.getByRole('button',{name:'17명 추첨 명단 내려받기'}));
 await waitFor(()=>expect(fetcher.mock.calls.some(call=>call[1]?.method==='POST')).toBe(true));
 await waitFor(()=>expect(screen.getByRole('button',{name:'응모자 내려받기'})).not.toBeDisabled());
 fireEvent.click(screen.getByRole('button',{name:'응모자 내려받기'}));
 await waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(3));
 expect(confirm).not.toHaveBeenCalled();
});
