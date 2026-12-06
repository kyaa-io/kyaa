"use client";

import { MileageText } from "@/components/fan-ui/mileage-amount";
import { useEffect, useState } from "react";
import { FanText } from "@/components/fan-ui/fan-text";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import type { HomeCopy } from "./home";
import styles from "./home.module.css";
import { chemiKey, freshChemiRead, readChemi } from "./chemi-read";

import { formatExtraGameCost } from "@/features/chemi/ui/extra-play-copy";

type Lobby = { freeRemaining: number; extraCost: number };

export function GameStatusChip({ game, copy, locale }: { game: "pair" | "run"; copy: HomeCopy; locale: string }) {
  const { authenticated, ready, user, getAccessToken } = useByUsAuth();
  const owner = user?.id;
  const mode = game === "pair" ? "match" : "run";
  const key = owner ? chemiKey(owner, "games", mode, "lobby") : undefined;
  const [fetched, setFetched] = useState<{ key: string; lobby: Lobby }>();
  // 탭을 오가며 다시 붙은 칩은 저장소의 새 값을 바로 보여 주고 다시 읽지 않는다.
  const stored = key && ready && authenticated ? freshChemiRead<Lobby>(key) : undefined;
  const lobby = stored ?? (fetched && fetched.key === key ? fetched.lobby : undefined);
  useEffect(() => {
    if (!ready || !authenticated || !key || freshChemiRead(key)) return;
    const controller = new AbortController();
    readChemi(key, async (signal) => {
      const token = await getAccessToken();
      if (!token) throw new Error("no token");
      const response = await fetch(`/api/chemi/games?game=${mode}`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ action: "lobby" }),
        signal,
      });
      if (!response.ok) throw new Error(String(response.status));
      return await response.json() as Lobby;
    }, controller.signal).then((value) => {
      if (!controller.signal.aborted) setFetched({ key, lobby: value });
    }).catch(() => {});
    return () => controller.abort();
  }, [ready, authenticated, key, getAccessToken, mode]);
  if (!authenticated || !lobby) return null;
  const { freeRemaining, extraCost } = lobby;
  const label = freeRemaining > 0 ? copy.playsLeft.replace("{n}", String(freeRemaining))
    : extraCost > 0 ? copy.extraCost.replace("{n}", formatExtraGameCost(extraCost, locale)) : copy.playsDone;
  const shown = freeRemaining <= 0 && extraCost > 0
    ? <MileageText template={copy.extraCost} locale={locale} amounts={{ n: { value: extraCost } }} />
    : label;
  return <FanText role="label" className={styles.statusChip} title={label}>{shown}</FanText>;
}
