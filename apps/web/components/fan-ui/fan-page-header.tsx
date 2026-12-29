"use client";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

import type { AppLocale } from "@/i18n/locales";
import { FanPageImageSlot, fanPageKindLabel, fanPageKindTone, type FanPageImage, type FanPageKind } from "./fan-entity-card";
import { FanSkeleton } from "./fan-skeleton";
import { FanStarAction, type FanStarActionProps } from "./fan-star-action";
import { FanTag } from "./fan-tag";
import { VerifiedMark } from "./verified-mark";
import styles from "./fan-page-header.module.css";

export type FanPageHeaderLink = Readonly<{ kind: string; href: string }>;

const iconOf = (kind: string) => (kind === "chzzk" ? "/images/guest-home/chzzk.png" : `/images/guest-home/${kind}.svg`);

/** Two lines of the introduction, and a toggle only when the text is longer than that. The text is the source's own words. */
function Description({ children, labels, action }: Readonly<{ children: ReactNode; labels?: Readonly<{ more: string; less: string }>; action?: ReactNode }>) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || open || typeof ResizeObserver === "undefined") return;
    const measure = () => setOverflow(node.scrollHeight - node.clientHeight > 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [open, children]);
  return <div className={styles.description}>
    <p ref={ref} className={styles.descriptionText} data-open={open || undefined}>{children}</p>
    {labels && (overflow || open) || action ? <div className={styles.descriptionActions}>
      {labels && (overflow || open) ? <button type="button" className={styles.more} aria-expanded={open} onClick={() => setOpen(!open)}>{open ? labels.less : labels.more}</button> : null}
      {action}
    </div> : null}
  </div>;
}

/**
 * 팬페이지·모임·취미·브랜드가 함께 쓰는 머리(261107-2 U1). 사진이 주인공이다(390 116px, 768+ 128px, 사진 옆 정보 묶음과 높이가 같다).
 * 순서는 이름·인증 → SNS 줄 → 수치 한 줄 → 행동 버튼 → 소개(FB-1129 R2, SNS 자리는 대표 11/18 승인). 앞의 넷은 사진 옆, 소개는 사진 아래 전폭이다.
 */
/** 팬이 신청해 연 페이지(Unverified)의 이름 줄 표지. kyaa official 표시 대신 붙는다. */
const unofficialLabels: Record<AppLocale, string> = {
  ko: "팬이 만든 페이지(비공식)", en: "Fan-made page (unofficial)", mn: "Фэнүүдийн үүсгэсэн хуудас (албан бус)", ja: "ファンが作ったページ（非公式）",
  "zh-Hans": "粉丝创建的页面（非官方）", "zh-Hant": "粉絲建立的頁面（非官方）", es: "Página creada por fans (no oficial)",
  id: "Halaman buatan penggemar (tidak resmi)", vi: "Trang do fan lập (không chính thức)", th: "เพจที่แฟนสร้าง (ไม่เป็นทางการ)",
  pt: "Página criada por fãs (não oficial)", fr: "Page créée par des fans (non officielle)", ru: "Страница от фанатов (неофициальная)",
};

export function FanPageHeader({ image, name, kind, fanLayout = kind === "fan", locale, description, descriptionLabels, descriptionAction, star, badge, verified = false, officialLabel, unofficial = false, grade, links = [], utility, menu, stats, tabs, frameId }: Readonly<{
  image: FanPageImage;
  name: ReactNode;
  kind: FanPageKind;
  fanLayout?: boolean;
  locale: AppLocale;
  /** 외부 원문은 고치지 않고 그대로 넘긴다. 없으면 줄을 그리지 않는다. */
  description?: ReactNode;
  /** 소개가 2줄을 넘을 때의 펼침 버튼 문구. 없으면 버튼 없이 2줄에서 자른다. */
  descriptionLabels?: Readonly<{ more: string; less: string }>;
  /** 소개 아래 펼침 버튼 옆에 두는 행동(번역된 소개의 원문 보기). 2줄 자르기 밖에 있어 잘리지 않는다. */
  descriptionAction?: ReactNode;
  star?: FanStarActionProps;
  badge?: ReactNode;
  /** kyaa가 등록한 크리에이터·브랜드의 페이지: 이름 바로 뒤에 kyaa official 표시. */
  verified?: boolean;
  /** 공식 표지 글자. 있으면 이름 줄에 공식 표지를 붙인다(팬 페이지 종류에서도 보인다). */
  officialLabel?: string;
  /** 팬이 신청해 연 페이지: kyaa official 표시 없이 '팬이 만든 페이지(비공식)' 표지를 단다. */
  unofficial?: boolean;
  /** 로그인 사용자의 내 팬 등급. 행동 줄 첫 칸(팬 인증 버튼의 자리)에 둔다. 비로그인에서는 넘기지 않는다. */
  grade?: ReactNode;
  links?: readonly FanPageHeaderLink[];
  /** 별 버튼 옆에 두는 행동(팬페이지 좋아요). */
  utility?: ReactNode;
  menu?: ReactNode;
  /** 팬·접속·방문 수치 한 줄. 값을 읽는 동안에도 같은 높이를 유지한다. */
  stats?: ReactNode;
  tabs?: ReactNode;
  /** 탭을 바꿔도 같은 노드로 남는지 검사할 때 쓰는 표식. */
  frameId?: string;
}>) {
  const plainName = typeof name === "string" ? name : "";
  const actions = Boolean(grade || star || utility);
  const linkNav = links.length > 0 ? <nav className={styles.links} aria-label={plainName || undefined}>{links.map((link) => <a key={`${link.kind}:${link.href}`} href={link.href} target="_blank" rel="noopener noreferrer" aria-label={link.kind} data-platform={link.kind} data-outbound-kind={link.kind === "website" ? "website" : "social"}><img src={iconOf(link.kind)} width={24} height={24} alt="" /></a>)}</nav> : null;
  return <header className={styles.header} data-fan-page-header={kind} data-fan-layout={fanLayout || undefined} data-frame-id={frameId}>
    <div className={styles.identity} data-figma-node="28:839 28:340">
      <FanPageImageSlot image={image} name={plainName} locale={locale} size={{ mobile: 116, desktop: 128 }} className={styles.image} priority />
      <div className={styles.body}>
      <div className={styles.headline}>
        <div className={styles.titleRow}>
          <h1 className={styles.name}>{name}</h1>
          {verified ? <VerifiedMark className={styles.verified} /> : null}
          {officialLabel ? <FanTag tone="neutral">{officialLabel}</FanTag> : null}
          {unofficial ? <FanTag tone="neutral">{unofficialLabels[locale]}</FanTag> : null}
          {kind === "fan" ? null : <FanTag tone={fanPageKindTone(kind)}>{fanPageKindLabel(locale, kind)}</FanTag>}
          {kind === "fan" ? null : badge}
        </div>
        {menu ? <div className={styles.menu}>{menu}</div> : null}
      </div>
      {linkNav}
      {stats ? <div className={styles.stats}>{stats}</div> : null}
      {actions ? <div className={styles.actions}>
        {grade}
        {star && <FanStarAction {...star} className={styles.star} />}
        {utility}
      </div> : null}
      </div>
      {description ? <Description labels={descriptionLabels} action={descriptionAction}>{description}</Description> : null}
    </div>
    {tabs ? <div className={styles.tabs} data-figma-node="28:869 28:371">{tabs}</div> : null}
  </header>;
}

/** 페이지 값을 처음 읽는 동안의 머리. 실제 머리와 같은 칸을 같은 크기로 차지한다. */
export function FanPageHeaderSkeleton({ stats, tabs }: Readonly<{ stats?: ReactNode; tabs?: ReactNode }>) {
  return <header className={styles.header} aria-busy="true" data-fan-page-header="loading">
    <div className={styles.identity}>
      <FanSkeleton shape="block" className={styles.image} />
      <div className={styles.body}>
      <div className={styles.headline}>
        <div className={styles.titleRow}><FanSkeleton className={styles.nameSkeleton} /></div>
      </div>
      {stats ? <div className={styles.stats}>{stats}</div> : null}
      <div className={styles.actions}><FanSkeleton shape="circle" width={96} height={28} className={styles.star} /></div>
      </div>
      <div className={styles.description}><FanSkeleton className={styles.descriptionSkeleton} /></div>
    </div>
    {tabs ? <div className={styles.tabs}>{tabs}</div> : null}
  </header>;
}
