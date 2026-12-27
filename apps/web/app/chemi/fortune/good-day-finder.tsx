"use client";
import { useEffect, useState } from "react";
import { MileageAmount, MileageText } from "@/components/fan-ui/mileage-amount";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanNumber } from "@/components/fan-ui/fan-number";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanValueBar } from "@/components/fan-ui/fan-value-bar";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { calendarLabel } from "@/features/chemi/i18n/calendar-label";
import { ReadingText, useReadingCopy } from "@/features/chemi/i18n/reading-ui";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import type { AppLocale } from "@/i18n/locales";
import { voiced } from "./deep/copy";
import { DateShortage } from "./date-shortage";
import { fortuneCharacters, type FortuneCharacterId } from "./lines";
import styles from "./result.module.css";

/** 목적 = 하루 운세 분야. 이름은 분야별 풀이와 같은 낱말을 쓴다. */
const purposes = [["love", "love"], ["work", "work"], ["money", "money"], ["people", "people"], ["fandom", "fandom"]] as const;
type Purpose = (typeof purposes)[number][0];
export type GoodDays = { purpose: Purpose; from: string; to: string; days: { day: string; score: number; total: number }[] };

/** 서버가 저장한 좋은 날 결과인지 확인한다. 모양이 다르면 보여 주지 않는다. */
export function parseGoodDays(body: { result?: unknown }): GoodDays | null {
  const result = body.result as Partial<GoodDays> | undefined;
  return result && purposes.some(([key]) => key === result.purpose) && Array.isArray(result.days) && result.days.length > 0
    && result.days.every((row) => typeof row?.day === "string" && Number.isInteger(row.score))
    ? result as GoodDays
    : null;
}

export function GoodDayResult({ result, character, locale }: { result: GoodDays; character: string; locale: AppLocale }) {
  const t = useReadingCopy();
  const voice = fortuneCharacters.some(({ id }) => id === character) ? character as FortuneCharacterId : "changha";
  const label = t(purposes.find(([key]) => key === result.purpose)![1]);
  const date = (day: string) => calendarLabel(locale, day, { calendar: "gregory", month: "long", day: "numeric", weekday: "short" });
  return (
    <div aria-live="polite" className={styles.goodDays}>
      <ol>
        {result.days.map((row) => (
          <li key={row.day} data-row="">
            <FanText as="strong" role="item">{date(row.day)}</FanText>
            <FanNumber locale={locale} value={row.score} />
            <FanValueBar label={label} value={row.score} />
          </li>
        ))}
      </ol>
      <div className={styles.goodDaySay}>
        <FanText as="strong" role="item">{t("theirWords", { name: creatorName(character, locale) })}</FanText>
        <FanText as="p" role="body">{t(voiced("sayGoodDay", voice), { area: label, date: date(result.days[0]!.day) })}</FanText>
      </div>
    </div>
  );
}

export function GoodDayFinder({ character, locale }: { character: string; locale: string }) {
  const t = useReadingCopy();
  const { getAccessToken } = useByUsAuth();
  const [purpose, setPurpose] = useState<Purpose>("love");
  const [standardPrice, setStandardPrice] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [quote, setQuote] = useState<{ price: number; balance: number; topupPath?: string }>();
  const [saved, setSaved] = useState<GoodDays>();
  useEffect(() => {
    // 충전하고 돌아오면 주소의 goodday 로 고르던 목적을 되살리고 이 패널로 내려간다.
    const restored = purposes.find(([key]) => key === new URLSearchParams(window.location.search).get("goodday"));
    if (restored) {
      setPurpose(restored[0]);
      document.getElementById("fortune-goodday")?.scrollIntoView?.({ block: "center" });
    }
    const controller = new AbortController();
    void fetch("/api/chemi/fortune/goodday", { signal: controller.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => {
        if (!controller.signal.aborted && Number.isSafeInteger(data?.price) && data.price >= 0) setStandardPrice(data.price);
      }).catch(() => {});
    return () => controller.abort();
  }, []);
  function reset(next: Purpose) {
    setPurpose(next);
    setQuote(undefined);
    setSaved(undefined);
    setError(false);
  }
  /** 되살린 주소(?goodday=)가 있으면 새로 고쳐도 지금 고른 목적이 남도록 같은 자리에서 값만 바꾼다. 주소를 쌓지 않는다. */
  function keepPurposeInUrl(next: Purpose) {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("goodday")) return;
    url.searchParams.set("goodday", next);
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }
  function topupHref(path: string) {
    const back = new URL(window.location.href);
    back.searchParams.set("goodday", purpose);
    back.hash = "fortune-goodday";
    return `${path}?${new URLSearchParams({ returnTo: back.pathname + back.search + back.hash, character })}`;
  }
  async function request(confirm: boolean) {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch("/api/chemi/fortune/goodday", {
        method: "POST",
        headers: { Authorization: `Bearer ${await getAccessToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ character, purpose, confirm }),
      });
      const body = await response.json();
      if (!response.ok || !Number.isSafeInteger(body.price) || !Number.isSafeInteger(body.balance)) throw Error();
      const result = parseGoodDays(body);
      if (body.readingId && !result) throw Error();
      setQuote(body);
      setSaved(result ?? undefined);
    } catch {
      setError(true);
      setQuote(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section id="fortune-goodday" className={`${styles.panel} ${styles.purchase}`}>
      <FanHeading as="h2">{t("goodDay")}{standardPrice !== undefined && <> · <MileageAmount value={standardPrice} locale={locale} /></>}</FanHeading>
      <FanTabs
        variant="chip"
        className={styles.goodDayChips}
        label={t("goodDay")}
        current={purpose}
        items={purposes.map(([key, label]) => ({ key, label: t(label), immediate: true, onSelect: () => { if (!busy) { reset(key); keepPurposeInUrl(key); } } }))}
      />
      {error && <p role="alert"><ReadingText id="goodDayFailure" /></p>}
      {saved ? (
        <GoodDayResult result={saved} character={character} locale={locale as AppLocale} />
      ) : quote ? (
        <div aria-live="polite">
          <p><MileageText template={t("priceBalance")} locale={locale} amounts={{ price: { value: quote.price }, balance: { value: quote.balance } }} /></p>
          {quote.balance >= quote.price ? (
            <>
              <p><MileageText template={t("afterPurchase")} locale={locale} amounts={{ balance: { value: quote.balance - quote.price } }} /></p>
              <div className={`${styles.purchaseActions} ${styles.purchaseConfirm}`}>
                <FanAction variant="primary" size="lg" disabled={busy} onClick={() => request(true)}>
                  <MileageText template={t("goodDayOpen")} locale={locale} amounts={{ price: { value: quote.price } }} />
                </FanAction>
                <FanAction variant="text" disabled={busy} onClick={() => reset(purpose)}><ReadingText id="cancel" /></FanAction>
              </div>
            </>
          ) : (
            <DateShortage
              topupHref={quote.topupPath ? topupHref(quote.topupPath) : undefined}
              shortBy={quote.price - quote.balance}
              locale={locale}
              busy={busy}
              onCancel={() => reset(purpose)}
            />
          )}
        </div>
      ) : (
        <FanAction disabled={busy} onClick={() => request(false)}>{t("price")}</FanAction>
      )}
    </section>
  );
}
