"use client";
import { useGoodsMenu } from "@/features/groups/goods-menu";
import { HeaderDmLink } from "@/features/group-social/header-dm-link";
import { GiftTabDot } from "@/features/gifts/ui/gift-tab-dot";
import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import type { AppLocale } from "@/i18n/locales";
import { messages as localizedMessages } from "@/i18n/catalogs/components__fan-shell__fan-app-shell";
import { messages as footerMessages } from "@/i18n/catalogs/components__fan-shell__fan-site-footer";
import { translate } from "@/i18n/messages";
import { creatorSlugFromHomePath } from "@/features/creator/domain/creator-navigation";
import { useGroupsRelease } from "@/features/groups/ui/groups-release";
import { useChemiRelease } from "@/features/chemi/ui/chemi-release";
import { useDailyRelease } from "@/features/daily/ui/daily-release";
import { GroupHeaderAccount } from "@/features/groups/ui/group-header-account";
import { FanHeaderStatus } from "./fan-header-status";
import { useGroupRequest } from "@/features/groups/ui/use-group-resource";
import { HeaderNotificationLink } from "@/features/notification/ui/header-notification-link";
import { groupsCopy } from "@/features/groups/ui/copy";
import { walletCopy } from "@/features/group-wallet/ui/copy";
import { fanLoginHref } from "@/components/login-href";
import { communityCopy } from "@/i18n/catalogs/features__community";


import { useContext, useEffect, useState, type MouseEventHandler, type ReactNode } from "react";
import type { Route } from "next";
import Link from "../fan-ui/hover-prefetch-link";
import { Gift, Bell, BookOpen, Heart, Home, Sparkles, Camera, UsersRound } from "lucide-react";
import { usePathname, useSearchParams } from "next/navigation";

import { PencilHeaderIcon } from "./pencil-header-icon";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeader } from "./fan-header";
import dynamic from "next/dynamic";
import { FanLanguageButton } from "@/components/fan-ui/fan-language-button";
import {
  FanBottomNavigation,
  FanPrimaryNavigation,
  type FanNavigationItem,
} from "./fan-navigation";
import { FanSiteFooter } from "./fan-site-footer";
import styles from "./fan-app-shell.module.css";

// The list-style language control is drawn only while groups are off, and brings the list library with it, so the usual header does not load it.
const FanLanguageList = dynamic(() => import("./fan-language-switch").then(module => module.FanLanguageSwitch));
import { createPortal } from "react-dom";
import { FanHeaderActionContext, FanLayoutContext } from "./fan-layout-context";

export type FanLocale = AppLocale;
/** 사용자 결정(11/24 MENU-LANG-1124·11/25): 메뉴 이름은 모든 언어에서 HOME·모임·케미·굿즈·MY 그대로 쓴다. 언어마다 번역하지 않는다. */
// hangul-ok: 메뉴 이름은 모든 언어에서 한국어 낱말로 고정한다(사용자 결정 MENU-LANG-1124)
export const fixedMenuLabel = { community: "모임", daily: "일상", chemi: "케미", stan: "덕질", goods: "굿즈" } as const;
export type FanSection = "home" | "community" | "daily" | "chemi" | "favorites" | "my";

function useBrowserHash(pathname: string, query: string) {
  const [hash, setHash] = useState("");

  useEffect(() => {
    const updateHash = () => setHash(window.location.hash);
    updateHash();
    window.addEventListener("hashchange", updateHash);
    return () => window.removeEventListener("hashchange", updateHash);
  }, [pathname, query]);

  return hash;
}

export function localeSwitchHref(
  pathname: string,
  search: string,
  locale: FanLocale,
  hash = "",
): Route {
  const nextSearch = new URLSearchParams(search);
  nextSearch.set("locale", locale);
  const query = nextSearch.toString();
  const normalizedHash = hash && !hash.startsWith("#") ? `#${hash}` : hash;
  return `${pathname}${query ? `?${query}` : ""}${normalizedHash}` as Route;
}

export function activeFanSection(pathname: string): FanSection {
  if (pathname === "/pages/groups" || pathname.startsWith("/pages/groups/")) return "favorites";
  if (pathname === "/chemi" || pathname.startsWith("/chemi/")) return "chemi";
  if (pathname === "/daily") return "daily";
  if (pathname === "/community" || pathname.startsWith("/community/")) return "community";
  if (pathname === "/live" || pathname.startsWith("/live/") || pathname === "/celebrities" || pathname === "/bias" || pathname.startsWith("/bias/") || pathname.startsWith("/c/") || creatorSlugFromHomePath(pathname) !== null || pathname.startsWith(`/${WAVE_FANPAGE_SLUG}/programs/`)) return "favorites";
  if (
    pathname === "/my" || pathname.startsWith("/my/") ||
    pathname.startsWith("/passports") ||
    pathname.startsWith("/stamps") ||
    pathname.startsWith("/benefits") ||
    pathname.startsWith("/notifications") ||
    pathname.startsWith("/settings")
  ) return "my";
  return "home";
}

export function fanNavigationItems(
  locale: FanLocale,
  pathname: string,
  groupsEnabled = false,
  chemiEnabled = false,
  goodsMenu = false,
  dailyEnabled = false,
): readonly FanNavigationItem[] {
  const base = baseNavigationItems(locale, pathname, groupsEnabled, goodsMenu);
  // 일상 takes the MY slot (HOME · 모임 · 일상 · 케미 · 굿즈); MY is then the first line of the profile menu.
  const items = groupsEnabled && dailyEnabled ? withDaily(base, locale, pathname) : base;
  if (!chemiEnabled) return items;
  // 케미 sits right after the community tab (HOME · 모임 · 케미 · 덕질 · MY).
  const chemi: FanNavigationItem = { id: "chemi", href: `/chemi?locale=${locale}` as Route, label: fixedMenuLabel.chemi, icon: groupsEnabled ? <PencilHeaderIcon name="chemi" /> : undefined, isCurrent: activeFanSection(pathname) === "chemi" };
  const at = Math.max(items.findIndex((item) => item.id === "community"), items.findIndex((item) => item.id === "daily")) + 1;
  return [...items.slice(0, at), chemi, ...items.slice(at)];
}

function withDaily(items: readonly FanNavigationItem[], locale: FanLocale, pathname: string): readonly FanNavigationItem[] {
  const daily: FanNavigationItem = { id: "daily", href: `/daily?locale=${locale}` as Route, label: fixedMenuLabel.daily, icon: <Camera aria-hidden="true" />, isCurrent: activeFanSection(pathname) === "daily" };
  const rest = items.filter((item) => item.id !== "my"), at = rest.findIndex((item) => item.id === "community") + 1;
  return [...rest.slice(0, at), daily, ...rest.slice(at)];
}

function baseNavigationItems(locale: FanLocale, pathname: string, groupsEnabled: boolean, goodsMenu: boolean): readonly FanNavigationItem[] {
  const current = activeFanSection(pathname);
  const query = `?locale=${locale}`;
  const globalBenefits = pathname === '/benefits' || pathname.startsWith('/benefits/') || pathname === '/my/capsules' || pathname.startsWith('/my/capsules/');
  // 전체 랭킹은 덕질 탭과 안내에서 들어온다.
  const rankings = pathname === '/rankings' || pathname.startsWith('/rankings/');
  if(groupsEnabled)return [
    {id:"home",href:`/${query}` as Route,label:"HOME",icon:<PencilHeaderIcon name="home"/>,isCurrent:(current==="home"&&!rankings)||(goodsMenu&&rankings)},
    {id:"community",href:`/pages/groups${query}` as Route,label:fixedMenuLabel.community,icon:<PencilHeaderIcon name="groups"/>,isCurrent:pathname.startsWith('/pages/groups')||current==='community'},
    {id:"favorites",href:`/benefits${query}` as Route,label:goodsMenu?fixedMenuLabel.goods:fixedMenuLabel.stan,icon:goodsMenu?<Gift aria-hidden="true"/>:<PencilHeaderIcon name="favorites"/>,isCurrent:globalBenefits||(!goodsMenu&&rankings)},
    {id:"my",href:`/my${query}` as Route,label:"MY",icon:<PencilHeaderIcon name="my"/>,isCurrent:current==='my'&&!globalBenefits},
  ];
  return [
    { id: "home", href: `/${query}` as Route, label: "HOME", isCurrent: current === "home" },
    { id: "community", href: `/pages/groups${query}` as Route, label: communityCopy(locale).title, isCurrent: current === "community" },
    {
      id: "favorites",
      href: `${groupsEnabled ? "/pages/groups" : "/celebrities"}${query}` as Route,
      label: groupsEnabled ? groupsCopy(locale).groups : locale === "ko" ? "최애" : translate(locale, localizedMessages.m0f4f77a0db44, "FAVORITES"),
      isCurrent: current === "favorites",
    },
    { id: "my", href: `/my${query}` as Route, label: "MY", isCurrent: current === "my" },
  ];
}

/** A post opened from 일상 keeps that tab current. */
function sectionPath(pathname: string, query: string, dailyEnabled: boolean) {
  return dailyEnabled && pathname.startsWith("/c/") && new URLSearchParams(query).get("returnTo")?.startsWith("/daily") ? "/daily" : pathname;
}

/** The MY tab carries the new-gift dot, in the header and in the bottom bar. Only where the header already reads the shared summary (the groups shell), so the dot adds no request. */
function withGiftDot(items: readonly FanNavigationItem[], locale: FanLocale, groupsEnabled: boolean): readonly FanNavigationItem[] {
  return groupsEnabled ? items.map((item) => item.id === "my" ? { ...item, badge: <GiftTabDot locale={locale} /> } : item) : items;
}

const icons: Record<FanSection, ReactNode> = {
  home: <Home aria-hidden="true" />,
  community: <UsersRound aria-hidden="true" />,
  daily: <Camera aria-hidden="true" />,
  chemi: <Sparkles aria-hidden="true" />,
  favorites: <Heart aria-hidden="true" />,
  my: <BookOpen aria-hidden="true" />,
};

function mobileLabel(section: FanSection, locale: FanLocale, groupsEnabled = false) {
  if (section === "home") return locale === "ko" ? "홈" : translate(locale, localizedMessages.m8082d5c40271, "Home");
  if (section === "community") return communityCopy(locale).title;
  if (section === "chemi") return fixedMenuLabel.chemi;
  if (section === "daily") return fixedMenuLabel.daily;
  if (section === "favorites") return groupsEnabled ? groupsCopy(locale).groups : locale === "ko" ? "최애" : translate(locale, localizedMessages.m7a1e6f7131e7, "Favorites");
  return "MY";
}

export function GroupHeaderActions({ locale, languageHref, notificationsLabel, actions, actionsAreIdentity }: {
  locale: FanLocale; languageHref: string; notificationsLabel: string; actions?: ReactNode; actionsAreIdentity?: boolean;
}) {
  const owner = useGroupRequest().ownerKey, guest = owner.startsWith("guest:");
  const pathname = usePathname() || "/", query = useSearchParams()?.toString();
  // Hold the status slot empty until the session’s owner is known.
  const status = owner.startsWith("pending:") ? <span className={styles.statusPending} data-header-status-pending="" aria-hidden="true" />
    : guest ? <FanAction variant="text" size="sm" className={styles.guestLogin} href={fanLoginHref(locale, `${pathname}${query ? `?${query}` : ""}`)}>{walletCopy(locale).login}</FanAction>
    : <FanHeaderStatus locale={locale} />;
  return <>
    {status}
    <span className={styles.headerLanguage} data-signed-in={guest || pathname === "/" ? undefined : ""}><FanLanguageButton locale={locale} href={languageHref} compact /></span>
    <HeaderNotificationLink locale={locale} label={notificationsLabel} className={`${styles.utilityLink} ${styles.desktopUtility}`} />
    <HeaderDmLink locale={locale} className={`${styles.utilityLink} ${styles.desktopUtility}`} />
    <GroupHeaderAccount locale={locale} actions={actions} actionsAreIdentity={actionsAreIdentity} languageHref={languageHref} />
  </>;
}

export function FanAppHeader({
  locale,
  actions,
  actionsAreIdentity,
  currentPath,
  groupsEnabled: explicitGroupsEnabled,
  chemiEnabled: explicitChemiEnabled,
}: {
  locale: FanLocale;
  actions?: ReactNode;
  actionsAreIdentity?: boolean;
  currentPath?: string;
  groupsEnabled?: boolean;
  chemiEnabled?: boolean;
}) {
  const persistent = useContext(FanLayoutContext);
  const released = useGroupsRelease();
  const groupsEnabled = explicitGroupsEnabled ?? released;
  const chemiReleased = useChemiRelease();
  const chemiEnabled = explicitChemiEnabled ?? chemiReleased;
  const goodsMenu = useGoodsMenu(), dailyEnabled = useDailyRelease();
  const browserPathname = usePathname() || currentPath || "/";
  const query = useSearchParams()?.toString() ?? "";
  const browserHash = useBrowserHash(browserPathname, query);
  const pathname = currentPath ?? browserPathname;
  const items = withGiftDot(fanNavigationItems(locale, sectionPath(pathname, query, dailyEnabled), groupsEnabled, chemiEnabled, goodsMenu, dailyEnabled), locale, groupsEnabled);
  const notificationsLabel = locale === "ko" ? "알림" : translate(locale, footerMessages.m2c4e2b786e56, "Notifications");
  const nextLocale = locale === "ko" ? "en" : "ko";
  const languageHref = localeSwitchHref(
    browserPathname,
    query,
    nextLocale,
    browserHash,
  );

  if (persistent) return null;
  return (
    <FanHeader
      className={[styles.header, groupsEnabled ? styles.groupsNavigation : ""].filter(Boolean).join(" ")}
      innerClassName={styles.headerInner}
      brandClassName={styles.brand}
      brandHref={`/?locale=${locale}` as Route}
      brandAriaLabel={locale === "ko" ? "kyaa 홈" : translate(locale, localizedMessages.m84a200a175f6, "kyaa home")}
      figmaNode={activeFanSection(sectionPath(pathname, query, dailyEnabled)) === "daily" ? "85:179 85:1084 132:3042 132:3427 132:4191 132:4578 132:6093 132:6180" : creatorSlugFromHomePath(browserPathname) !== null ? "65:941 65:979 65:1288 65:1326 65:1639 65:1685" : undefined}
    >
      <FanPrimaryNavigation
        activeItemClassName={styles.activeNav}
        ariaLabel={locale === "ko" ? "주요 메뉴" : translate(locale, localizedMessages.m5cfebe367665, "Primary navigation")}
        className={styles.desktopNav}
        itemClassName={styles.desktopNavItem}
        items={items}
      />
      <div className={styles.actions}>
        {groupsEnabled?<GroupHeaderActions locale={locale} languageHref={languageHref} notificationsLabel={notificationsLabel} actions={actions} actionsAreIdentity={actionsAreIdentity}/>:<>{actions}{pathname!=="/notifications"&&<Link className={styles.utilityLink} href={`/notifications?locale=${locale}` as Route} aria-label={notificationsLabel} title={notificationsLabel}><Bell aria-hidden="true"/></Link>}<FanLanguageList locale={locale} href={languageHref}/></>}
      </div>
    </FanHeader>
  );
}

export { FanContentContainer } from "./fan-content-container";

export function FanAppBottomNavigation({ locale, currentPath, groupsEnabled: explicitGroupsEnabled, chemiEnabled: explicitChemiEnabled }: { locale: FanLocale; currentPath?: string; groupsEnabled?: boolean; chemiEnabled?: boolean }) {
  const persistent = useContext(FanLayoutContext);
  const released = useGroupsRelease();
  const groupsEnabled = explicitGroupsEnabled ?? released;
  const chemiReleased = useChemiRelease();
  const chemiEnabled = explicitChemiEnabled ?? chemiReleased;
  const goodsMenu = useGoodsMenu(), dailyEnabled = useDailyRelease();
  const browserPathname = usePathname() || "/";
  const query = useSearchParams()?.toString() ?? "";
  const pathname = sectionPath(currentPath ?? browserPathname, query, dailyEnabled);
  const items = withGiftDot(fanNavigationItems(locale, pathname, groupsEnabled, chemiEnabled, goodsMenu, dailyEnabled), locale, groupsEnabled).map((item) => ({
    ...item,
    icon: item.icon ?? icons[item.id as FanSection],
    label: <span>{groupsEnabled ? item.label : mobileLabel(item.id as FanSection, locale, groupsEnabled)}</span>,
  }));
  if (persistent) return null;
  return (
    <FanBottomNavigation
      activeItemClassName={styles.activeBottomItem}
      ariaLabel={locale === "ko" ? "모바일 주요 메뉴" : translate(locale, localizedMessages.ma253a156003b, "Mobile primary navigation")}
      className={[styles.bottomNavigation, groupsEnabled ? styles.groupsNavigation : ""].filter(Boolean).join(" ")}
      itemClassName={styles.bottomNavigationItem}
      items={items}
      figmaNode={activeFanSection(pathname) === "daily" ? "85:279 132:3063 132:4212 132:6114" : creatorSlugFromHomePath(browserPathname) !== null ? "65:960 65:1307 65:1666" : undefined}
    />
  );
}

export function FanSkipLink({ locale, mainId, onClick }: { locale: FanLocale; mainId: string; onClick?: MouseEventHandler<HTMLAnchorElement> }) {
  return (
    <a className={styles.skipLink} href={`#${mainId}`} onClick={onClick}>
      {locale === "ko" ? "본문으로 바로가기" : translate(locale, localizedMessages.ma938d26ac3b9, "Skip to content")}
    </a>
  );
}

export function FanAppFrame({
  locale,
  children,
  actions,
  actionsAreIdentity,
  className,
  mainId,
  currentPath,
  groupsEnabled,
  chemiEnabled,
}: {
  locale: FanLocale;
  children: ReactNode;
  actions?: ReactNode;
  actionsAreIdentity?: boolean;
  className?: string;
  mainId?: string;
  currentPath?: string;
  groupsEnabled?: boolean;
  chemiEnabled?: boolean;
}) {
  const persistent = useContext(FanLayoutContext);
  const actionContainer = useContext(FanHeaderActionContext);
  const released = useGroupsRelease();
  const resolvedGroupsEnabled = groupsEnabled ?? released;
  return (
    <div
      className={[styles.frame, persistent ? styles.routeFrame : "", resolvedGroupsEnabled ? styles.groupsNavigation : "", className].filter(Boolean).join(" ")}
      data-fan-surface
      lang={locale}
    >
      {!persistent && mainId ? (
        <a className={styles.skipLink} href={`#${mainId}`}>
          {locale === "ko" ? "본문으로 바로가기" : translate(locale, localizedMessages.ma938d26ac3b9, "Skip to content")}
        </a>
      ) : null}
      {!persistent && <FanAppHeader locale={locale} actions={actions} actionsAreIdentity={actionsAreIdentity} currentPath={currentPath} groupsEnabled={resolvedGroupsEnabled} chemiEnabled={chemiEnabled} />}
      {persistent && actionContainer && actions ? createPortal(actions, actionContainer) : null}
      {children}
      <FanSiteFooter locale={locale} />
      {!persistent && <FanAppBottomNavigation locale={locale} currentPath={currentPath} groupsEnabled={resolvedGroupsEnabled} chemiEnabled={chemiEnabled} />}
    </div>
  );
}
