"use client";

import { useEffect, useState } from "react";
import { FanText } from "@/components/fan-ui/fan-text";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { useReadingCopy } from "@/features/chemi/i18n/reading-ui";
import styles from "./ask-count.module.css";

/**
 * 결과 주 버튼('이 결과로 질문하기') 옆에 보이는 남은 질문 수(시트 04-3 · 10, K-4f2dc9 — 사주·운세·별자리·타로 4종 같은 표시).
 * 질문하기를 열 수 있는 내 결과에서만 서버에 묻는다. 모르면 null(배지를 그리지 않는다).
 */
export function useAskLeft(readingId: string | null | undefined, character: string, askable: boolean) {
  const { authenticated, getAccessToken } = useByUsAuth();
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!askable || !readingId || !authenticated) return;
    const controller = new AbortController();
    void (async () => {
      const response = await fetch(`/api/chemi/ask?r=${encodeURIComponent(readingId)}&c=${character}`, {
        headers: { Authorization: `Bearer ${await getAccessToken()}` },
        signal: controller.signal,
      });
      if (!response.ok) return;
      const { left } = (await response.json()) as { left?: unknown };
      if (!controller.signal.aborted && typeof left === "number") setLeft(left);
    })().catch(() => {});
    return () => controller.abort();
  }, [askable, readingId, authenticated, character, getAccessToken]);
  return left;
}

/** 주 버튼 안 남은 질문 수 배지. */
export function AskCount({ left }: { left: number | null }) {
  const uiText = useReadingCopy();
  if (left === null) return null;
  return <FanText role="meta" className={styles.askCount}>{uiText("askCount", { count: left })}</FanText>;
}
