"use client";
import type { Route } from "next";
import type { MouseEvent, ReactNode } from "react";

import { GroupImage } from "@/features/groups/ui/group-image";
import type { PhotoSet } from "@/features/media/domain/public-image";
import type { AppLocale } from "@/i18n/locales";
import { CreatorAvatar } from "./creator-avatar";
import { FanCount } from "./fan-count-chip";
import { FanSkeleton } from "./fan-skeleton";
import { useKeepSelectedVisible } from "./fan-tabs";
import Link from "./hover-prefetch-link";
import { useHorizontalDrag } from "./use-horizontal-drag";
import styles from "./fan-avatar-rail.module.css";

const DEFAULT_AVATAR = "/images/avatars/star-pink.webp";
const SIZE = 48;

export type FanAvatarRailItem = Readonly<{
  key: string;
  /** 보이는 이름이자 항목의 접근 이름. `names={false}`면 접근 이름·툴팁으로만 쓴다. */
  name: string;
  /** `slug`가 있으면 크리에이터 사진, 없으면 페이지 사진, 둘 다 없으면 기본 그림. */
  image?: Readonly<{ slug?: string | null; src?: string | null; photos?: PhotoSet; position?: string }>;
  /** 얼굴이 아닌 칸(전체·더하기)에 얼굴 대신 그리는 아이콘. */
  icon?: ReactNode;
  /** 아직 없는 자리(더하기): 점선 원. */
  dashed?: boolean;
  /** 이동 항목. `#`으로 시작하면 같은 화면 안 이동이다. `href`가 없으면 고르는 버튼(`aria-pressed`)이다. */
  href?: string;
  onSelect?: (event: MouseEvent) => void;
  count?: number;
  row?: string;
  /** 이름이 모임·팬페이지를 만든 사람이 정한 글(번역 대상 아님)일 때 켠다. 앱 고정 문구(더하기 칸 등)에는 켜지 않는다. */
  sourceText?: boolean;
  /** 시안 대조(design-drift)가 읽는 Figma 노드 번호. */
  figmaNode?: string;
  nameFigmaNode?: string;
}>;

/**
 * 사람·팀(팬페이지) 목록의 공통 줄: 동그란 얼굴 + 이름(사용자 11/28 195103, 이름만 있는 글자 칩을 대신한다).
 * 옆으로 넘기고(휴대폰은 밀기, 마우스는 끌기), `wrap`이면 1024px부터 여러 줄로 모두 보여 준다. 고른 항목은 늘 보이는 자리로 온다.
 */
export function FanAvatarRail({ locale, label, items, current, names = true, wrap = false, loading = 0, loadingRow, className }: Readonly<{
  locale: AppLocale;
  label: string;
  items: readonly FanAvatarRailItem[];
  current?: string;
  names?: boolean;
  wrap?: boolean;
  /** 목록을 읽는 동안 항목 뒤에 두는 원형 자리표시 수. */
  loading?: number;
  loadingRow?: string;
  className?: string;
}>) {
  const ref = useKeepSelectedVisible<HTMLUListElement>(current ?? "", items[0]?.key);
  const drag = useHorizontalDrag<HTMLUListElement>("rail");
  return <ul ref={ref} className={[styles.rail, className ?? ""].filter(Boolean).join(" ")} aria-label={label} data-fan-avatar-rail="" data-names={names || undefined} data-wrap={wrap || undefined} {...drag}>
    {items.map((item) => {
      const selected = current !== undefined && current === item.key;
      const content = <>
        <span className={styles.face} data-kind={item.icon ? "icon" : "photo"} data-dashed={item.dashed || undefined}>
          {item.icon ?? <Face locale={locale} image={item.image} />}
        </span>
        {names ? <span className={styles.name} data-figma-node={item.nameFigmaNode}>{item.name}</span> : null}
        {/* 이름 뒤에 두어 "이름 숫자"로 읽고, 자리는 얼굴 오른쪽 아래다. */}
        {item.count ? <FanCount value={item.count} className={styles.count} /> : null}
      </>;
      // 이름이 화면에 있으면 그 글자가 접근 이름이다. 말줄임된 긴 이름은 툴팁으로 읽는다.
      const naming = { className: styles.item, title: item.name, ...(names ? {} : { "aria-label": item.name }), ...(item.sourceText ? { "data-source-text": "" } : {}), "data-figma-node": item.figmaNode };
      return <li key={item.key} className={styles.slot} data-row={item.row}>
        {item.href === undefined
          ? <button type="button" {...naming} aria-pressed={selected} onClick={item.onSelect}>{content}</button>
          : item.href.startsWith("#")
            ? <a {...naming} href={item.href} onClick={item.onSelect}>{content}</a>
            : <Link {...naming} href={item.href as Route} aria-current={selected ? "page" : undefined} onClick={item.onSelect}>{content}</Link>}
      </li>;
    })}
    {Array.from({ length: loading }, (_, index) => <li key={`loading-${index}`} className={styles.slot} data-row={loadingRow} aria-hidden="true">
      <span className={styles.item}><FanSkeleton shape="circle" width={SIZE} height={SIZE} />{names ? <span className={styles.name}><FanSkeleton width={SIZE} height={12} /></span> : null}</span>
    </li>)}
  </ul>;
}

function Face({ locale, image }: { locale: AppLocale; image: FanAvatarRailItem["image"] }) {
  if (image?.slug) return <CreatorAvatar slug={image.slug} src={image.src} photos={image.photos} position={image.position} size={SIZE} />;
  return <GroupImage locale={locale} className={styles.picture} src={image?.src ?? DEFAULT_AVATAR} alt="" width={SIZE} height={SIZE} />;
}
