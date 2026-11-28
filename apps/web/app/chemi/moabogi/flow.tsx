"use client";
import { useCallback, useEffect, useState } from "react";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import type catalog from "@/features/chemi/i18n/locales/ko/chemi.json";
import { CardRail } from "../tarot/card-rail";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import { OverviewView, type OverviewState } from "./view";

export function OverviewFlow(props: {copy: typeof catalog; locale: string; character: string}) {
  const { ready, authenticated, login, getAccessToken } = useByUsAuth();
  const [data, setData] = useState<OverviewState>({state:"loading"});
  const load = useCallback(async (signal?: AbortSignal) => {
    if (!ready) return;
    if (!authenticated) return setData({state:"auth"});
    setData({state:"loading"});
    try {
      const token = await getAccessToken();
      const params = new URLSearchParams({c:props.character,locale:props.locale});
      const response = await fetch(`/api/chemi/overview?${params}`, {headers:{Authorization:`Bearer ${token}`},signal});
      const next = response.ok ? await response.json() : {state:response.status === 401 ? "auth" : "error"};
      if (!signal?.aborted) setData(next);
    } catch { if (!signal?.aborted) setData({state:"error"}); }
  }, [ready,authenticated,getAccessToken,props.character,props.locale]);
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  const [controls, setControls] = useState<HTMLDivElement | null>(null);
  async function pick(position: number) {
    setData({state:"loading"});
    try {
      const token = await getAccessToken();
      if (!token) return setData({state:"auth"});
      const response = await fetch("/api/chemi/readings", {method:"POST",
        headers:{Authorization:`Bearer ${token}`,"content-type":"application/json"},
        body:JSON.stringify({character:props.character,content:"tarot",kind:"daily",position})});
      if (!response.ok) throw Error("draw");
      await load();
    } catch { setData({state:"error"}); }
  }
  if (data.state === "draw") return <ReadingCopyProvider value={props.copy}>
    <CardRail onPick={pick} reduced={window.matchMedia("(prefers-reduced-motion: reduce)").matches}
      randomLabel={props.copy.readingUi.randomCard} controlsHost={controls} /><div ref={setControls} />
  </ReadingCopyProvider>;
  return <OverviewView {...props} data={data} login={login} retry={() => void load()} />;
}
