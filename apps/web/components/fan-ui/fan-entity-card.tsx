"use client";
import { ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "./hover-prefetch-link";
import type { ReactNode } from "react";

import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import { GroupImage } from "@/features/groups/ui/group-image";
import type { AppLocale } from "@/i18n/locales";
import type { PhotoSet } from "@/features/media/domain/public-image";
import { CreatorAvatar } from "./creator-avatar";
import { CreatorImage } from "./creator-image";
import { mediaFillClass } from "./media-fill";
import { FanTag } from "./fan-tag";
import { VerifiedMark } from "./verified-mark";
import { fanUiText, type FanUiCopyKey } from "./fan-ui-copy";
import styles from "./fan-entity-card.module.css";

export type FanPageKind = "fan" | "group" | "hobby" | "brand";
// `hobby`는 DB 값이다(방장 링크로 여는 모임 포함). 취미 분야를 없애서(사용자 11/28) 화면에서는 `모임`으로 부른다.
const KIND_LABEL: Record<FanPageKind, FanUiCopyKey> = { fan: "kindFan", group: "kindGroup", hobby: "kindGroup", brand: "kindBrand" };
export const fanPageKindLabel = (locale: AppLocale, kind: FanPageKind) => fanUiText(locale, KIND_LABEL[kind]);
export const fanPageKindTone = (kind: FanPageKind) => (kind === "fan" ? "fan" : "neutral") as "fan" | "neutral";

export type FanPageImage = Readonly<{ src?: string | null; slug?: string | null; alt?: string; photos?: PhotoSet; position?: string }>;

/** 페이지 이미지 하나: 크리에이터 사진은 CreatorAvatar, 그 밖은 GroupImage, 사진이 없으면 이름 앞 두 글자. */
/** `priority`: the page head's image, usually the largest thing on first paint, is fetched ahead of scripts. */
export function FanPageImageSlot({ image, name, locale, size, className, priority = false }: Readonly<{ image: FanPageImage; name: string; locale: AppLocale; size: number | { mobile: number; desktop: number }; className?: string; priority?: boolean }>) {
  const largest = typeof size === "number" ? size : size.desktop;
  if (image.slug) return <span className={className}><CreatorAvatar slug={image.slug} src={image.src} size={size} photos={undefined} alt={image.alt ?? ""} priority={priority} /></span>;
  if (image.src) return <GroupImage locale={locale} src={image.src} alt={image.alt ?? ""} className={className} width={largest * 2} height={largest * 2} fetchPriority={priority ? "high" : undefined} />;
  return <span className={[className, styles.fallbackSlot].filter(Boolean).join(" ")} aria-hidden="true"><span className={styles.fallback}>{Array.from(name.replace(/^[^\p{L}\p{N}]+/u, "") || name).slice(0, 2).join("")}</span></span>;
}

/** 페이지 한 개를 나타내는 칸. 한 칸은 2줄이다: 이름 / 유형 태그 + 팬 수.
 * `list`는 모임 목록의 구분선 행이다: 외곽선·화살표가 없고, 팬페이지면 유형 태그를 빼며, 팬 수가 0이면 숫자를 쓰지 않는다. */
export function FanEntityCard({ href, image, name, kind, locale, memberCount, trailing, badge, newBadge = false, verified = false, size = "card", className, disabled = false }: Readonly<{
  href: string;
  image: FanPageImage;
  name: string;
  kind: FanPageKind;
  locale: AppLocale;
  memberCount?: number;
  trailing?: ReactNode;
  /** One highlight tag after the kind (the 찐팬 100 challenge, C7). */
  badge?: ReactNode;
  newBadge?: boolean;
  /** A page kyaa runs with a registered creator or brand: the kyaa official mark after the name (tile only). */
  verified?: boolean;
  /** `card`는 1px 외곽선이 있는 칸, `row`는 목록 안에서 아래 선으로 나뉘는 행, `list`는 이름 시작선부터 선이 그어지는 목록 행, `tile`은 모임 디렉터리 격자의 정사각 사진 칸이다. */
  size?: "row" | "card" | "list" | "tile";
  className?: string;
  disabled?: boolean;
}>) {
  if (size === "tile") return <FanEntityTile href={href} image={image} name={name} kind={kind} locale={locale} badge={badge} newBadge={newBadge} verified={verified} className={className} disabled={disabled} />;
  const list = size === "list";
  const showKind = !list || kind !== "fan";
  // S4: no `팬 0` on any size; a zero count is left out like everywhere else in the directory.
  const count = memberCount ? memberCount : undefined;
  return <Link href={href as Route} className={[styles.entity, styles[size], className ?? ""].filter(Boolean).join(" ")} data-fan-entity={kind}>
    <FanPageImageSlot image={image} name={name} locale={locale} size={48} className={styles.image} />
    <span className={styles.copy}>
      <strong className={styles.name}>{name}</strong>
      {(showKind || badge || count !== undefined) && <span className={styles.meta}>{showKind && <FanTag tone={fanPageKindTone(kind)}>{fanPageKindLabel(locale, kind)}</FanTag>}{badge}{count !== undefined && <span>{fanUiText(locale, "fanCount", [count.toLocaleString(locale)])}</span>}</span>}
    </span>
    {list ? trailing && <span className={styles.trailing}>{trailing}</span> : <span className={styles.trailing}>{trailing ?? <ChevronRight size={16} aria-hidden="true" />}</span>}
  </Link>;
}

/** L5: a square picture with the name and applicable kind below it, and a challenge tag over the picture.
 * Two subgrid rows (picture, name) are shared with the other tiles of the row.
 * Fan pages use the creator's reviewed square crop (`portrait`). Brand and hobby images are logos or banners, so they are shown whole (contain). */
function FanEntityTile({ href, image, name, kind, locale, badge, newBadge, verified, className, disabled }: Readonly<{ href: string; image: FanPageImage; name: string; kind: FanPageKind; locale: AppLocale; badge?: ReactNode; newBadge: boolean; verified: boolean; className?: string; disabled: boolean }>) {
  const sizes = "(min-width: 1024px) 168px, (min-width: 768px) 140px, 34vw";
  const initials = Array.from(name.replace(/^[^\p{L}\p{N}]+/u, "") || name).slice(0, 2).join("");
  // Only fan pages show a creator's face; a brand or hobby page linked to a creator record still shows its own logo whole.
  const waveLogo = image.slug === WAVE_FANPAGE_SLUG;
  const tileSource = waveLogo ? "/images/connect/kyaa-wave/logo.svg" : image.src;
  const creatorSlug = !waveLogo && image.slug && (kind === "fan" || !image.src) ? image.slug : undefined;
  const content = <>
    <span className={[styles.tileMedia, !creatorSlug && image.src && !waveLogo ? mediaFillClass : "", waveLogo ? styles.waveLogo : ""].filter(Boolean).join(" ")} data-tile-media={creatorSlug ? "creator" : tileSource ? "page" : "initials"}>
      {creatorSlug
        ? <CreatorImage slug={creatorSlug} src={image.src} photos={image.photos} position={image.position} presentation="portrait" alt="" width={336} height={336} sizes={sizes} fallback={<span className={styles.tileInitials} aria-hidden="true" data-source-text="">{initials}</span>} />
        : tileSource ? <GroupImage locale={locale} src={tileSource} alt="" width={336} height={336} className={styles.tileLogo} backdrop={!waveLogo} /> : <span className={styles.tileInitials} aria-hidden="true" data-source-text="">{initials}</span>}
      {badge && <span className={styles.tileBadge}>{badge}</span>}
    </span>
    <span className={styles.tileInfo}><strong className={styles.tileName}><span className={styles.tileNameText} data-source-text="">{name}</span>{verified && <VerifiedMark />}{newBadge && <>{" "}<span className={styles.tileNew}>NEW</span></>}</strong>{kind !== "fan" && kind !== "brand" && <span className={styles.tileMeta}>{fanPageKindLabel(locale, kind)}</span>}</span>
  </>;
  const tileProps = { className: [styles.tile, className ?? ""].filter(Boolean).join(" "), "data-fan-entity": kind };
  return disabled ? <span {...tileProps}>{content}</span> : <Link href={href as Route} {...tileProps}>{content}</Link>;
}
