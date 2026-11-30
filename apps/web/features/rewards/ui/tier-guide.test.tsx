// @vitest-environment jsdom
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {APP_LOCALES} from '@/i18n/locales';
import {FAN_STAGE_KEYS} from '../domain/fan-stage';
import {TierGuide} from './tier-guide';
import {TierGuideInfo} from './tier-guide-info';
import {tierGuideCopy} from './tier-guide-copy';
const push=vi.fn();
vi.mock('next/navigation',()=>({useRouter:()=>({push,back:vi.fn()})}));
afterEach(()=>{cleanup();push.mockReset();});
describe('tier guide',()=>{
 it('preserves locale and does not go back while guide navigation is pending',async()=>{
 const back=vi.spyOn(window.history,'back');
 render(<TierGuideInfo locale="ko"/>);
 fireEvent.click(screen.getByRole('button',{name:'팬 등급 안내'}));
 expect(screen.getByRole('dialog')).toBeTruthy();
 expect(screen.getByRole('heading',{name:'등급 체계를 알아볼까요?'})).toBeTruthy();
 fireEvent.click(screen.getByRole('button',{name:'보러 가기'}));
 expect(push).toHaveBeenCalledWith('/notices/tier-guide?locale=ko');
 expect(screen.queryByRole('dialog')).toBeNull();
 await new Promise(resolve=>setTimeout(resolve,10));
 const backCalls=back.mock.calls.length;
 back.mockRestore();
 expect(backCalls).toBe(0);
 });
 for(const locale of APP_LOCALES) it(`shows the five tiers and the stamp conditions without hearts in ${locale}`,()=>{
 const {container}=render(<TierGuide locale={locale}/>);
 expect(screen.getByRole('heading',{level:1,name:tierGuideCopy(locale).title})).toBeTruthy();
 expect(container.querySelectorAll('tbody tr')).toHaveLength(5);
 expect([...container.querySelectorAll('[data-tier-stage]')].map(el=>el.textContent?.match(/\d+/g)?.at(-1)??'issued')).toEqual(['issued','3','6']);
 expect(container.textContent).not.toMatch(/하트|\bhearts?\b|corazón|coração|cœur|\bhati\b(?!-)|trái tim|หัวใจ|ハート|爱心|愛心|сердц/i);
 // a tier without a condition has no empty cell
 expect([...container.querySelectorAll('tbody td')].every(cell=>cell.textContent)).toBe(true);
 expect(container.querySelector('img[src="/images/guides/tier-guide.webp"]')).toBeTruthy();
 });
 for(const locale of APP_LOCALES) it(`shows the stamp schedule in force in ${locale}`,()=>{
 const minimums=[0,30,60,100,200,300,400,500,600,750,1000];
 const {container}=render(<TierGuide locale={locale} policy={{policyVersion:4,stages:FAN_STAGE_KEYS.map((key,index)=>({key,minimumScore:minimums[index]})),freeGames:{Bronze:3,Silver:4,Gold:5,Platinum:6,Diamond:7}}}/>);
 const rows=[...container.querySelectorAll('[data-tier-stage] > :last-child')].map(el=>el.textContent!);
 expect(rows.slice(1).map(text=>Number(text.replace(/(?<=\d)[.,\s](?=\d{3})/g,'').match(/\d+/)![0]))).toEqual(minimums.slice(1));
 expect(rows.slice(1).every(text=>text.includes(tierGuideCopy(locale).totalStamps))).toBe(true);
 expect(screen.getByText(tierGuideCopy(locale).stampRule)).toBeTruthy();
 });
});
