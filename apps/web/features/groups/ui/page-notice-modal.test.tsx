import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageNoticeDialog, PageNoticeModal } from "./page-notice-modal";
import { resetAutoModalSlotForTests } from "@/features/notice/auto-modal-policy";

const props = { locale: "ko" as const, storageKey: "raffle-results:elina:1", title: "래플 결과가 발표됐어요", description: "응모한 선물의 당첨 여부를 확인해 보세요.", actionLabel: "내 결과 확인", actionHref: "/my/raffles?locale=ko" };
const session=vi.hoisted(()=>({ready:true,authenticated:false,ownerKey:'guest:1',request:vi.fn(async()=>({seen:false}))}));
vi.mock('./use-group-resource',()=>({useGroupRequest:()=>session}));
beforeEach(()=>{window.localStorage.clear();session.authenticated=false;session.ownerKey='guest:1';session.request.mockReset().mockResolvedValue({seen:false});});
afterEach(()=>cleanup());
describe('page notice modal',()=>{
 it.each(['button','escape','backdrop','action'])('remembers the round after %s close and allows another round',async(mode)=>{
  const first=render(<PageNoticeModal {...props}/>);
  const dialog=await screen.findByRole('dialog');
  if(mode==='button')fireEvent.click(screen.getByRole('button',{name:'닫기'}));
  if(mode==='escape')fireEvent.keyDown(document,{key:'Escape'});
  if(mode==='backdrop')fireEvent.pointerDown(dialog.parentElement!,{button:0});
  if(mode==='action')fireEvent.click(screen.getByRole('link',{name:'내 결과 확인'}));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(localStorage.getItem('kyaa:page-notice:guest:'+props.storageKey)).toBe('seen');
  first.unmount();const second=render(<PageNoticeModal {...props}/>);
  await act(async()=>{await Promise.resolve();});expect(screen.queryByRole('dialog')).toBeNull();
  second.unmount();resetAutoModalSlotForTests();
  render(<PageNoticeModal {...props} storageKey='raffle-results:elina:2'/>);
  expect(await screen.findByRole('dialog')).toBeInTheDocument();
  expect(session.request).not.toHaveBeenCalled();
 });
 it('reads server history and syncs local history for the signed-in owner',async()=>{
  session.authenticated=true;session.ownerKey='owner-a:1';session.request.mockResolvedValue({seen:true});
  const view=render(<PageNoticeModal {...props}/>);
  await act(async()=>{await Promise.resolve();});expect(screen.queryByRole('dialog')).toBeNull();
  expect(localStorage.getItem('kyaa:page-notice:owner-a:'+props.storageKey)).toBe('seen');
  view.unmount();render(<PageNoticeModal {...props}/>);
  await act(async()=>{await Promise.resolve();});expect(session.request).toHaveBeenLastCalledWith(expect.any(String),{method:'POST'});
 });
 it('keeps account history separate and remembers locally if the server write fails',async()=>{
  session.authenticated=true;session.ownerKey='owner-b:1';session.request.mockRejectedValue(new Error('offline'));
  render(<PageNoticeModal {...props}/>);await screen.findByRole('dialog');
  fireEvent.click(screen.getByRole('button',{name:'닫기'}));
  expect(localStorage.getItem('kyaa:page-notice:owner-b:'+props.storageKey)).toBe('seen');
  expect(session.request).toHaveBeenLastCalledWith(expect.any(String),{method:'POST'});
 });
  it("opens only one auto notice per session; a second round waits for the next session", async () => {
    const first = render(<PageNoticeModal {...props} />);
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "닫기" }));
    first.unmount();
    render(<PageNoticeModal {...props} storageKey="raffle-results:elina:2" />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("does not open while disabled or while another dialog is open", async () => {
    const view = render(<PageNoticeModal {...props} enabled={false} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByRole("dialog")).toBeNull();
    view.unmount();
    document.body.insertAdjacentHTML("beforeend", '<div role="dialog" aria-label="다른 대화상자"></div>');
    render(<PageNoticeModal {...props} />);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.queryByText("래플 결과가 발표됐어요")).toBeNull();
  });
});

describe('promo and notice windows share FanDialog md (DESIGN 7)',()=>{
 it('puts the close button on the title row, one primary link without an arrow, and the extra choice in the footer',()=>{
  render(<PageNoticeDialog open onClose={()=>{}} locale='ko' title='최애와 케미 한 판' description='설명' actionLabel='케미 해 보기' actionHref='/chemi?locale=ko' secondary={<label><input type='checkbox'/>오늘 하루 안 보기</label>}/>);
  const dialog=screen.getByRole('dialog');
  expect(dialog.className).toContain('size-md');
  expect(screen.getByRole('heading',{name:'최애와 케미 한 판'}).parentElement).toContainElement(screen.getByRole('button',{name:'닫기'}));
  const footer=dialog.querySelector('footer')!;
  const action=screen.getByRole('link',{name:'케미 해 보기'});
  expect(footer).toContainElement(action);
  expect(action.querySelector('svg')).toBeNull();
  expect(footer).toContainElement(screen.getByRole('checkbox'));
 });
});
