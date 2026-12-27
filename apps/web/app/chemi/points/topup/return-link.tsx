"use client";

import { useEffect, useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";

// Toss returns to the checkout pathname without the query from the fortune page.
const storageKey = "chemi-point-fortune-return";
// 다른 날짜 운세와 좋은 날 찾기는 운세 결과와 운세 더 보기 두 화면에 있다.
const fortunePaths = ["/chemi/fortune", "/chemi/fortune/deep"];
const goodDayPurposes = ["love", "work", "money", "people", "fandom"];

/** 충전 전에 보던 패널(다른 날짜 운세·좋은 날 찾기)로 돌아갈 주소. 고른 날짜·목적을 지킨다. */
function returnPath(url: URL) {
  if (!fortunePaths.includes(url.pathname)) return null;
  const params = new URLSearchParams();
  let hash: string;
  if (url.hash === "#fortune-goodday") {
    const purpose = url.searchParams.get("goodday");
    if (!purpose || !goodDayPurposes.includes(purpose)) return null;
    params.set("goodday", purpose);
    hash = "#fortune-goodday";
  } else {
    const day = url.searchParams.get("date");
    if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
    params.set("date", day);
    hash = "#fortune-date";
  }
  for (const key of ["r", "step", "c", "view", "locale"]) {
    const value = url.searchParams.get(key);
    if (value) params.set(key, value);
  }
  return `${url.pathname}?${params}${hash}`;
}

export function FortuneReturnLink() {
  const [back, setBack] = useState("");
  useEffect(() => {
    const incoming = new URLSearchParams(window.location.search).get(
      "returnTo",
    );
    try {
      const candidate = incoming ?? sessionStorage.getItem(storageKey);
      if (!candidate) return;
      const url = new URL(candidate, window.location.origin);
      if (url.origin !== window.location.origin) return;
      const next = returnPath(url);
      if (!next) return;
      setBack(next);
      sessionStorage.setItem(storageKey, next);
    } catch {
      // Storage is optional when the original return URL is still present.
    }
  }, []);
  if (!back) return null;
  return (
    <FanAction
      href={back}
      onClick={() => {
        try {
          sessionStorage.removeItem(storageKey);
        } catch {}
      }}
    >
      보던 운세로 돌아가기
    </FanAction>
  );
}
