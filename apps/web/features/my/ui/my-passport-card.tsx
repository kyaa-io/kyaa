"use client";
import { TierGuideInfo } from "@/features/rewards/ui/tier-guide-info";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Image from "next/image";
import type { Route } from "next";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSectionLink } from "@/components/fan-ui/fan-section-link";
import { FanLoginScene } from "@/components/fan-ui/fan-login-scene";
import { FanCellGauge } from "@/components/fan-ui/fan-cell-gauge";
import { CreatorAvatar } from "@/components/fan-ui/creator-avatar";
import { FanSelectMenu } from "@/components/fan-ui/fan-select-menu";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ChevronLeft, ChevronRight } from "@/components/fan-ui/fan-icons";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import { FanText } from "@/components/fan-ui/fan-text";
import { communityStampLabel, communityStampThumb, type CommunityStamp } from "@/features/community-stamps/domain/community-stamps";
import { dukjilText } from "@/features/dukjil/ui/dukjil-copy";
import { DukjilProvider, useDukjil } from "@/features/dukjil/ui/dukjil-provider";
import { useGroupResource } from "@/features/groups/ui/use-group-resource";
import { passportRoadmapSchema, type PassportRoadmapSlot } from "@/features/passport/domain/dukjil-types";
import { levelLabel } from "@/features/passport/domain/passport-read-model";
import { GuestLoginAction } from "./guest-login";
import { PassportIdentityArtwork } from "@/features/passport/ui/passport-identity-artwork";
import { GuestMissionBook, SLOT, openingPage } from "@/features/passport/ui/passport-mission-book";
import { fanStageLabel, type FanStageProgress } from "@/features/rewards/domain/fan-stage";
import { fanStageNextText } from "@/features/rewards/ui/fan-stage-next";
import { fanTierBadgeSrc } from "@/features/rewards/ui/fan-tier-badge";
import type { AppLocale } from "@/i18n/locales";
import type { MySummary } from "../domain/my-summary";
import { myHomeText } from "./my-home-copy";
import paper from "@/components/fan-ui/passport-paper.module.css";
import styles from "./my-passport-card.module.css";

type Creator = MySummary["creators"][number];

const parseRoadmap = (value: unknown) => passportRoadmapSchema.parse(value);

/** 한 최애의 미션북 1쪽. 정책이 켜져 있을 때만 읽는다.
 * withStamps: 같은 화면에 누적 스탬프를 함께 읽는 칸(MY의 최애 교환)이 있으면 같은 주소로 읽어 한 번만 보낸다. */
export function usePassportBook(passportId: string | null | undefined, { withStamps = false } = {}) {
  const dukjil = useDukjil();
  const on = dukjil?.status === "on";
  const roadmap = useGroupResource(on && passportId ? `/api/me/passports/${encodeURIComponent(passportId)}/roadmap${withStamps ? "?stamps=1" : ""}` : null, parseRoadmap);
  // 스탬프 수는 어디서나 "지금 채우는 미션북 쪽의 찍힌 칸/그 쪽의 칸"이다. 패스포트 상세가 여는 쪽과 같다.
  const pages = roadmap.data?.pages ?? [];
  const page = pages[openingPage(pages)];
  return { status: !dukjil || dukjil.status === "off" ? "off" as const : roadmap.error && !roadmap.data ? "error" as const : page ? "ready" as const : "loading" as const, page, retry: roadmap.retry };
}

const MAX_STAGE_CELLS = 10;

/** 다음 단계 게이지의 칸. 남은 수가 작으면 (찬 칸 + 남은 칸)을 그대로 칸으로 쓰고, 10칸을 넘기면 10칸에 비율로 채운다. 다음 단계가 없으면 가득 찬 10칸. */
export function stageGaugeCells(stage: Pick<FanStageProgress, "next" | "remaining" | "progressPercent">) {
  const percent = Math.min(100, Math.max(0, stage.progressPercent));
  if (!stage.next) return { cells: MAX_STAGE_CELLS, filled: MAX_STAGE_CELLS };
  const total = percent >= 100 ? stage.remaining : Math.round(stage.remaining / (1 - percent / 100));
  if (total >= 1 && total <= MAX_STAGE_CELLS && stage.remaining <= total) return { cells: total, filled: total - stage.remaining };
  const ratio = Math.round(percent / 10);
  return { cells: MAX_STAGE_CELLS, filled: stage.remaining > 0 ? Math.min(MAX_STAGE_CELLS - 1, percent > 0 ? Math.max(1, ratio) : 0) : MAX_STAGE_CELLS };
}

const GAUGE_ICON = { ink: "/images/passport/gauge/ink.webp", stamp: "/images/passport/gauge/stamp.webp" } as const;

/** 다음 단계까지: 서버의 단계 진행(stageProgress)만 읽는다(BUGS-1846). 없거나, 남은 수를 없어진 하트로 세면 다음 단계를 말하지 않는다. */
export function nextTierStep(locale: AppLocale, passport: Pick<NonNullable<Creator["passport"]>, "stageProgress">) {
  const stage = passport.stageProgress;
  if (!stage) return null;
  const text = stage.next ? fanStageNextText(locale, stage) : myHomeText(locale, "topTier");
  return text ? { percent: stage.progressPercent, text, icon: stage.unit === "stamps" ? GAUGE_ICON.stamp : GAUGE_ICON.ink, ...stageGaugeCells(stage) } : null;
}

/** 이름 옆 태그와 카드가 같은 등급 이름을 쓴다. */
export function passportTierName(locale: AppLocale, passport: NonNullable<Creator["passport"]>) {
  return passport.stageProgress ? fanStageLabel(locale, passport.stageProgress.current) : levelLabel(locale, passport.tier);
}

/** 찍힌 칸의 그림. 미션이 정해지지 않은 2쪽부터는 공통 미션 스탬프를 쓴다. */
const slotArtSrc = (slot: PassportRoadmapSlot) => `/images/stamps/ink-v1/${(slot.kind ? SLOT[slot.kind]?.art : undefined) ?? "mission"}.webp`;

/** 여권 그림의 칸에 찍을 스탬프들. 숫자와 같은 쪽에서 가져온다. */
export function filledSlotArt(page: NonNullable<ReturnType<typeof usePassportBook>["page"]> | undefined) {
  return page?.slots.flatMap((slot) => slot.state === "filled" ? [{ key: String(slot.slotNo), src: slotArtSrc(slot) }] : []) ?? [];
}

/** 미션북 한 쪽의 스탬프 줄. 카드 안에서 스탬프 수와 같은 쪽을 보여 준다. */
export function PassportSlotRow({ page, locale }: { page: NonNullable<ReturnType<typeof usePassportBook>["page"]>; locale: AppLocale }) {
  return <ul className={styles.slots}>{page.slots.map((slot) => <SlotItem key={slot.slotNo} slot={slot} locale={locale} />)}</ul>;
}

function SlotItem({ slot, locale }: { slot: PassportRoadmapSlot; locale: AppLocale }) {
  const meta = slot.kind ? SLOT[slot.kind] : undefined;
  const name = meta ? dukjilText(locale, meta.label) : String(slot.slotNo);
  const earned = slot.state === "filled";
  return <li className={styles.slot} data-state={slot.state} aria-label={myHomeText(locale, earned ? "slotEarned" : "slotLocked", [name])}>
    <span className={styles.slotArt} aria-hidden="true">
      <img src={earned ? slotArtSrc(slot) : `/images/stamps/ghost-v1/${(slot.kind ? SLOT[slot.kind]?.art : undefined) ?? "frame"}.webp`} alt="" width={56} height={56} loading="lazy" />
    </span>
    <span className={styles.slotName} aria-hidden="true">{name}</span>
  </li>;
}

type BookBodyProps = {
  passportId: string; celebrity: Parameters<typeof PassportIdentityArtwork>[0]["celebrity"]; tier: NonNullable<Creator["passport"]>["tier"]; stageKey: string | null; tierName: string;
  tierStep: ReturnType<typeof nextTierStep>; book: ReturnType<typeof usePassportBook>; href: string; bookLabel: string; locale: AppLocale;
  /** Wraps the passport picture with the controls that change whose passport it is (MY). */
  compactProgress?: boolean;
  continuousTierPercent?: number;
  switcher?: (art: ReactNode) => ReactNode;
  fallback?: ReactNode; fallbackCount?: number; error?: { message: string; retryLabel: string; onRetry: () => void } | null;
  /** 활동 기록 끝에 붙는 여권 정보 줄(패스포트 상세). */
  details?: ReactNode;
  /** false: 아래에 같은 쪽의 9칸과 칸 수를 자세히 펼치는 화면(패스포트 상세)이라 도장 줄과 이번 쪽 칸 게이지를 그리지 않는다. */
  slots?: boolean;
  /** 같은 카드 안에서 여권 그림·등급 정보 다음에 이어지는 덩어리(패스포트 상세의 덕질 기록). 1024px부터 정보 아래 오른쪽 칸에 선다. */
  after?: ReactNode;
};

/** 여권 그림 · 등급 · 스탬프 게이지 · 미션북 9칸. MY의 패스포트 카드와 덕질 탭의 덕질 기록이 같은 부품을 쓴다. 카드 외곽(`.card`)은 부르는 쪽이 둔다. */
export function PassportBookBody({ passportId, celebrity, tier, stageKey, tierName, tierStep, book, href, bookLabel, locale, switcher, fallback = null, fallbackCount = 0, error = null, details = null, slots = true, compactProgress = false, continuousTierPercent, after = null }: BookBodyProps) {
  const filled = book.page?.filled ?? null;
  const total = book.page?.slots.length ?? 9;
  const filledArt = filledSlotArt(book.page);
  const art = <Link href={href as Route} className={styles.book} data-my-passport-book={passportId} aria-label={bookLabel}>
    <PassportIdentityArtwork celebrity={celebrity} locale={locale} level={tier} stamps={[]} slotArt={filledArt} totalCount={filled ?? fallbackCount} photoSizes="(min-width: 1024px) 160px, 96px" priority />
  </Link>;
  return <>
    <div className={styles.body} data-passport-book-body="">
      {switcher ? switcher(art) : art}
      <div className={styles.facts}>
        <h3>{myHomeText(locale, "passportRecord", [celebrity.name])}</h3>
        <p className={styles.tier}>
          <Image unoptimized src={fanTierBadgeSrc(stageKey ?? `${tier.toLowerCase()}-1`)} width={32} height={32} alt="" aria-hidden="true" />
          <strong>{tierName}</strong><TierGuideInfo locale={locale}/>
        </p>
        {slots ? <div className={styles.progress}>
          {book.status === "ready" && filled !== null ? <FanCellGauge compact={compactProgress} icon={GAUGE_ICON.ink} text={myHomeText(locale, "stampProgress", [filled, total])} label={myHomeText(locale, "stampProgressFull", [filled, total])} cells={total} filled={filled} /> : book.status === "loading" ? <FanSkeleton width="100%" height={compactProgress ? 36 : 52} /> : null}
        </div> : null}
        {tierStep ? <div className={styles.progress}><FanCellGauge compact={compactProgress} icon={tierStep.icon} text={tierStep.text} label={tierStep.text} cells={tierStep.cells} filled={tierStep.filled} continuousPercent={continuousTierPercent} /></div> : null}
        {details}
      </div>
      {after}
    </div>
    {!slots ? null : book.status === "ready" && book.page ? <ul className={styles.slots} data-passport-slots="">{book.page.slots.map((slot) => <SlotItem key={slot.slotNo} slot={slot} locale={locale} />)}</ul>
      : book.status === "loading" ? <div className={styles.slots} data-passport-slots="" aria-hidden="true">{Array.from({ length: 9 }, (_, index) => <span className={styles.slot} key={index}><FanSkeleton shape="circle" width={48} height={48} /><FanSkeleton width={40} height={12} /></span>)}</div>
      : fallback}
    {error ? <div className={styles.state} role="alert"><p>{error.message}</p><FanAction onClick={error.onRetry}>{error.retryLabel}</FanAction></div> : null}
  </>;
}

export type MyPassportLabels = { title: string; detail: string; noCreators: string; findCreator: string; loadError: string; retry: string; creators: string };

type CardProps = {
  creators: Creator[];
  selectedSlug: string | null;
  onSelect: (slug: string) => void;
  communityStamps: CommunityStamp[];
  stampsError: boolean;
  retryStamps: () => void;
  locale: AppLocale;
  labels: MyPassportLabels;
};

/** 패스포트가 둘 이상일 때 이 카드의 패스포트를 바꾸는 한 묶음: 그림 양옆의 이전·다음, 그림 아래의 최애 메뉴와 순서.
 * 휴대폰에서는 이전·다음이 메뉴 줄 양끝에 서서 도장 칸을 가리지 않는다. 끝에서 넘기면 처음으로 돌아간다. */
export type PassportSwitchItem = Pick<Creator["celebrity"], "slug" | "name" | "image" | "photos" | "imagePosition">;
export type SwitchControl = "previous" | "next" | "pick";
/** On the passport detail the switch is a route change, which rebuilds the switcher; the control that was used gets the keyboard focus back when the new one mounts. */
let pendingFocus: { control: SwitchControl; at: number } | null = null;
export function PassportSwitcher({ creators, index, labels, onSelect, children }: { creators: PassportSwitchItem[]; index: number; labels: Pick<MyPassportLabels, "title" | "creators">; onSelect: (slug: string) => void; children: ReactNode }) {
  const current = creators[index];
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const pending = pendingFocus;
    pendingFocus = null;
    if (!pending || Date.now() - pending.at > 5000) return;
    root.current?.querySelector<HTMLElement>(pending.control === "pick" ? "button[aria-haspopup]" : `[data-switch="${pending.control}"]`)?.focus();
  }, [index]);
  const choose = (slug: string, control: SwitchControl) => { pendingFocus = { control, at: Date.now() }; onSelect(slug); };
  const arrow = (step: -1 | 1) => {
    const target = creators[(index + step + creators.length) % creators.length];
    const control = step < 0 ? "previous" : "next";
    return <FanIconButton className={`${styles.arrow} ${step < 0 ? styles.previous : styles.next}`} aria-label={`${target.name} · ${labels.title}`} data-switch={control} onClick={() => choose(target.slug, control)}>
      <FanIcon icon={step < 0 ? ChevronLeft : ChevronRight} />
    </FanIconButton>;
  };
  return <div ref={root} className={styles.switcher} data-passport-switcher="">
    {arrow(-1)}
    <div className={styles.switcherBook}>{children}</div>
    {arrow(1)}
    <div className={styles.pick}>
      <FanSelectMenu className={styles.creatorPick} label={labels.creators} value={current.slug} onValueChange={(slug) => choose(slug, "pick")} options={creators.map((celebrity) => ({
        value: celebrity.slug, label: celebrity.name,
        leading: <CreatorAvatar slug={celebrity.slug} src={celebrity.image} photos={celebrity.photos} position={celebrity.imagePosition} size={24} />,
      }))} />
      <FanText role="meta" className={styles.position} aria-live="polite">{index + 1} / {creators.length}</FanText>
    </div>
  </div>;
}

/** MY에서 가장 큰 덩어리. 여권, 등급, 스탬프 진행과 등급 진행, 그 아래 받은 스탬프(색)과 못 받은 스탬프(회색 잠금)을 한 카드에 둔다. */
export function MyPassportCard({ creators, selectedSlug, onSelect, communityStamps, stampsError, retryStamps, locale, labels }: CardProps) {
  const eligible = creators.filter((creator) => creator.passport);
  const selected = eligible.find((creator) => creator.celebrity.slug === selectedSlug) ?? eligible[0];
  const passport = selected?.passport ?? null;
  const book = usePassportBook(passport?.id, { withStamps: true });
  const href = passport ? `/passports/${passport.id}?locale=${locale}` : `/passports?locale=${locale}`;
  const stage = passport?.stageProgress ?? null;
  const tierName = passport ? passportTierName(locale, passport) : "";
  const earnedKinds = communityStamps.filter((stamp) => stamp.kind === "welcome" || (["first_comment", "daily_checkin"].includes(stamp.kind) && stamp.celebritySlug === selected?.celebrity.slug));
  const fallbackStamps = ["welcome", "first_comment", "daily_checkin"].flatMap((kind) => {
    const latest = earnedKinds.filter((stamp) => stamp.kind === kind).sort((a, b) => b.issuedAt.localeCompare(a.issuedAt))[0];
    return latest ? [latest] : [];
  });
  const tierStep = passport ? nextTierStep(locale, passport) : null;
  const manyPassports = eligible.length > 1;
  return <section className={`${styles.card} ${styles.myCard}`} aria-label={labels.title} data-my-passport-card="">
    <header><FanHeading>{labels.title}</FanHeading><FanSectionLink href={manyPassports ? `/passports?locale=${locale}` : href}>{labels.detail}</FanSectionLink></header>
    {!selected || !passport ? <div className={styles.empty}><p>{labels.noCreators}</p><FanAction href={`/celebrities?locale=${locale}`}>{labels.findCreator}</FanAction></div> : <>
      <PassportBookBody compactProgress passportId={passport.id} celebrity={selected.celebrity} tier={passport.tier} stageKey={stage?.current.key ?? null} tierName={tierName} tierStep={tierStep} book={book} href={href} bookLabel={`${selected.celebrity.name} · ${labels.detail}`} locale={locale} fallbackCount={fallbackStamps.length}
        switcher={manyPassports ? (art) => <PassportSwitcher creators={eligible.map((creator) => creator.celebrity)} index={eligible.indexOf(selected)} labels={labels} onSelect={onSelect}>{art}</PassportSwitcher> : undefined}
        fallback={fallbackStamps.length > 0 ? <ul className={styles.slots}>{fallbackStamps.map((stamp) => <li className={styles.slot} data-state="filled" key={stamp.id}><span className={styles.slotArt}><img src={communityStampThumb(stamp.kind)} alt="" width={56} height={56} /></span><span className={styles.slotName}>{communityStampLabel(stamp.kind, locale)}</span></li>)}</ul> : null}
        error={book.status === "error" || (book.status === "off" && stampsError) ? { message: labels.loadError, retryLabel: labels.retry, onRetry: () => { book.retry(); retryStamps(); } } : null} />
    </>}
  </section>;
}

/** MY 패스포트 카드와 같은 외곽. 패스포트 상세가 제목 줄 없이 같은 몸통을 담는다. */
export function PassportBookCard({ label, children }: { label: string; children: ReactNode }) {
  return <section className={`${paper.palette} ${styles.card} ${styles.myCard}`} aria-label={label} data-passport-book-card="">{children}</section>;
}

/** 여권 정보 한 줄: 이름표(라벨)와 값을 칸마다 쌓는다. */
export function PassportDataLine({ items }: { items: ReadonlyArray<{ label: string; value: string; tabular?: boolean }> }) {
  return <dl className={styles.dataLine} data-passport-data="">{items.map((item) => <div key={item.label}><FanText as="dt" role="meta">{item.label}</FanText><FanText as="dd" role="item" aria-label={`${item.label}: ${item.value}`} title={item.value} data-tabular={item.tabular || undefined} dir="auto">{item.value}</FanText></div>)}</dl>;
}

/** 패스포트를 읽는 동안의 카드. 실제 카드와 같은 외곽·순서이고 제목만 글자로 둔다. */
export function MyPassportCardSkeleton({ title }: { title: string }) {
  return <section className={`${styles.card} ${styles.myCard}`} aria-label={title}>
    <header><FanHeading>{title}</FanHeading></header>
    <div className={styles.body} aria-hidden="true">
      <span className={styles.bookSkeleton}><Image src="/images/passport/passport-open-book.svg" alt="" width={1536} height={1024} unoptimized sizes="(max-width:767px) 100vw, 380px" priority /></span>
      <div className={styles.facts}><FanSkeleton width="60%" height={24} /><FanSkeleton width="40%" height={32} /><FanSkeleton width="100%" height={40} /><FanSkeleton width="100%" height={40} /></div>
    </div>
    <div className={styles.slots} aria-hidden="true">{Array.from({ length: 9 }, (_, index) => <span className={styles.slot} key={index}><FanSkeleton shape="circle" width={48} height={48} /><FanSkeleton width={40} height={12} /></span>)}</div>
  </section>;
}

/** 비로그인 패스포트 카드. 로그인 화면과 같은 외곽: 여권 그림과 로그인 버튼, 공개 미션북 9칸. 내 값은 내지 않는다. */
const GUEST_PASSPORT_IMAGE = "/images/passport/passport-cover-closed.webp";

/** 표지 그림이 오는 동안 같은 자리·크기의 스켈레톤을 그림 뒤에 둔다. 표지는 둘레가 투명해서 그림이 오면(실패해도) 걷는다. 실패하면 자리는 두고 깨진 그림 표시만 숨긴다. */
function GuestCover({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [picture, setPicture] = useState<"loading" | "loaded" | "failed">("loading");
  // 서버가 그린 그림은 화면 코드가 붙기 전에 끝났을 수 있어 load·error 이벤트를 놓친다.
  useEffect(() => {
    const image = box.current?.querySelector("img");
    if (image?.complete) setPicture(image.naturalWidth > 0 ? "loaded" : "failed");
  }, []);
  return <div ref={box} className={styles.guestCover} data-cover={picture} onLoadCapture={() => setPicture("loaded")} onErrorCapture={() => setPicture("failed")}>
    {picture === "loading" ? <FanSkeleton shape="block" className={styles.guestCoverSkeleton} /> : null}
    {children}
  </div>;
}

/** 공개 카탈로그를 읽는 동안에는 미션북 9칸과 같은 칸 수·열·높이의 자리를 둔다. */
function GuestBook({ locale }: { locale: AppLocale }) {
  return useDukjil()?.status === "loading"
    ? <div className={styles.guestBookSkeleton} aria-hidden="true">{Array.from({ length: 9 }, (_, index) => <FanSkeleton shape="block" key={index} />)}</div>
    : <GuestMissionBook locale={locale} wide headingLevel={3} />;
}

export function MyGuestPassportCard({ locale, labels, compact = false }: { locale: AppLocale; labels: Pick<MyPassportLabels, "title" | "detail">; compact?: boolean }) {
  return <section className={`${styles.card} ${styles.guest} ${compact ? styles.compact : ""}`} aria-label={labels.title}>
    <header><FanHeading>{labels.title}</FanHeading><FanSectionLink href={`/passports?locale=${locale}`}>{labels.detail}</FanSectionLink></header>
    <GuestCover><FanLoginScene className={styles.guestScene} cover={{ src: GUEST_PASSPORT_IMAGE, width: 800, height: 1067 }} items={[]} action={<GuestLoginAction locale={locale} returnTo={`/my?locale=${locale}`} variant="primary" fullWidth />} /></GuestCover>
    <div className={styles.guestBook}><DukjilProvider locale={locale}><GuestBook locale={locale} /></DukjilProvider></div>
  </section>;
}
