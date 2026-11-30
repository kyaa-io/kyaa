"use client";
import { useCallback, useEffect, useState } from "react";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import type catalog from "@/features/chemi/i18n/locales/ko/chemi.json";
import { CardRail } from "../tarot/card-rail";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import { FanText } from "@/components/fan-ui/fan-text";
import { useChemiNickname } from "@/features/chemi/use-chemi-nickname";
import { isTarotCharacter, tarotCharacter, tarotLines, tarotScene } from "@/features/chemi/tarot/script";
import { landscapeSrcSet } from "@/features/chemi/ui/scene-art";
import tarot from "../tarot/tarot.module.css";
import { FusionReveal } from "./fusion-reveal";
import { OverviewView, type OverviewState } from "./view";

export function OverviewFlow(props: {copy: typeof catalog; locale: string; character: string}) {
  const { ready, authenticated, login, getAccessToken } = useByUsAuth();
  const [data, setData] = useState<OverviewState>({state:"loading"});
  // 카드 오른쪽 위 '○○님'. 별명이 없거나 못 불러오면 날짜만 적는다.
  const nickname = useChemiNickname();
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
  if (data.state === "draw") {
    // 뽑기는 타로 화면의 장면 틀(촛불 방·탁자·대화 판)을 그대로 쓴다. 카드 크기와 덱 띠가 그 틀 안에서 정해진다.
    const character = isTarotCharacter(props.character) ? props.character : "changha";
    const person = tarotCharacter(character, props.locale);
    return <ReadingCopyProvider value={props.copy}>
      <div className={tarot.root}><section className={tarot.stage}>
        <div className={tarot.scene}><picture>
          <source media="(min-width: 48rem)" srcSet={landscapeSrcSet(tarotScene(character, true))} />
          <img src={tarotScene(character, false)} alt={props.copy.readingUi.candleRoom.replace("{name}", person.name)} />
        </picture></div>
        <div className={tarot.table} data-pick="">
          <CardRail onPick={pick} reduced={window.matchMedia("(prefers-reduced-motion: reduce)").matches}
            randomLabel={props.copy.readingUi.randomCard} controlsHost={controls} />
        </div>
        <div className={tarot.panel}>
          <div ref={setControls} />
          <section className={tarot.dialog} aria-live="polite">
            <div className={tarot.speaker}><FanText as="p" role="item">{person.name}</FanText></div>
            <FanText as="p" role="body">{tarotLines(character, props.locale).pick}</FanText>
          </section>
        </div>
      </section></div>
    </ReadingCopyProvider>;
  }
  const view = <OverviewView {...props} data={data} nickname={nickname} login={login} retry={() => void load()} />;
  // 결과가 열릴 때 오늘 처음이면 사주·타로·별자리가 하나로 모이는 연출을 먼저 보인다.
  return data.state === "result"
    ? <FusionReveal key={data.day} day={data.day} label={props.copy.home.overview} skipLabel={props.copy.readingUi.skip}>{view}</FusionReveal>
    : view;
}
