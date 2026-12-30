"use client";
import { useDukjilStatus } from '@/features/dukjil/ui/dukjil-provider';
import { dukjilText } from '@/features/dukjil/ui/dukjil-copy';
import { useSelectedBias } from '@/features/selected-bias/ui/use-selected-bias';
import { ownEmblem } from '@/features/selected-bias/ui/own-emblem';
import { POINT_COIN_SRC } from '@/features/dukjil/ui/earn-badge';
import dynamic from 'next/dynamic';
import { Suspense, lazy, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from "../../../components/fan-ui/hover-prefetch-link";
import { usePathname, useSearchParams } from 'next/navigation';
import { RotateCw } from 'lucide-react';
import { fanLoginHref } from '@/components/login-href';
import { FanAction } from '@/components/fan-ui/fan-action';
import { FanIcon } from '@/components/fan-ui/fan-icon';
import { ChevronRight } from '@/components/fan-ui/fan-icons';
import { FanText } from '@/components/fan-ui/fan-text';
import { Menu } from '@base-ui/react/menu';
import { PencilHeaderIcon } from "@/components/fan-shell/pencil-header-icon";
import type { Route } from 'next';
import { APP_LOCALE_NATIVE_NAMES, type AppLocale } from '@/i18n/locales';
import { rememberOverlayTrigger } from '@/components/ui/overlay/focus-return';
import { walletSchema } from '@/server/group-wallet/domain';
import { z } from 'zod';
import { useAvatar } from '@/features/profile/ui/use-avatar';
import { useDailyRelease } from '@/features/daily/ui/daily-release';
import { GiftTabDot } from '@/features/gifts/ui/gift-tab-dot';
import { Avatar, AvatarPlaceholder } from '@/features/profile/ui/avatar';
import { GROUP_WALLET_CHANGED_EVENT, useGroupRequest, useGroupResource } from './use-group-resource';
import { walletCopy } from '@/features/group-wallet/ui/copy';
import { groupsCopy } from './copy';
import { translate } from '@/i18n/messages';
import { messages as accountMessages } from '@/i18n/catalogs/features__groups__ui__group-header-account';
import { profileConnectionCopy } from '@/features/group-social/profile-copy';
import { LogoutConfirmDialog, logoutCopy } from '@/features/my/ui/my-logout';
import { accountSwitchCopy } from '@/features/auth/client/account-switch-copy';
import { settleAccountSwitch } from '@/features/auth/client/account-switch';
import { useByUsAuth } from '@/features/auth/client/cognito-auth';
import { useAccountSwitchRelease } from '@/features/auth/client/account-switch-release';
import { showFanToast } from '@/components/fan-ui/fan-toast';
import { FanSheet } from '@/components/fan-ui/fan-dialog';
import { FanDot } from '@/components/fan-ui/fan-dot';
import { FanIconButton } from '@/components/fan-ui/fan-icon-button';
import { FanHeading } from '@/components/fan-ui/fan-heading';
import { FanSkeletonRows } from '@/components/fan-ui/fan-skeleton';
import { useAfterPageLoad } from '@/components/deferred-root-clients';
import { HeaderPopover } from '@/components/fan-ui/header-popover';
import { useFanFinePointer } from '@/components/fan-ui/fan-tooltip';
import { inboxCopy } from '@/features/notification/ui/notification-inbox-copy';
import { unreadLabel, useHeaderUnreadCount } from '@/features/notification/ui/header-notification-link';
import { mobileSettingsCopy } from './mobile-settings-copy';
import styles from './group-header-account.module.css';

// Windows that open only after a menu item is pressed. They are not in the first HTML, so their code is fetched when first needed.
const GroupLanguageDialog = dynamic(() => import('./group-language-dialog').then(module => module.GroupLanguageDialog), { ssr: false });
const ProfileConnectionPanel = dynamic(() => import('@/features/group-social/profile-connection').then(module => module.ProfileConnectionPanel), { ssr: false });
const AccountSwitchDialog = dynamic(() => import('./account-switch-dialog').then(module => module.AccountSwitchDialog), { ssr: false });
const loadNotificationPreview = () => import('@/features/notification/ui/notification-inbox');
// Drawn only inside the opened settings sheet (after hydration), so it is a plain lazy component. Until its code arrives, the sheet shows the same
// title, three skeleton rows and link the real preview shows while loading, so the logout row below does not move when the code lands.
const NotificationPreview = lazy(() => loadNotificationPreview().then(module => ({ default: module.NotificationPreview })));
function NotificationPreviewFallback({ locale, viewAll, onNavigate }: { locale: AppLocale; viewAll: string; onNavigate: () => void }) {
 const title = inboxCopy(locale).title;
 return <section aria-label={title}>
  <FanHeading as="h3">{title}</FanHeading>
  <FanSkeletonRows rows={3} variant="entity" ariaLabel={title} />
  <FanAction variant="text" size="sm" href={`/notifications?locale=${locale}`} onClick={onNavigate}>{viewAll}</FanAction>
 </section>;
}
const parse=(value:unknown)=>walletSchema.parse(value);
const parseProfile=(value:unknown)=>z.object({profile:z.object({nickname:z.string().nullable()})}).parse(value);
export function GroupHeaderAccount({locale,actions,actionsAreIdentity=false,languageHref}:{locale:AppLocale;actions?:ReactNode;actionsAreIdentity?:boolean;languageHref:string}){
 const auth=useGroupRequest(),wallet=useGroupResource(auth.authenticated?'/api/me/wallet':null,parse),avatar=useAvatar();
 const profile=useGroupResource(auth.authenticated?'/api/me/profile':null,parseProfile);
 const [languageOpen,setLanguageOpen]=useState(false),[logoutOpen,setLogoutOpen]=useState(false),trigger=useRef<HTMLButtonElement>(null);
 const [mobileOpen, setMobileOpen] = useState(false), settingsTrigger = useRef<HTMLButtonElement>(null), finePointer = useFanFinePointer();
 const unread = useHeaderUnreadCount(locale);
 // A phone has no pointer to pre-fetch on, so the preview's code is fetched once the page is idle (a member only; a visitor never sees the preview).
 const idle = useAfterPageLoad();
 useEffect(() => { if (idle && auth.authenticated) void loadNotificationPreview(); }, [idle, auth.authenticated]);
 useEffect(() => {
  const desktop = window.matchMedia?.('(min-width: 48rem)');
  const onResize = () => { if (desktop?.matches) setMobileOpen(false); };
  desktop?.addEventListener?.('change', onResize);
  return () => desktop?.removeEventListener?.('change', onResize);
 }, []);
 const [profileOwner,setProfileOwner]=useState<string|null>(null),[switchOpen,setSwitchOpen]=useState(false);
 const memberId=useByUsAuth().user?.id??null,switchOn=useAccountSwitchRelease();
 const openProfile=()=>{if(trigger.current)rememberOverlayTrigger(trigger.current);setProfileOwner(auth.ownerKey);};
 const profileLabel=profileConnectionCopy(locale).profile;
 // The identity below uses it, so the favorite is read before it.
 const bias=useSelectedBias(locale),emblem=ownEmblem(bias);
 const identity=<>{avatar.state.status==='ready'?<Avatar avatar={avatar.state.avatar} imageUrl={avatar.state.imageUrl} label='' size={48} {...emblem}/>:<AvatarPlaceholder size={48}/>}<span dir="auto" className={styles.menuName}>{profile.data?.profile.nickname ?? profileLabel}</span></>;
 const refreshWallet=wallet.retry;
 const ko=locale==='ko',dukjilStatus=useDukjilStatus(locale),dukjilOn=dukjilStatus==='on';
 // The avatar wears the header grade's emblem (195095; the 193862 'Bingkai Profil' frame): the same passport the status chip names.
 // The attendance item names the fan's own favorite page ("{page} 출석체크"), or the plain 출석체크 without one — never a fixed page.
 const favorite=bias.selected,attendanceLabel=favorite?dukjilText(locale,'dukjilPageTitle',[favorite.name]):dukjilText(locale,'dukjilTitle');
 useEffect(()=>{const refresh=()=>refreshWallet();window.addEventListener(GROUP_WALLET_CHANGED_EVENT,refresh);return()=>window.removeEventListener(GROUP_WALLET_CHANGED_EVENT,refresh);},[refreshWallet]);
 const pathname=usePathname()||'/',query=useSearchParams()?.toString(),here=`${pathname}${query?`?${query}`:''}`,loginHref=fanLoginHref(locale,here);
 const switchCopy=accountSwitchCopy(locale),nickname=profile.data?.profile.nickname??null,profileSettled=profile.data!==undefined||profile.error;
 // The switch is announced only once the server session names the member (ownerKey is no longer pending) and it is not the one who left.
 useEffect(()=>{
  if(!auth.authenticated||!memberId||auth.ownerKey.startsWith('pending:')||!profileSettled)return;
  if(settleAccountSwitch(memberId)==='switched')showFanToast({title:nickname?switchCopy.switchedTo(nickname):switchCopy.switched,tone:'success'});
 },[auth.authenticated,auth.ownerKey,memberId,nickname,profileSettled,switchCopy]);
 const daily=useDailyRelease();
 const myLink={href:'/my',label:ko?'MY · 패스포트':'MY · Passport',icon:'my' as const};
 const links=[...(daily?[]:[myLink]),{href:'/my/friends',label:ko?'친구·메시지':'Friends · Messages',icon:'message' as const},{href:'/settings',label:ko?'개인 설정':'Settings',icon:'settings' as const}];
 // Only while dukjil is off; the amount is the server's to say, so the label names no number. Hidden once today's share is received.
 const attendance=auth.authenticated?wallet.data?.attendance:undefined,canCheckIn=Boolean(attendance&&!attendance.checkedIn&&!wallet.data?.writeFenced&&!(wallet.data?.rewardsStartOn&&attendance.date<wallet.data.rewardsStartOn));
 const [settingsLabel, languageLabel, viewAll] = mobileSettingsCopy[locale];
 const notification = inboxCopy(locale);
 // 마우스로 쓰는 좁은 창(PC)에서는 톱니 바로 아래 드롭다운, 터치 휴대폰은 바닥 시트(대표 제보 197428).
 // The sheet's first row with the daily tab: who is signed in, and MY under the name.
 const myItem = <Link className={`${styles.menuIdentity} ${styles.myRow}`} data-account-action="my" href={`${myLink.href}?locale=${locale}` as Route} onClick={() => setMobileOpen(false)}>
  {avatar.state.status === 'ready' ? <Avatar avatar={avatar.state.avatar} imageUrl={avatar.state.imageUrl} label='' size={48} {...emblem} /> : <AvatarPlaceholder size={48} />}
  <span className={styles.myText}><span dir="auto" className={styles.menuName}>{nickname ?? profileLabel}</span><FanText role="meta">{myLink.label}</FanText></span>
  <FanIcon icon={ChevronRight} size={20} />
 </Link>;
 // Below 768px the avatar menu is not drawn, so with the daily tab the settings sheet also holds what the MY tab led to.
 const settingsItems = (close: () => void, divided: string) => <>
      {daily && auth.authenticated && <>{myItem}
        {(dukjilOn || (dukjilStatus === 'off' && canCheckIn)) && <Link className={styles.menuItem} data-earn="attendance" href={`/my/wallet?view=attendance&locale=${locale}` as Route} onClick={close}><PencilHeaderIcon name="points" size={20} />{dukjilOn ? attendanceLabel : walletCopy(locale).checkIn}</Link>}
        {links.map(({ href, label, icon }) => <Link key={href} className={styles.menuItem} href={`${href}?locale=${locale}` as Route} onClick={close}><PencilHeaderIcon name={icon} size={20} />{label}</Link>)}</>}
      <FanAction variant="text" className={styles.menuItem} leadingIcon={<PencilHeaderIcon name="languages" size={20} />} onClick={(event) => { rememberOverlayTrigger(finePointer && settingsTrigger.current ? settingsTrigger.current : event.currentTarget); if (finePointer) close(); setLanguageOpen(true); }}>
        <span className={styles.mobileLanguageLabel}>{languageLabel}<small>{APP_LOCALE_NATIVE_NAMES[locale]}</small></span>
      </FanAction>
      {auth.authenticated && mobileOpen && <div className={divided}><Suspense fallback={<NotificationPreviewFallback locale={locale} viewAll={viewAll} onNavigate={close} />}><NotificationPreview locale={locale} viewAll={viewAll} onNavigate={close} /></Suspense></div>}
      {auth.authenticated
        ? <FanAction variant="text" className={`${styles.menuItem} ${styles.divided}`} leadingIcon={<PencilHeaderIcon name="logout" size={20} />} onClick={(event) => { rememberOverlayTrigger(finePointer && settingsTrigger.current ? settingsTrigger.current : event.currentTarget); if (finePointer) close(); setLogoutOpen(true); }}>
            {logoutCopy(locale).logout}
          </FanAction>
        : !auth.ownerKey.startsWith('pending:') && <Link className={`${styles.menuItem} ${styles.divided}`} href={loginHref} onClick={close}>
            <PencilHeaderIcon name="login" size={20} />{walletCopy(locale).login}
          </Link>}
 </>;
 const closeSettings = () => setMobileOpen(false);
 // With the daily tab a member's profile picture opens the sheet and carries the new-gift dot the MY tab had.
 const profileTrigger = daily && auth.authenticated;
 const settingsButton = (props: Record<string, unknown>) => <FanIconButton ref={settingsTrigger} className={styles.mobileTrigger} onPointerEnter={() => void loadNotificationPreview()} onFocus={() => void loadNotificationPreview()} aria-label={unreadLabel(locale, profileTrigger ? profileLabel : settingsLabel, unread)} {...props}>
    {profileTrigger ? avatar.state.status === 'ready' ? <Avatar avatar={avatar.state.avatar} imageUrl={avatar.state.imageUrl} label='' size={32} /> : <AvatarPlaceholder size={32} /> : <PencilHeaderIcon name="settings" size={20} />}
    {unread > 0 ? <FanDot className={styles.mobileUnread} /> : profileTrigger && <GiftTabDot locale={locale} />}
  </FanIconButton>;
 return <>
  {finePointer
    ? <HeaderPopover.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <HeaderPopover.Trigger asChild>{settingsButton({})}</HeaderPopover.Trigger>
        <HeaderPopover.Content label={settingsLabel} className={styles.settingsDropdown} data-settings-dropdown="">
          {settingsItems(closeSettings, styles.dropdownSection)}
        </HeaderPopover.Content>
      </HeaderPopover.Root>
    : <>
      {settingsButton({ 'aria-haspopup': 'dialog', 'aria-expanded': mobileOpen, onClick: (event: React.MouseEvent<HTMLButtonElement>) => { rememberOverlayTrigger(event.currentTarget); setMobileOpen(true); } })}
      <FanSheet open={mobileOpen} onOpenChange={setMobileOpen} title={settingsLabel} closeLabel={notification.close} side="bottom">
        <div className={styles.mobileSettings}>{settingsItems(closeSettings, '')}</div>
      </FanSheet>
    </>}
  <div className={styles.desktopAccount}>
  {auth.authenticated&&!actionsAreIdentity&&actions}
  {/* Feedback F: signed in, the avatar is the menu trigger (one control, not avatar + ☰); signed out it is ☰. */}
  <Menu.Root><Menu.Trigger ref={trigger} className={`${styles.menuTrigger} ${auth.authenticated?styles.avatarTrigger:''}`} data-account-trigger={auth.authenticated?'avatar':'menu'} aria-label={ko?'계정 메뉴':translate(locale,accountMessages.accountMenu,'Account menu')}>{auth.authenticated?(avatar.state.status==='ready'?<Avatar avatar={avatar.state.avatar} imageUrl={avatar.state.imageUrl} label='' size={emblem.tier?36:44} {...emblem}/>:<AvatarPlaceholder size={44}/>):<PencilHeaderIcon name="menu" size={20}/>}{daily&&auth.authenticated&&<GiftTabDot locale={locale}/>}</Menu.Trigger><Menu.Portal><Menu.Positioner className={styles.positioner} sideOffset={8} align='end'><Menu.Popup className={styles.menu}>
  {daily&&<Menu.Item className={styles.menuItem} data-account-action='my' render={<Link href={`${myLink.href}?locale=${locale}` as Route}/>}><PencilHeaderIcon name={myLink.icon} size={20}/>{myLink.label}</Menu.Item>}
  {auth.authenticated&&<Menu.Item className={styles.menuIdentity} aria-label={profile.data?.profile.nickname ? `${profileLabel} · ${profile.data.profile.nickname}` : profileLabel} onClick={openProfile}>{identity}</Menu.Item>}
  {auth.authenticated&&switchOn&&<Menu.Item className={styles.menuItem} data-account-action='switch' onClick={()=>{if(trigger.current)rememberOverlayTrigger(trigger.current);setSwitchOpen(true);}}><PencilHeaderIcon name='switch' size={20}/>{switchCopy.switchAccount}</Menu.Item>}
  {auth.authenticated&&dukjilOn&&<Menu.Item className={styles.menuItem} data-earn='attendance' render={<Link href={`/my/wallet?view=attendance&locale=${locale}` as Route}/>}><PencilHeaderIcon name='points' size={20}/>{attendanceLabel}</Menu.Item>}
  {dukjilStatus==='off'&&canCheckIn&&<Menu.Item className={styles.menuItem} data-earn='attendance' render={<Link href={`/my/wallet?view=attendance&locale=${locale}` as Route}/>}><PencilHeaderIcon name='points' size={20}/>{walletCopy(locale).checkIn}</Menu.Item>}
  {links.map(({href,label,icon},i)=><Menu.Item key={href} className={`${styles.menuItem} ${href==='/settings'?styles.divided:''}`} render={<Link href={`${href}?locale=${locale}` as Route}/>}><PencilHeaderIcon name={icon} size={20}/>{label}</Menu.Item>)}
  <Menu.Item className={styles.menuItem} onClick={()=>{if(trigger.current)rememberOverlayTrigger(trigger.current);setLanguageOpen(true);}}><PencilHeaderIcon name="languages" size={20}/><span>{ko?'언어 설정':'Language'}</span><small>{APP_LOCALE_NATIVE_NAMES[locale]}</small></Menu.Item>
  <Menu.Item className={`${styles.menuItem} ${styles.divided}`} render={<Link href={`/pages/groups/apply?locale=${locale}`}/>}><PencilHeaderIcon name="groups" size={20}/>{groupsCopy(locale).apply}</Menu.Item>
  {auth.authenticated
   ?<Menu.Item className={`${styles.menuItem} ${styles.divided}`} data-account-action='logout' onClick={()=>{if(trigger.current)rememberOverlayTrigger(trigger.current);setLogoutOpen(true);}}><PencilHeaderIcon name="logout" size={20}/>{logoutCopy(locale).logout}</Menu.Item>
   :<Menu.Item className={`${styles.menuItem} ${styles.divided}`} data-account-action='login' render={<Link href={loginHref}/>}><PencilHeaderIcon name="login" size={20}/>{walletCopy(locale).login}</Menu.Item>}
  </Menu.Popup></Menu.Positioner></Menu.Portal></Menu.Root>
  </div>
  {auth.authenticated&&profileOwner===auth.ownerKey&&<ProfileConnectionPanel key={auth.ownerKey} locale={locale} identity={identity} onClose={()=>setProfileOwner(null)}/>}
  {switchOpen&&auth.authenticated&&<AccountSwitchDialog locale={locale} avatar={avatar.state.status==='ready'?<Avatar avatar={avatar.state.avatar} imageUrl={avatar.state.imageUrl} label='' size={48} {...emblem}/>:<AvatarPlaceholder size={48}/>} name={nickname??profileLabel} path={here} onClose={()=>setSwitchOpen(false)}/>}
  {logoutOpen&&auth.authenticated&&<LogoutConfirmDialog locale={locale} onClose={()=>setLogoutOpen(false)}/>}
  {languageOpen&&<GroupLanguageDialog locale={locale} href={languageHref} onClose={()=>setLanguageOpen(false)}/>}
 </>;
}

/** The header's point balance: coin and number, every width. Pressing it opens the 덕질 tab (tab 1 item 1). Signed out there is no balance and no slot. */
export function GroupHeaderPoints({locale}:{locale:AppLocale}){
 const auth=useGroupRequest(),wallet=useGroupResource(auth.authenticated?'/api/me/wallet':null,parse);
 const refreshWallet=wallet.retry;
 useEffect(()=>{const refresh=()=>refreshWallet();window.addEventListener(GROUP_WALLET_CHANGED_EVENT,refresh);return()=>window.removeEventListener(GROUP_WALLET_CHANGED_EVENT,refresh);},[refreshWallet]);
 const pathname=usePathname()||'/',query=useSearchParams()?.toString();
 if(!auth.authenticated)return null;
 const w=walletCopy(locale);
 // An expired session answers 401/403 while the browser still holds a user: the slot turns into the way back in, not an endless dash.
 if(wallet.failure&&(wallet.failure.status===401||wallet.failure.status===403))return <Link className={styles.points} data-points='signin' href={fanLoginHref(locale,`${pathname}${query?`?${query}`:''}`) as Route}><strong>{w.login}</strong></Link>;
 if(wallet.error&&wallet.data===undefined)return <FanAction variant='text' className={`${styles.points} ${styles.pointsRetry}`} onClick={wallet.retry} ariaLabel={`${w.points} · ${w.retry}`} leadingIcon={<img src={POINT_COIN_SRC} width={20} height={20} alt=""/>}><RotateCw size={16} aria-hidden="true"/></FanAction>;
 return <Link className={styles.points} href={`/benefits?locale=${locale}`} aria-label={`${walletCopy(locale).points} ${wallet.data?.points??'—'}`}><img src={POINT_COIN_SRC} width={20} height={20} alt="" aria-hidden="true"/><strong>{wallet.data?.points.toLocaleString(locale)??'—'}</strong></Link>;
}
