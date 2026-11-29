"use client";

import { createElement, useState, type CSSProperties, type ImgHTMLAttributes, type ReactNode } from "react";
import type { PublicAuthorTier } from "@/features/rewards/domain/public-author-tier";
import type { FanStageKey } from "@/features/rewards/domain/fan-stage";
import { avatarAssetPath, type Avatar as AvatarModel } from "../domain/avatar";
import type { MemberTierRef } from "../domain/member-tier";
import { useMemberTier } from "./use-member-tier";
import styles from "./avatar.module.css";

/** 사람 프로필 사진의 등급 휘장. 등급을 이미 받은 화면은 `tier`(단계까지 알면 `stageKey`), 모르는 화면은 `member` 를 넘긴다. */
export type MemberEmblemProps = {
  tier?: PublicAuthorTier | null;
  stageKey?: FanStageKey | null;
  member?: MemberTierRef | null;
};

type Emblem = { tier: string; pips: number };

export const emblemSrc = (tier: PublicAuthorTier) => `/images/passport/tiers/emblem-v1/${tier.toLowerCase()}.webp`;

function useEmblem({ tier, stageKey, member }: MemberEmblemProps): (Emblem & { src: string }) | null {
  const asked = useMemberTier(tier || stageKey ? null : member);
  const [stageTier, subdivision] = stageKey?.split("-") ?? [];
  const named = stageTier ? `${stageTier[0]!.toUpperCase()}${stageTier.slice(1)}` as PublicAuthorTier : tier ?? asked;
  // 단계(Ⅰ~Ⅳ)를 모르는 화면은 점을 찍지 않는다. 틀린 단계를 보여 주지 않기 위해서다.
  return named ? { tier: named.toLowerCase(), src: emblemSrc(named), pips: subdivision ? Number(subdivision) : 0 } : null;
}

/** 휘장 그림의 구멍(캔버스의 54.7%)을 사진의 84%에 맞춘다. 점은 아래쪽 고리 가운데 선(사진 지름의 52.75%)을 따라 놓는다. */
const PIP_RADIUS = 52.75;
// 부모 화면의 `.행 span { … }` 규칙이 휘장 틀·테두리를 늘리지 않도록 span 이 아닌 요소를 쓴다(친구 행에서 사진이 130px 로 늘었다).
const BOX_TAG = "kyaa-emblem";
const FRAME_TAG = "kyaa-emblem-frame";

function EmblemFrame({ emblem, size }: { emblem: Emblem & { src: string }; size: number }) {
  const dot = Math.min(7, Math.max(3, size * 0.11)) / size * 100;
  // 붙으면 두 점이 ∞ 로 읽힌다. 점 지름의 절반을 띄운다.
  const step = dot * 1.5 / PIP_RADIUS;
  return <>
    {createElement(FRAME_TAG, { className: styles.frame, style: { "--emblem-art": `url(${emblem.src})` } as CSSProperties, "data-emblem-frame": "", "aria-hidden": "true" })}
    {emblem.pips > 0 && <svg className={styles.pips} viewBox="0 0 100 100" aria-hidden="true">
      {Array.from({ length: emblem.pips }, (_, index) => {
        const angle = Math.PI / 2 + (index - (emblem.pips - 1) / 2) * step;
        return <circle key={index} data-emblem-pip="" cx={50 + PIP_RADIUS * Math.cos(angle)} cy={50 + PIP_RADIUS * Math.sin(angle)} r={dot / 2} />;
      })}
    </svg>}
  </>;
}

/** 다른 그림 부품(GroupImage 등)이 그린 사진에 휘장을 씌운다. 휘장이 없으면 children 그대로라 부모의 배치가 바뀌지 않는다.
 * 휘장이 있으면 `size` 크기의 틀이 사진 자리를 대신하고 테두리는 배치에 넣지 않고 밖으로 겹쳐 그린다.
 * `artist`(인증 아티스트·공식 계정 사진)는 아티스트 테두리를 지키고 휘장을 그리지 않는다. */
export function MemberEmblem({ children, size, artist = false, className, tier, stageKey, member }: MemberEmblemProps & { children: ReactNode; size: number; artist?: boolean; className?: string }) {
  const emblem = useEmblem(artist ? {} : { tier, stageKey, member });
  if (!emblem) return <>{children}</>;
  return createElement(BOX_TAG, {
    className: `${styles.member}${className ? ` ${className}` : ""}`,
    style: { "--avatar-size": `${size}px` } as CSSProperties,
    "data-member-avatar": "",
    "data-emblem": emblem.tier,
  }, children, <EmblemFrame emblem={emblem} size={size} />);
}

/** 서버가 준 프로필 사진 주소를 그리는 공통 부품. `className` 은 휘장이 있으면 틀에, 없으면 `<img>` 에 붙는다. */
export function MemberAvatar({
  size,
  tier,
  stageKey,
  member,
  className,
  alt = "",
  ...image
}: MemberEmblemProps & Omit<ImgHTMLAttributes<HTMLImageElement>, "width" | "height"> & { size: number; "data-artist-avatar"?: boolean }) {
  const artist = Boolean(image["data-artist-avatar"]);
  const emblem = useEmblem(artist ? {} : { tier, stageKey, member });
  const photo = <img {...image} className={emblem ? undefined : className} alt={alt} width={size} height={size} />;
  return emblem
    ? <MemberEmblem size={size} className={className} tier={tier} stageKey={stageKey} member={member}>{photo}</MemberEmblem>
    : photo;
}

export function Avatar({
  avatar,
  imageUrl,
  label,
  size = 64,
  className,
  tier,
  stageKey,
  member,
}: MemberEmblemProps & {
  avatar: AvatarModel;
  imageUrl: string | null;
  label: string;
  size?: number;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const photoUrl = imageUrl && failedUrl !== imageUrl ? imageUrl : null;
  const emblem = useEmblem({ tier, stageKey, member });
  return (
    <span
      className={`${styles.avatar}${className ? ` ${className}` : ""}`}
      style={{ "--avatar-size": `${size}px` } as CSSProperties}
      data-emblem={emblem?.tier}
    >
      <img
        src={photoUrl ?? avatarAssetPath(avatar.characterId)}
        alt={label}
        width={size}
        height={size}
        onError={() => {
          if (photoUrl) setFailedUrl(photoUrl);
        }}
      />
      {emblem && <EmblemFrame emblem={emblem} size={size} />}
    </span>
  );
}

export function AvatarPlaceholder({ size = 64 }: { size?: number }) {
  return (
    <span
      className={`${styles.avatar} ${styles.placeholder}`}
      style={{ "--avatar-size": `${size}px` } as CSSProperties}
      aria-hidden="true"
    />
  );
}
