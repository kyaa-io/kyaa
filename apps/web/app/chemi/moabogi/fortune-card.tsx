"use client";
import { useEffect, useState } from "react";
import { FanSkeleton, FanSkeletonStatus } from "@/components/fan-ui/fan-skeleton";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { SaveResultImage } from "@/features/chemi/ui/result/save-result-image";
import { parseAppLocale } from "@/i18n/locales";
import { CARD_HEIGHT, CARD_WIDTH, renderFortuneCard } from "./card-canvas";
import { fortuneCardAlt, type FortuneCardModel } from "./card-model";
import styles from "./page.module.css";

/**
 * 몰아보기 카드. 저장할 PNG 를 먼저 그리고 그 그림을 그대로 보여 주므로 화면과 저장본이 같다.
 * 그리는 동안에도 같은 9:16 자리를 차지해 아래가 밀리지 않는다. 카드는 열릴 때 한 번 뒤집히며 나타난다.
 */
export function FortuneCard({ card, locale, loadingLabel }: { card: FortuneCardModel; locale: string; loadingLabel: string }) {
  const key = JSON.stringify(card);
  const [attempt, setAttempt] = useState(0);
  const [drawn, setDrawn] = useState<{ key: string; file: File | null; url: string | null }>();
  useEffect(() => {
    let current = true;
    let url: string | null = null;
    renderFortuneCard(JSON.parse(key) as FortuneCardModel, locale)
      .then((file) => {
        if (!current) return;
        url = URL.createObjectURL(file);
        setDrawn({ key, file, url });
      })
      .catch(() => { if (current) setDrawn({ key, file: null, url: null }); });
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [key, locale, attempt]);
  const here = drawn?.key === key ? drawn : undefined;
  const alt = fortuneCardAlt(card);
  return <>
    <figure className={styles.collectible} data-tier={card.tier}>
      {here?.url
        ? <span className={styles.collectibleArt} data-motion="reward"><img src={here.url} alt={alt} width={CARD_WIDTH} height={CARD_HEIGHT} /></span>
        : here
          // 그리지 못해도 풀이는 글로 읽을 수 있고, 아래 저장 버튼이 다시 그린다.
          ? <figcaption><FanSurface className={styles.collectibleText}><FanText role="body">{alt}</FanText></FanSurface></figcaption>
          : <><FanSkeletonStatus locale={parseAppLocale(locale)} label={loadingLabel} /><FanSkeleton shape="block" className={styles.collectibleWait} /></>}
    </figure>
    <div className={styles.saveDock}>
      <SaveResultImage primary prepared={{ file: here?.file, retry: () => { setDrawn(undefined); setAttempt(value => value + 1); } }} />
    </div>
  </>;
}
