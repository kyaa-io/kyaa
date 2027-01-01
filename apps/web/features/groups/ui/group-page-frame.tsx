"use client";
import { FanPageOperatorLink } from "@/components/operator/operator-entry-links";
import { usesFanPageNavigation } from "./fan-page-navigation";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LockKeyhole } from "lucide-react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { subscribeFanActivityUpdates } from "@/components/fan-ui/fan-activity-updates";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanPageHeader, FanPageHeaderSkeleton } from "@/components/fan-ui/fan-page-header";
import { FanTabs, type FanTabItem } from "@/components/fan-ui/fan-tabs";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { TranslationControl, useAutomaticTranslation } from "@/features/content-safety/ui/use-automatic-translation";
import fanpageStyles from "@/features/fanpage/ui/fanpage.module.css";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import type { PublishedCelebrity } from "@/server/content/content-domain";
import type { GroupDetail } from "../domain/contracts";
import type { CreatorFirstLikeSeed } from "../domain/creator-first-visit";
import { groupsCopy, pageUnavailable } from "./copy";
import { CreatorFanGrade, CreatorFanGradePlaceholder } from "./creator-fan-grade";
import { GroupArtistBadge } from "./group-artist-badge";
import { GroupPageMenu } from "./group-page-menu";
import { GroupPageProvider, useGroupPage } from "./group-page-context";
import { GroupPresence } from "./group-presence";
import { CreatorEntryToast } from "./creator-entry-toast";
import { pageHeadCopy } from "./page-head-copy";
import { ReactionAction } from "@/features/reaction/ui/reaction-action";
import { GroupShell } from "./group-shell";
import { creatorPageFigma } from "./creator-page-figma";
import { groupTabItems } from "./group-tab-links";
import { useChatUnread } from "./use-chat-unread";
import { useHasBrandShop } from "@/features/commerce/ui/use-brand-shop";
import { fanCommunitySchema } from "@/features/fanpage/domain/fan-community";
import { useCommunityResource } from "@/features/fanpage/ui/use-community-resource";

const parseFans = (value: unknown) => fanCommunitySchema.parse(value);
import { shopCopy } from "@/features/commerce/ui/shop-copy";
import { proofTab } from "./home-copy";
import { isKpexSlug } from "@/features/kpex/domain";
import { kpexCopy, kpexLocale } from "@/features/kpex/copy";
import { ProofTabLabel } from "./proof-tab-label";
import { SourceStatePanel } from "./source-state-panel";
import styles from "./groups.module.css";

function useTabs(): FanTabItem[] {
  const g = useGroupPage();
  const hideMembers = g.routeSlug !== null && g.error;
  const fanNavigation = usesFanPageNavigation(g.kind, g.routeSlug ?? g.page?.slug);
  const items = groupTabItems(g.locale, !hideMembers && !fanNavigation, fanNavigation);
  if (g.routeSlug !== null) items.splice(2, 0, { key: "proofs", label: fanNavigation ? <ProofTabLabel label={proofTab[g.locale]} locale={g.locale} /> : g.locale === "ko" ? "인증" : "Proofs" });
  // 공식몰을 미러링하는 팬페이지만 '상품' 탭을 맨 끝에 둔다(FLENO-SHOP-MIRROR-1218). 서버가 읽은 상품이 있을 때만 그린다.
  const shop = useHasBrandShop(g.routeSlug);
  if (shop) items.push({ key: "shop", label: shopCopy(g.locale).tab });
  // 채팅방 탭 이름 옆에 안 읽은 메시지 수. 채팅방을 보고 있는 동안에는 묻지 않는다.
  const unread = useChatUnread(fanNavigation && g.activeTab !== "rooms" ? g.page?.id ?? null : null);
  // KPEX has no chat rooms or fan-proof quiz: its tabs are Home, Board and Calendar (Figma 28:285).
  const shown = isKpexSlug(g.routeSlug) ? items.filter((item) => ["home", "board", "calendar"].includes(item.key)) : items;
  return shown.map((item) => ({ ...item, figmaNode: g.kind === "fan" ? creatorPageFigma.tabs[item.key] : undefined, ...(item.key === "rooms" && unread ? { count: unread } : {}), href: g.hrefFor(item.key), onSelect: () => g.selectTab(item.key), onPreload: () => g.preloadTab(item.key) }));
}

/** 머리·접속 띠·탭. 레이아웃 안에서 한 번만 마운트되어 탭을 바꿔도 같은 노드로 남는다. */
export function GroupPageHead() {
  const live = useGroupPage();
  const key = `${live.ownerKey}:${live.locale}:${live.routePageId ?? live.routeSlug}`;
  const failed = live.error || live.celebrityFailed;
  // Keep only header presentation after a failed re-read, scoped to this viewer and address.
  // Never restore stale membership or actions to the page body.
  const [lastHead, setLastHead] = useState({ key, page: live.page, celebrity: live.celebrity, kind: live.kind, star: live.star });
  if (lastHead.key !== key || !failed && (lastHead.page !== live.page || lastHead.celebrity !== live.celebrity)) {
    setLastHead({ key, page: live.page, celebrity: live.celebrity, kind: live.kind, star: live.star });
  }
  const retained = failed && lastHead.key === key ? lastHead : undefined;
  const g = { ...live, page: live.page ?? retained?.page, celebrity: live.celebrity ?? retained?.celebrity, kind: live.kind ?? retained?.kind,
    star: live.star ?? (retained?.star ? { ...retained.star, href: undefined, onClick: undefined } : undefined) };
  const t = groupsCopy(g.locale);
  // '좋아요 남기기'가 성공하면 서버 값으로 '팬 N'을 다시 읽는다(가짜 +1 없음). 돌아왔을 때의 다시 읽기는 기존 규칙을 따른다.
  const auth = useByUsAuth();
  const { refresh } = live;
  useEffect(() => auth.ready && auth.authenticated ? subscribeFanActivityUpdates(auth.user?.id, (reason) => { if (reason === "mutation") refresh(); }, "reactions") : undefined, [auth.ready, auth.authenticated, auth.user?.id, refresh]);
  const items = useTabs();
  const name = g.celebrity?.name ?? g.page?.name;
  // 소개 번역은 원문과 따로 보이고 원문 보기가 있다(F11). 훅은 머리 골격으로 일찍 돌아가기 전에 부른다.
  const summaryText = g.celebrity?.summary ?? "";
  const summaryTexts = useMemo(() => [summaryText], [summaryText]);
  const { observeElement, ...summaryTranslation } = useAutomaticTranslation({ texts: summaryTexts, locale: g.locale, enabled: Boolean(g.celebrity) });
  const tabs = name ? <FanTabs id={g.celebrity ? "celebrity-content" : undefined} label={name} current={g.activeTab} items={items} /> : <FanTabs label={t.groups} current={g.activeTab} items={items} />;
  // 팬페이지의 '팬 N'은 홈 랭킹 크리에이터 누적 하트와 같은 값(좋아요 남긴 사람 수). 그 밖의 페이지는 가입자 수.
  // 모임 기록이 없는 크리에이터 페이지(kyaa wave 브랜드 홈: groups/resolve 가 GROUPS_NOT_FOUND)는 '팬 N'을 그 페이지 좋아요 수(같은 뜻)로 읽는다. 없으면 로딩 자리가 끝나지 않았다.
  const noPage = !g.loading && !g.page && Boolean(g.celebrity);
  const pageFans = useCommunityResource(noPage && g.celebrity ? `/api/celebrities/${encodeURIComponent(g.celebrity.slug)}/fans?locale=${toContentLocale(g.locale)}` : null, parseFans);
  // 그 좋아요 수를 읽지 못하면 팬 수 칸을 비운다(null). 실패가 뼈대로 남지 않게 한다.
  const pageFansCount = pageFans.state.status === "ready" ? pageFans.state.data.likeCount : pageFans.state.status === "error" ? null : undefined;
  const memberCount = g.page?.kind === "fan" && g.page.likeCount !== undefined ? g.page.likeCount : g.page?.memberCount ?? (noPage ? pageFansCount : undefined);
  const fanNavigation = usesFanPageNavigation(g.kind, g.routeSlug ?? g.page?.slug);
  const stats = <GroupPresence linkMembers={fanNavigation} pageId={g.loading ? null : g.page?.id ?? null} locale={g.locale} member={Boolean(g.membership)} memberCount={memberCount} challengeSlug={g.kind === "fan" ? g.celebrity?.slug : undefined} noPage={noPage} />;
  const waitingForCreator = g.page?.kind === "fan" && !g.celebrity;
  if (!name || !g.kind || waitingForCreator) return <FanPageHeaderSkeleton stats={stats} tabs={tabs} />;
  // 팬이 신청해 연 크리에이터 페이지(Unverified): kyaa official 표시 대신 '팬이 만든 페이지(비공식)'.
  const unverified = Boolean(g.page?.unverified || g.celebrity?.unverified);
  // KPEX keeps its official label and has no verification quiz.
  const kpex = isKpexSlug(g.celebrity?.slug);
  const summary = g.celebrity ? <span ref={observeElement} lang={summaryTranslation.showing ? g.locale : undefined}>{summaryTranslation.texts[0]}</span> : g.page?.description;
  return <>{g.kind === "fan" ? <CreatorEntryToast /> : null}<FanPageHeader
    frameId={g.routePageId ?? g.routeSlug ?? g.page?.id}
    image={g.celebrity ? { src: g.celebrity.image.url, slug: g.kind === "fan" ? g.celebrity.slug : undefined, alt: "" } : { src: g.page?.imageUrl, alt: "" }}
    name={name}
    kind={g.kind}
    locale={g.locale}
    fanLayout={fanNavigation}
    description={summary}
    descriptionLabels={pageHeadCopy(g.locale)}
    descriptionAction={g.celebrity ? <TranslationControl locale={g.locale} translation={summaryTranslation} /> : undefined}
    star={kpex || g.kind === "fan" && g.celebrity && g.authenticated && g.star?.state === "filled" ? undefined : g.star && g.kind === "fan" ? { ...g.star, figmaNode: creatorPageFigma.proofStar } : g.star}
    officialLabel={kpex ? kpexCopy[kpexLocale(g.locale)].official : undefined}
    badge={<GroupArtistBadge locale={g.locale} />}
    verified={g.kind !== "hobby" && Boolean(g.page?.celebrityId ?? g.celebrity) && !unverified && !g.page?.noOfficialMark}
    unofficial={g.kind === "fan" && unverified}
    links={[...(g.celebrity?.websiteUrl && (kpex || g.celebrity.roles.includes("brand")) ? [{ kind: "website", href: g.celebrity.websiteUrl }] : []), ...(g.celebrity?.socialLinks.map((social) => ({ kind: social.platform, href: social.url })) ?? []), ...(g.page?.externalLinks ?? []).map((room) => ({ kind: room.kind, href: room.url }))]}
    grade={g.kind === "fan" && g.celebrity ? g.authenticated ? <CreatorFanGrade slug={g.celebrity.slug} locale={g.locale} resource={g.summary} /> : g.signedInHint && !g.ready ? <CreatorFanGradePlaceholder /> : undefined : undefined}
    // 페이지 좋아요(옛 히어로의 '좋아요 남기기'): 누르면 이 페이지의 좋아요 수가 오르고 홈 크리에이터 랭킹(좋아요 순)에 반영된다.
    utility={g.kind === "fan" && g.celebrity ? <>{g.firstLike === "yes" ? null : <ReactionAction slug={g.celebrity.slug} locale={g.locale} variant="header" yieldsToFirstLike={g.firstLike === "pending"} figmaNode={creatorPageFigma.likeChip} showRewardDialog={g.celebrity.slug !== "gggi"} />}<FanPageOperatorLink slug={g.celebrity.slug} locale={g.locale} /></> : undefined}
    menu={g.detail?.membership ? <GroupPageMenu key={g.ownerKey} detail={g.detail} locale={g.locale} refresh={g.refresh} /> : g.reserveMenu ? <span aria-hidden="true" /> : undefined}
    stats={stats}
    tabs={tabs}
  /></>;
}

/** 가입 질문 폼과 가입 실패. 누른 결과로 열릴 때만 그 자리로 스크롤한다(S7). */
export function GroupPageJoin() {
  const g = useGroupPage();
  const t = groupsCopy(g.locale);
  const form = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!g.joinFormOpen) return;
    form.current?.scrollIntoView({ block: "center", behavior: "smooth" });
    form.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus({ preventScroll: true });
  }, [g.joinFormOpen]);
  return <>
    {g.actionFailed && <SourceStatePanel sourceId={g.joinFailed ? "LAbTd" : undefined} title={g.locale === "ko" && g.joinFailed ? "가입하지 못했어요" : t.error} description={t.error} role="alert" actions={g.joinFailed ? [{ label: t.retry, onClick: g.submitJoin, disabled: g.joinPending, variant: "primary" }] : []} />}
    {g.joinFormOpen && <section ref={form} className={styles.panel}><h2>{t.join}</h2><form className={styles.form} onSubmit={(event) => { event.preventDefault(); g.submitJoin(); }}><label className={styles.field}>{g.page?.question}<textarea className={`${styles.textarea} ${styles.joinAnswer}`} value={g.joinAnswer} onChange={(event) => g.setJoinAnswer(event.target.value)} maxLength={2000} required disabled={g.joinPending} /></label><div className={styles.actions}><FanAction onClick={g.closeJoinForm}>{t.cancel}</FanAction><FanAction type="submit" disabled={g.joinPending}>{t.join}</FanAction></div></form></section>}
  </>;
}

function GroupPageBody({ children }: { children: ReactNode }) {
  const g = useGroupPage();
  const t = groupsCopy(g.locale);
  let panel: ReactNode = <><GroupPageJoin />{children}</>;
  if (g.routePageId && g.error) panel = <div className={styles.status} role="alert">{g.failure && [403, 404].includes(g.failure.status) ? <><LockKeyhole size={32} aria-hidden="true" /><FanHeading>{pageUnavailable[g.locale]}</FanHeading><FanAction href={`/pages/groups?locale=${g.locale}`}>{t.explore}</FanAction></> : <><p>{t.error}</p><FanAction onClick={g.refresh}>{t.retry}</FanAction></>}</div>;
  else if (g.routePageId && g.page?.kind === "fan" && g.celebrityFailed) panel = <div className={styles.status} role="alert"><p>{t.error}</p><FanAction onClick={g.retryCelebrity}>{t.retry}</FanAction></div>;
  return <><GroupPageHead />{panel}</>;
}

/** `/pages/groups/{id}`의 레이아웃. 라우트 그룹 안이라 쿼리가 바뀌어도 다시 그려지지 않는다. */
export function GroupPageFrame({ pageId, locale, initialTab, initialDetail, reserveMenu, firstLikeSeed, publicPostsEmpty, artistTag, celebrity, celebrityLocale, children }: { pageId: string; locale?: AppLocale; initialTab?: string; initialDetail?: GroupDetail; reserveMenu?: boolean; firstLikeSeed?: CreatorFirstLikeSeed; publicPostsEmpty?: boolean; artistTag?: boolean; celebrity?: PublishedCelebrity; celebrityLocale?: string; children: ReactNode }) {
  return <GroupPageProvider pageId={pageId} locale={locale} initialTab={initialTab} initialDetail={initialDetail} reserveMenu={reserveMenu} firstLikeSeed={firstLikeSeed} publicPostsEmpty={publicPostsEmpty} artistTag={artistTag} celebrity={celebrity} celebrityLocale={celebrityLocale}><GroupFrameShell locale={locale}>{children}</GroupFrameShell></GroupPageProvider>;
}
function GroupFrameShell({ locale, children }: { locale?: AppLocale; children: ReactNode }) {
  const g = useGroupPage();
  return <GroupShell locale={locale ?? g.locale} fanpage={Boolean(g.celebrity)}><GroupPageBody>{children}</GroupPageBody></GroupShell>;
}

/** `/{slug}`의 레이아웃. 서버가 읽은 크리에이터로 머리를 바로 그린다. */
export function CreatorPageFrame({ slug, celebrity, celebrityLocale, locale, initialTab, initialDetail, reserveMenu, firstLikeSeed, publicPostsEmpty, artistTag, children }: { slug: string; celebrity: PublishedCelebrity; celebrityLocale?: string; locale?: AppLocale; initialTab?: string; initialDetail?: GroupDetail; reserveMenu?: boolean; firstLikeSeed?: CreatorFirstLikeSeed; publicPostsEmpty?: boolean; artistTag?: boolean; children: ReactNode }) {
  return <GroupPageProvider slug={slug} celebrity={celebrity} celebrityLocale={celebrityLocale} locale={locale} initialTab={initialTab} initialDetail={initialDetail} reserveMenu={reserveMenu} firstLikeSeed={firstLikeSeed} publicPostsEmpty={publicPostsEmpty} artistTag={artistTag}><CreatorFrameShell>{children}</CreatorFrameShell></GroupPageProvider>;
}
function CreatorFrameShell({ children }: { children: ReactNode }) {
  const g = useGroupPage();
  const brand = g.celebrity?.roles.includes("brand");
  return <FanAppFrame locale={g.locale} groupsEnabled currentPath="/pages/groups" mainId="celebrity-detail-main">
    <FanContentContainer as="main" id="celebrity-detail-main" className={`${fanpageStyles.page} ${brand ? styles.page : styles.creatorPage}`} tabIndex={-1} data-figma-node={brand ? undefined : creatorPageFigma.body}><GroupPageBody>{children}</GroupPageBody></FanContentContainer>
  </FanAppFrame>;
}
