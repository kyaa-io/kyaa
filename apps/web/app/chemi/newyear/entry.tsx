"use client";

import type { AppLocale } from "@/i18n/locales";
import { useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanState } from "@/components/fan-ui/fan-state";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { BirthSheet, type BirthInput } from "../fortune/birth-sheet";
import { ChemiRequestError, saveBirth } from "../fortune/reading";
import { Under14 } from "../fortune/under-14";
import { NewYearResult, type NewYearSummary } from "./result";
import type { NewYearMonths } from "./month-detail";
import styles from "../fortune/scene.module.css";

type Catalog = typeof import("@/features/chemi/i18n/locales/ko/chemi.json");
export function NewYearEntry({ catalog, locale }: { catalog: Catalog; locale: AppLocale }) {
  const { getAccessToken, login } = useByUsAuth();
  const [state, setState] = useState<"entry" | "empty" | "locked" | "error" | "under14" | "result">("entry");
  const [busy, setBusy] = useState(false);
  const [birthOpen, setBirthOpen] = useState(false);
  const [summary, setSummary] = useState<NewYearSummary | null>(null);
  const [months, setMonths] = useState<NewYearMonths | null>(null);

  async function post(path: string, body: object, token: string | null) {
    return fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
  }

  /** 달 하나를 연다. 실패하면(값이 바뀜·잔액 부족·연결 오류) 서버의 지금 상태를 다시 읽어 화면을 맞춘다. */
  async function openMonth(month: number, cost: number) {
    try {
      const token = await getAccessToken();
      let response = await post("/api/chemi/newyear/month", { month, cost }, token);
      if (response.status === 401) { login(); return false; }
      if (!response.ok) response = await post("/api/chemi/newyear", {}, token);
      if (!response.ok) return false;
      const next: NewYearMonths | undefined = (await response.json()).months;
      if (!next) return false;
      setMonths(next);
      return next.opened.some(item => item.month === month);
    } catch {
      return false;
    }
  }

  async function read(birth?: BirthInput) {
    setBusy(true);
    try {
      const token = await getAccessToken();
      if (birth) await saveBirth(token, birth);
      const response = await post("/api/chemi/newyear", {}, token);
      if (response.status === 401) { login(); return; }
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result.birthRequired) setState("empty");
      else if (result.locked) setState("locked");
      else if (typeof result.summary?.score === "number" && result.months) {
        setSummary(result.summary);
        setMonths(result.months);
        setState("result");
      } else throw new Error();
    } catch (error) {
      setState(error instanceof ChemiRequestError && error.code === "CHEMI_UNDER_14" ? "under14" : "error");
    }
    finally { setBusy(false); setBirthOpen(false); }
  }

  if (state === "under14") return <Under14 locale={locale} />;
  if (state === "result" && summary && months) return <NewYearResult summary={summary} months={months} onOpenMonth={openMonth} catalog={catalog} locale={locale} />;

  return <div className={styles.page} data-chemi-hide-dm="">
    <div className={styles.stage} data-wide-art="">
      <picture className={styles.art}>
        <source media="(min-width: 768px)" srcSet="/chemi/newyear/pc-5x2.webp" />
        <img src="/chemi/newyear/mobile-9x4.webp" alt="" />
      </picture>
      <div className={styles.controls}>
        <FanHeading as="h1">{catalog.newyear.title}</FanHeading>
        {state === "empty" && <FanState kind="empty" title={catalog.newyear.birth} />}
        {state === "locked" && <FanState inline kind="empty" title={catalog.readingUi.unlockTime} />}
        {state === "error" && <FanState inline kind="error" title={catalog.readingUi.fortuneFailure} />}
        <FanAction variant="primary" loading={busy} onClick={() => (state === "empty" || state === "locked") ? setBirthOpen(true) : void read()}>
          {state === "locked" ? catalog.readingUi.birthTime : state === "empty" ? catalog.newyear.birth : state === "error" ? catalog.readingUi.retry : catalog.readingUi.seeReading}
        </FanAction>
      </div>
    </div>
    <BirthSheet open={birthOpen} busy={busy} error={null} onClose={() => setBirthOpen(false)} onSave={read} />
  </div>;
}
