"use client";

import { useState } from "react";
import { avatarAssetPath } from "@/features/profile/domain/avatar";

/** 사진을 올리지 않은 팬은 다른 랭킹(덕질 리더보드·순위 탭)과 같은 기본 Kyaa 캐릭터(star-pink)로 그린다. */
const DEFAULT_AVATAR = avatarAssetPath("star-pink");

export function RankAvatar({ url }: { url?: string | null }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const photo = url && url !== failedUrl ? url : null;
  return <img src={photo ?? DEFAULT_AVATAR} alt="" data-rank-avatar={photo ? "photo" : "default"}
    onError={() => { if (photo) setFailedUrl(photo); }}
    style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />;
}
