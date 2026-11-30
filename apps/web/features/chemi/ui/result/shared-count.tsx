"use client";

import { useEffect, useState } from "react";
import { FanText } from "@/components/fan-ui/fan-text";
import { loadSharedCount, type Participation } from "@/app/chemi/saju/reading";
import { resultLoopCopy } from "./result-loop-copy";

/** 자랑하기 버튼 아래의 실제 공유한 사람 수. 오늘 7명 이상이면 오늘, 아니면 이번 주, 지금까지. 0명이면 아무것도 없다. */
export function SharedCount({ locale }: { locale: string }) {
  const [value, setValue] = useState<Participation>(null);
  useEffect(() => {
    const controller = new AbortController();
    void loadSharedCount(controller.signal).then(setValue).catch(() => {});
    return () => controller.abort();
  }, []);
  if (!value || value.count <= 0) return null;
  const text = resultLoopCopy(locale)[`${value.period}Shares`];
  return <FanText as="p" role="meta"><span data-chemi-shared-count="">{text.replace("{count}", value.count.toLocaleString(locale))}</span></FanText>;
}
