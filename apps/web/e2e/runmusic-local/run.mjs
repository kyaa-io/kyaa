import {chromium,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {APP_LOCALES} from '../../i18n/locales.ts';
import {runmusicCopy} from '../../features/connect/runmusic-copy.ts';
import {startHarness} from './server.mjs';

const output=process.env.RUNMUSIC_QA_OUTPUT??path.resolve('test-results/runmusic-local');
await mkdir(output,{recursive:true});
const harness=await startHarness(4211),browser=await chromium.launch({headless:true});
const results=[],errors=[],blockedExternal=[],accessibility=[];
const report={fixture:true,realProductionComponents:true,deadline:'2026-10-24T14:59:00Z',localOnly:true,results,errors,blockedExternal,accessibility};
let failure;
try {
 for(const width of [390,1440]){
  const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'});
  await context.route('**/*',async route=>{
   const url=new URL(route.request().url());
   if(!['http:','https:'].includes(url.protocol)||url.origin===harness.baseURL)return route.continue();
   blockedExternal.push(url.origin);return route.abort('blockedbyclient');
  });
  const page=await context.newPage();
  page.on('pageerror',error=>errors.push({width,url:page.url(),type:'pageerror',message:error.message}));
  page.on('console',message=>{if(message.type()==='error')errors.push({width,url:page.url(),type:'console',message:message.text()});});
  const url=(scenario,locale='ko',extra={},resultsOnly=false)=>`${harness.baseURL}/connect/runmusic${resultsOnly?'/results':''}?${new URLSearchParams({scenario,locale,...extra})}`;
  async function check(scenario,locale,{screenshot=true,audit=false}={}){
   await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images).map(image=>image.decode().catch(()=>{})));await Promise.all(Array.from(document.querySelectorAll('svg image')).map(async node=>{const image=new Image();image.src=node.getAttribute('href');await image.decode();}));});
   const metrics=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,brokenImages:Array.from(document.images).filter(image=>!image.complete||image.naturalWidth===0).map(image=>image.getAttribute('src')),focusInDialog:document.querySelector('[role="dialog"]')?.contains(document.activeElement)??null}));
   expect(metrics.overflow,`${scenario} ${locale} ${width} overflow`).toBe(false);
   expect(metrics.brokenImages,`${scenario} broken assets`).toEqual([]);
   if(audit){const auditResult=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();if(auditResult.violations.length)accessibility.push({scenario,locale,width,violations:auditResult.violations.map(violation=>({id:violation.id,impact:violation.impact,nodes:violation.nodes.map(node=>({html:node.html,target:node.target,summary:node.failureSummary}))}))});}
   if(screenshot)await page.screenshot({path:path.join(output,`${scenario}-${locale}-${width}.png`),fullPage:true});
   results.push({scenario,locale,width,pass:!accessibility.some(item=>item.scenario===scenario&&item.locale===locale&&item.width===width),...metrics});
  }
  for(const locale of APP_LOCALES){
   const copy=runmusicCopy[locale];
   await page.goto(url('new',locale));
   await expect(page.getByRole('dialog')).toBeVisible({ timeout: 20_000 /* authenticated request deadline */ });
   await expect.poll(()=>page.getByRole('dialog').evaluate(dialog=>dialog.contains(document.activeElement))).toBe(true);
   await expect(page.getByRole('dialog').getByText(copy.kakaoIdHelpTitle,{exact:true})).toBeVisible();
   await expect(page.getByRole('dialog').getByLabel(copy.kakaoId,{exact:true})).toHaveAccessibleDescription(`${copy.contactHelp} ${copy.kakaoIdHelp.split(" → ").join(" ")}`);
   const submitBox=await page.getByRole('dialog').getByRole('button',{name:copy.confirmEntry,exact:true}).boundingBox();
   const helpBox=await page.getByRole('dialog').getByText(copy.kakaoIdHelpTitle,{exact:true}).boundingBox();
   expect(submitBox.y+submitBox.height).toBeLessThan(helpBox.y);
   await check('new-modal',locale,{audit:locale==='ko'||locale==='en'});
   const manageGuide=page.getByRole('dialog').getByRole('listitem').nth(3).getByRole('img',{name:copy.kakaoIdHelp.split(' → ')[3],exact:true});
   await expect(manageGuide).toHaveAttribute('src','/images/runmusic/kakao-manage-guide.png');
   await manageGuide.scrollIntoViewIfNeeded();
   const manageBox=await manageGuide.boundingBox();
   expect(Math.abs(manageBox.width/manageBox.height-850/1850)).toBeLessThan(0.001);
   if(locale==='ko')await page.screenshot({path:path.join(output,`manage-guide-${width}.png`)});
   const guide=page.getByRole('dialog').getByRole('img',{name:copy.kakaoIdHelpTitle,exact:true});
   await expect(guide).toHaveAttribute('src','/images/runmusic/kakao-id-guide.png');
   await guide.scrollIntoViewIfNeeded();
   const guideBox=await guide.boundingBox();
   expect(Math.abs(guideBox.width/guideBox.height-850/1850)).toBeLessThan(0.001);
   if(locale==='ko')await page.screenshot({path:path.join(output,`id-guide-${width}.png`)});
   await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
   const entryAction=page.getByRole('button',{name:copy.enter,exact:true});
   const actionBox=await entryAction.boundingBox(),prizeBox=await page.getByRole('region',{name:copy.prizes,exact:true}).boundingBox(),mainBox=await page.locator('#runmusic-main').boundingBox();
   expect(actionBox.y+actionBox.height).toBeLessThan(prizeBox.y);
   expect(Math.abs(actionBox.x+actionBox.width/2-(mainBox.x+mainBox.width/2))).toBeLessThan(1);
   expect(actionBox.height).toBeGreaterThanOrEqual(44);
   await check('top-like',locale,{audit:['ko','en','fr','th'].includes(locale)});
   await entryAction.click();await expect(page.getByRole('dialog')).toBeVisible();
   for(let tab=0;tab<5;tab++){await page.keyboard.press('Tab');expect(await page.getByRole('dialog').evaluate(dialog=>dialog.contains(document.activeElement))).toBe(true);}
   const completion=page.getByRole('dialog');
   await completion.getByLabel(copy.kakaoId,{exact:true}).fill('fixture_kakao_id');
   await expect(completion.getByRole('button',{name:copy.like,exact:true})).toHaveCount(0);
   await expect(completion.getByRole('button',{name:copy.confirmEntry,exact:true})).toBeEnabled();
   await completion.getByRole('button',{name:copy.confirmEntry,exact:true}).click();
   await expect(completion.getByRole('heading',{name:copy.completionTitle,exact:true})).toBeFocused();
   await expect(completion.getByRole('button',{name:copy.acknowledge,exact:true})).toBeEnabled();
   expect(await completion.locator('i').first().evaluate(piece=>getComputedStyle(piece.parentElement).display)).toBe('none');
   await check('completion',locale,{audit:['ko','en','ja','th'].includes(locale)});
   await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
   await expect(page.getByRole('heading',{name:copy.entered,exact:true})).toBeFocused();
   const home=page.getByRole('link',{name:copy.home,exact:true});
   await expect(home).toHaveAttribute('href',`/?locale=${locale}`);
   await check('entered',locale,{audit:['ko','fr','ja','th'].includes(locale)});
   await page.keyboard.press('Tab');await page.keyboard.press('Tab');await expect(home).toBeFocused();
   expect(await home.evaluate(link=>getComputedStyle(link).outlineStyle)).not.toBe('none');
   await home.click();await expect(page).toHaveURL(new RegExp(`/\\?locale=${locale}$`));
   await page.goto(url('missing-contact',locale));
   await expect(page.locator('#runmusic-kakao-id')).toBeVisible();await expect(page.getByRole('dialog')).toHaveCount(0);
   await expect(page.locator('#runmusic-kakao-help li')).toHaveText(copy.kakaoIdHelp.split(' → '));
   await expect(page.locator('#runmusic-kakao-id')).toHaveAccessibleDescription(`${copy.contactHelp} ${copy.kakaoIdHelp.split(" → ").join(" ")}`);
   await check('missing-contact',locale,{audit:locale==='ko'||locale==='en'});
   for(const scenario of ['winner','loser','pending','processing']){
    await page.goto(url(scenario,locale,{},true));
    await expect(page.locator('#runmusic-main h2').first()).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    if(scenario==='winner')await expect(page.getByText('91000000-0000-4000-8000-000000000002',{exact:true})).toBeVisible();
    if(scenario==='loser')await expect(page.locator('#runmusic-kakao-id')).toHaveCount(0);
    await check(`results-${scenario}`,locale,{audit:locale==='ko'});
   }
  }
  await page.goto(url('new'));
  const dialog=page.getByRole('dialog');await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button',{name:'응모하기',exact:true})).toBeDisabled();
  await dialog.getByRole('button',{name:'닫기',exact:true}).click();
  await page.getByRole('button',{name:'응모하기',exact:true}).click();
  await expect(dialog).toBeVisible();await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'응모하기',exact:true})).toBeFocused();
  await page.getByRole('button',{name:'응모하기',exact:true}).click();
  expect(await page.evaluate(()=>window.__runmusicHarness.requests.filter(request=>request.method==='POST').length)).toBe(0);
  expect(await page.evaluate(()=>window.__runmusicHarness.clipboardReads)).toBe(0);
  await dialog.getByRole('button',{name:'붙여넣기',exact:true}).click();
  await expect(dialog.locator('#runmusic-kakao-id')).toHaveValue('fixture_kakao_id');
  await expect(dialog.getByRole('button',{name:'응모하기',exact:true})).toBeEnabled();
  await check('contact-before-entry','ko',{audit:true});
  await dialog.getByRole('button',{name:'응모하기',exact:true}).click();
  await expect(dialog.getByRole('heading',{name:runmusicCopy.ko.completionTitle,exact:true})).toBeFocused();
  await dialog.getByRole('button',{name:runmusicCopy.ko.acknowledge,exact:true}).click();
  await expect(dialog).toHaveCount(0);await expect(page.locator('#runmusic-kakao-id')).toHaveValue('');
  await expect(page.getByText(/fi\*\*\*id/)).toBeVisible();
  const requests=await page.evaluate(()=>window.__runmusicHarness.requests);
  expect(requests.filter(request=>request.method==='POST').map(request=>request.path)).toEqual(['/api/celebrities/runmusic/reactions','/api/me/runmusic']);
  expect(requests.filter(request=>request.method==='POST'&&request.body).map(request=>request.body.action)).toEqual(['enter']);
  expect(requests.find(request=>request.body?.action==='enter').body.kakaoId).toBe('fixture_kakao_id');
  await check('like-enter-contact-save','ko',{audit:true});
  await page.getByRole('link',{name:'내 응모 결과',exact:true}).click();await expect(page).toHaveURL(/\/results\?locale=ko/);
  results.push({width,scenario:'result-link',pass:true});
  await page.goto(url('existing'));await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByText(/fi\*\*\*id/)).toBeVisible();await check('existing','ko');
  await page.goto(url('paste-denied'));await expect(page.locator('#runmusic-kakao-id')).toBeVisible();
  expect(await page.evaluate(()=>window.__runmusicHarness.clipboardReads)).toBe(0);
  await page.getByRole('button',{name:'붙여넣기',exact:true}).click();await expect(page.getByText(/직접 입력/)).toBeVisible();
  await page.locator('#runmusic-kakao-id').fill('manual_fixture_id');await page.getByRole('button',{name:'연락처 저장',exact:true}).click();
  await expect(page.getByText(/fi\*\*\*id/)).toBeVisible();await check('paste-denied-manual-save','ko');
  await page.goto(url('contact-save-error'));await expect(page.locator('#runmusic-kakao-id')).toBeVisible();
  await page.locator('#runmusic-kakao-id').fill('retained_fixture_id');await page.getByRole('button',{name:'연락처 저장',exact:true}).click();
  await expect(page.getByRole('alert')).toBeVisible();await expect(page.locator('#runmusic-kakao-id')).toHaveValue('retained_fixture_id');
  expect(await page.evaluate(()=>window.__runmusicHarness.status().entered)).toBe(true);
  await check('contact-save-error','ko',{audit:true});
  await page.getByRole('button',{name:'연락처 저장',exact:true}).click();await expect(page.getByText(/fi\*\*\*id/)).toBeVisible();
  await page.goto(url('closed'));await expect(page.getByRole('dialog')).toHaveCount(0);await expect(page.getByRole('status').filter({hasText:'응모가 마감됐어요.'})).toBeVisible();await expect(page.getByRole('button',{name:'응모가 마감됐어요.'})).toHaveCount(0);await check('closed','ko');
  await page.goto(url('submit-auth'));const authDialog=page.getByRole('dialog');await expect(authDialog).toBeVisible();
  await authDialog.getByLabel('카카오톡 ID',{exact:true}).fill('fixture_kakao_id');
  await authDialog.getByRole('button',{name:'응모하기',exact:true}).click();
  await expect(authDialog.getByRole('alert')).toHaveText('다시 로그인해 주세요.');
  await expect(authDialog.getByLabel('카카오톡 ID',{exact:true})).toHaveValue('fixture_kakao_id');
  await expect(authDialog.getByRole('button',{name:'응모하기',exact:true})).toBeDisabled();
  await expect(authDialog.locator('a[href^="/login"]')).toBeVisible();await check('submit-auth-login','ko',{audit:true});
  await authDialog.locator('a[href^="/login"]').click();await expect(page.getByRole('heading',{name:'Local login return fixture'})).toBeVisible();
  for(const scenario of ['new','session-rejected','restoring','token-error'])for(const resultsOnly of [false,true]){
   await page.goto(url(scenario,'en',scenario==='new'?{auth:'off'}:{},resultsOnly));
   await expect(page.getByRole('dialog')).toHaveCount(0);
   const login=page.locator('a[href^="/login"]');await expect(login).toBeVisible();
   await expect(login).toHaveText(resultsOnly?runmusicCopy.en.login:runmusicCopy.en.enter);
   const loginUrl=new URL(await login.getAttribute('href'),harness.baseURL);
   expect(loginUrl.searchParams.get('returnTo')).toBe(`/connect/runmusic${resultsOnly?'/results':''}?locale=en`);
   await expect(page.getByRole('alert')).toHaveCount(0);
   const reads=await page.evaluate(()=>window.__runmusicHarness.requests);
   expect(reads.map(request=>request.path)).toEqual(scenario==='session-rejected'?['/api/me/runmusic','/api/runmusic']:['/api/runmusic']);
   expect(reads.every(request=>request.method==='GET')).toBe(true);
   const state=`${scenario==='new'?'guest':scenario}${resultsOnly?'-results':''}`;
   await check(state,'en');await login.click();await expect(page.getByRole('heading',{name:'Local login return fixture'})).toBeVisible();
   results.push({width,scenario:`${state}-login-return`,pass:true});
  }
  await page.goto(url('not-entered','ko',{},true));await expect(page.getByText('응모 내역이 없어요.',{exact:true})).toBeVisible();await check('results-not-entered','ko');
  for(const locale of ['ko','en']){
   await page.goto(url('admin',locale,{view:'admin'}));await expect(page.getByText('fi***id',{exact:true})).toBeVisible();
   await check('admin',locale,{audit:true});
   await page.getByRole('button',{name:locale==='ko'?'연락처 보기':'Reveal contact',exact:true}).click();await expect(page.getByText('fixture_kakao_id',{exact:true})).toBeVisible();
   await page.getByRole('button',{name:locale==='ko'?'연락처 숨기기':'Hide contact',exact:true}).click();await expect(page.getByText('fixture_kakao_id',{exact:true})).toHaveCount(0);
   await page.getByRole('button',{name:locale==='ko'?'수령 완료 처리':'Mark collected',exact:true}).click();await expect(page.getByRole('button',{name:locale==='ko'?'수령 완료 처리':'Mark collected',exact:true})).toHaveCount(0);
   results.push({width,locale,scenario:'admin-reveal-hide-receive',pass:true});
  }
  for(const locale of ['ko','en']){
   await page.goto(url('existing',locale,{view:'banner'}));await expect(page.locator('[data-managed-home-banner]').getByRole('img', { name: '러닝 트랙과 음악 파형을 표현한 RUN&MUSIC 이벤트 이미지', exact: true })).toBeVisible();
   expect(await page.locator('[data-managed-home-banner]').getByRole('img', { name: '러닝 트랙과 음악 파형을 표현한 RUN&MUSIC 이벤트 이미지', exact: true }).evaluate(image=>image.currentSrc)).toContain(`/images/runmusic/${width<1024?'banner-mobile':'banner-desktop'}.png`);
   await check('banner',locale,{audit:true});
   await page.getByRole('link',{name:locale==='ko'?'이벤트 보기':'View event',exact:true}).click();
   await expect(page).toHaveURL(new RegExp(`/connect/runmusic\\?locale=${locale}$`));
   results.push({width,locale,scenario:'banner-event-link',pass:true});
  }
  await context.close();
 }
 // A portrait mobile original fills the picture box below 1024px (ManagedHomeBanner tabletMobile: desktop source media "(min-width: 1024px)").
 for(const [width,asset] of [[768,'banner-mobile'],[1023,'banner-mobile'],[1024,'banner-desktop']]){
  const context=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'}),page=await context.newPage();
  await context.route('**/*',route=>new URL(route.request().url()).origin===harness.baseURL?route.continue():route.abort('blockedbyclient'));
  page.on('pageerror',error=>errors.push({width,type:'pageerror',message:error.message}));
  page.on('console',message=>{if(message.type()==='error')errors.push({width,type:'console',message:message.text()});});
  for(const locale of ['ko','en']){
   await page.goto(`${harness.baseURL}/connect/runmusic?scenario=existing&view=banner&locale=${locale}`);
   await expect(page.locator('[data-managed-home-banner]').getByRole('img', { name: '러닝 트랙과 음악 파형을 표현한 RUN&MUSIC 이벤트 이미지', exact: true })).toBeVisible();
   await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images).map(image=>image.decode()));});
   expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
   expect(await page.locator('[data-managed-home-banner]').getByRole('img', { name: '러닝 트랙과 음악 파형을 표현한 RUN&MUSIC 이벤트 이미지', exact: true }).evaluate(image=>image.currentSrc)).toContain(`/images/runmusic/${asset}.png`);
   await page.screenshot({path:path.join(output,`banner-${locale}-${width}.png`),fullPage:true});
   results.push({width,locale,scenario:'banner',pass:true});
  }
  await context.close();
 }
 expect(accessibility).toEqual([]);expect(errors).toEqual([]);expect(blockedExternal).toEqual([]);
 console.log(`PASS ${results.length} RUNMUSIC browser checks; ${APP_LOCALES.length} locales; 390/1440, banner 768/1023/1024. ${output}`);
}catch(error){failure=error;report.failure=String(error.stack??error);console.error(report.failure);}
finally{await writeFile(path.join(output,'results.json'),JSON.stringify(report,null,2));await browser.close();await harness.server.close();}
if(failure)process.exitCode=1;
