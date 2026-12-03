import type { ImgHTMLAttributes } from "react";

/** stamp: an inked KYAA seal imprint (double ring + K, rough edge and ink gaps) in the accent pink, readable at 16 (대표 12/04 197331 replaced the ring-and-star postmark of 12/03 196847). */
export const REWARD_ICON_SRC = {"point": "/images/economy/mileage-coin.webp", "heart": "/images/dukjil-duo/glyph-heart-160.webp", "ticket": "/images/dukjil-duo/glyph-ticket-160.webp", "stamp": "/images/stamps/stamp-count-v2.svg"} as const;
export type RewardKind = keyof typeof REWARD_ICON_SRC;

export function RewardIcon({ kind, size = 16, width = size, height = size, alt = "", ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "srcSet"> & { kind: RewardKind; size?: number }) {
  return <img data-reward-kind={kind} src={REWARD_ICON_SRC[kind]} width={width} height={height} alt={alt} {...props} />;
}
