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
import styles from "../fortune/scene.module.css";

type Catalog = typeof import("@/features/chemi/i18n/locales/ko/chemi.json");
export function NewYearEntry({ catalog, locale }: { catalog: Catalog; locale: AppLocale }) {
  const { getAccessToken, login } = useByUsAuth();
  const [state, setState] = useState<"entry" | "empty" | "locked" | "error" | "under14" | "result">("entry");
  const [busy, setBusy] = useState(false);
  const [birthOpen, setBirthOpen] = useState(false);
  const [summary, setSummary] = useState<NewYearSummary | null>(null);

  async function read(birth?: BirthInput) {
    setBusy(true);
    try {
      const token = await getAccessToken();
      if (birth) await saveBirth(token, birth);
      const response = await fetch("/api/chemi/newyear", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({}),
      });
      if (response.status === 401) { login(); return; }
      if (!response.ok) throw new Error();
      const result = await response.json();
      if (result.birthRequired) setState("empty");
      else if (result.locked) setState("locked");
      else if (typeof result.summary?.score === "number") {
        setSummary(result.summary);
        setState("result");
      } else throw new Error();
    } catch (error) {
      setState(error instanceof ChemiRequestError && error.code === "CHEMI_UNDER_14" ? "under14" : "error");
    }
    finally { setBusy(false); setBirthOpen(false); }
  }

  if (state === "under14") return <Under14 locale={locale} />;
  if (state === "result" && summary) return <NewYearResult summary={summary} catalog={catalog} locale={locale} />;

  return <div className={styles.page} data-chemi-hide-dm="">
    <div className={styles.stage} data-wide-art="">
      <picture className={styles.art}>
        <source media="(min-width: 768px)" srcSet="/chemi/newyear/pc-5x2.webp" />
        <img src="/chemi/newyear/mobile-9x4.webp" alt="" />
      </picture>
      <div className={styles.controls}>
        <FanHeading as="h1">{catalog.newyear.title}</FanHeading>
        {state === "entry" && <p>{catalog.home.saju} · {catalog.home.zodiac} · 2027</p>}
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
