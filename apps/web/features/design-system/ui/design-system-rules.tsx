"use client";

import { useEffect, useState } from "react";
import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import type { AdminLocale } from "../../../components/admin/operations-shell";
import { FanAction } from "../../../components/fan-ui/fan-action";
import { FanSectionHeader } from "../../../components/fan-ui/fan-heading";
import { FanNumber } from "../../../components/fan-ui/fan-number";
import { FanSkeletonRows } from "../../../components/fan-ui/fan-skeleton";
import { FanState } from "../../../components/fan-ui/fan-state";
import { FanSurface } from "../../../components/fan-ui/fan-surface";
import { FanTag } from "../../../components/fan-ui/fan-tag";
import { FanText } from "../../../components/fan-ui/fan-text";
import lintCatalog from "../../../design-tokens/generated/lint-catalog.json";
import { latestScreenLintSchema, type LatestScreenLint } from "../domain/screen-lint-summary";
import type { LintDebt } from "./design-system-screen";
import styles from "./design-system.module.css";

const copy = {
  ko: {
    codeDebt: "코드 린트 기준선", screenRules: "화면 린트 규칙", fail: "실패", count: "집계", bad: "틀린 예", good: "맞는 예", left: "남은 수",
    baseline: "화면 린트 기준선", latest: "최근 DEV 실행", screen: "화면", total: "합계", added: "새 위반", openRun: "실행 기록",
    none: "아직 DEV 실행 기록이 없어요", error: "최근 실행을 불러오지 못했어요", retry: "다시 시도", at: "기준",
  },
  en: {
    codeDebt: "Code lint baseline", screenRules: "Screen lint rules", fail: "Fails", count: "Counts", bad: "Wrong", good: "Right", left: "Left",
    baseline: "Screen lint baseline", latest: "Latest DEV run", screen: "Screen", total: "Total", added: "New", openRun: "Run log",
    none: "No DEV run recorded yet", error: "Could not load the latest run", retry: "Try again", at: "as of",
  },
} as const;

// DESIGN.md 8장 날짜 형식(2026.11.08 13:47), 한국 시각.
const date = (value: string) => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Seoul" }).formatToParts(new Date(value)).map((p) => [p.type, p.value]));
  return `${parts.year}.${parts.month}.${parts.day} ${parts.hour}:${parts.minute}`;
};

export function DesignRules({ locale, debt }: { locale: AdminLocale; debt: LintDebt["code"] }) {
  const t = copy[locale];
  const rules = [...lintCatalog.rules].sort((a, b) => (debt.byRule[b.id] ?? 0) - (debt.byRule[a.id] ?? 0));
  return <div className={styles.sections}>
    <section className={styles.section} aria-labelledby="rules-code">
      <FanSectionHeader id="rules-code" title={t.codeDebt} />
      <FanNumber value={debt.total} size="lg" locale={locale} />
      <FanSurface appearance="list" as="div">
        <ul className={styles.rows}>
          {rules.map((rule) => <li key={rule.id} data-row className={styles.ruleRow}>
            <div className={styles.ruleHead}>
              <code className={styles.code}>{rule.id}</code>
              <FanTag tone={rule.sev === "fail" ? "fan" : "neutral"} size="sm">{rule.sev === "fail" ? t.fail : t.count}</FanTag>
              <FanText role="meta">{`${t.left} ${new Intl.NumberFormat(locale).format(debt.byRule[rule.id] ?? 0)}`}</FanText>
            </div>
            <FanText as="p" role="body">{rule.note}</FanText>
            {"bad" in rule && rule.bad ? <dl className={styles.examples}>
              <div><dt><FanText role="label">{t.bad}</FanText></dt><dd><code className={styles.value}>{rule.bad}</code></dd></div>
              <div><dt><FanText role="label">{t.good}</FanText></dt><dd><code className={styles.value}>{rule.good}</code></dd></div>
            </dl> : null}
          </li>)}
        </ul>
      </FanSurface>
    </section>
    <section className={styles.section} aria-labelledby="rules-screen">
      <FanSectionHeader id="rules-screen" title={t.screenRules} />
      <FanSurface appearance="list" as="div">
        <ul className={styles.rows}>
          {lintCatalog.screenRules.map((rule) => <li key={rule.id} data-row className={styles.ruleRow}>
            <div className={styles.ruleHead}><code className={styles.code}>{rule.id}</code></div>
            <FanText as="p" role="body">{rule.note}</FanText>
          </li>)}
        </ul>
      </FanSurface>
    </section>
  </div>;
}

type RunState = { status: "loading" } | { status: "error" } | { status: "ready"; data: LatestScreenLint };

function useLatestRun(attempt: number): RunState {
  const { getAccessToken } = usePrivy();
  const [state, setState] = useState<RunState>({ status: "loading" });
  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const token = await getAccessToken();
        const response = await fetch("/api/admin/design/screen-lint", { headers: { authorization: `Bearer ${token ?? ""}` }, cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error(String(response.status));
        const data = latestScreenLintSchema.parse(await response.json());
        if (!controller.signal.aborted) setState({ status: "ready", data });
      } catch {
        if (!controller.signal.aborted) setState({ status: "error" });
      }
    })();
    return () => controller.abort();
  }, [getAccessToken, attempt]);
  return state;
}

export function DesignScreenLint({ locale, debt }: { locale: AdminLocale; debt: LintDebt["screen"] }) {
  const t = copy[locale];
  const [attempt, setAttempt] = useState(0);
  const state = useLatestRun(attempt);
  const latest = state.status === "ready" ? state.data.run : null;
  const screens = [...new Set([...Object.keys(debt.byScreen), ...Object.keys(latest?.summary.byScreen ?? {})].map((key) => key.split("@")[0]))].sort();
  const format = new Intl.NumberFormat(locale);
  const cell = (counts: Record<string, number> | undefined, key: string) => counts ? format.format(counts[key] ?? 0) : "–";
  return <div className={styles.sections}>
    <section className={styles.section} aria-labelledby="screen-latest">
      <FanSectionHeader id="screen-latest" title={t.latest} />
      {state.status === "loading" ? <FanSkeletonRows rows={2} variant="plain" /> : null}
      {state.status === "error" ? <FanState kind="error" inline compact title={t.error} actions={<FanAction variant="neutral" size="sm" onClick={() => setAttempt((n) => n + 1)}>{t.retry}</FanAction>} /> : null}
      {state.status === "ready" && !latest ? <FanState kind="empty" title={t.none} /> : null}
      {latest ? <div className={styles.runLine}>
        <FanNumber value={latest.summary.total} size="lg" locale={locale} />
        <FanText role="meta">{`${t.added} ${format.format(latest.summary.newCount)} · ${date(latest.summary.generatedAt)} · ${latest.sha.slice(0, 9)}`}</FanText>
        <FanAction variant="text" size="sm" href={latest.url} external target="_blank">{t.openRun}</FanAction>
      </div> : null}
    </section>
    <section className={styles.section} aria-labelledby="screen-baseline">
      <FanSectionHeader id="screen-baseline" title={t.baseline} />
      <div className={styles.runLine}>
        <FanNumber value={debt.total} size="lg" locale={locale} />
        <FanText role="meta">{`${date(debt.generatedAt)} ${t.at}`}</FanText>
      </div>
      <FanSurface appearance="list" as="div">
        <div className={styles.tableScroll} role="region" aria-label={t.baseline} tabIndex={0}>
          <table className={styles.table}>
            <thead><tr>
              <th scope="col"><FanText role="label">{t.screen}</FanText></th>
              <th scope="col"><FanText role="label">390</FanText></th>
              <th scope="col"><FanText role="label">1440</FanText></th>
              {latest ? <><th scope="col"><FanText role="label">{`${t.latest} 390`}</FanText></th><th scope="col"><FanText role="label">{`${t.latest} 1440`}</FanText></th></> : null}
            </tr></thead>
            <tbody>{screens.map((screen) => <tr key={screen}>
              <th scope="row"><code className={styles.code}>{screen}</code></th>
              <td><FanText role="meta">{cell(debt.byScreen, `${screen}@390`)}</FanText></td>
              <td><FanText role="meta">{cell(debt.byScreen, `${screen}@1440`)}</FanText></td>
              {latest ? <><td><FanText role="meta">{cell(latest.summary.byScreen, `${screen}@390`)}</FanText></td><td><FanText role="meta">{cell(latest.summary.byScreen, `${screen}@1440`)}</FanText></td></> : null}
            </tr>)}</tbody>
          </table>
        </div>
      </FanSurface>
    </section>
  </div>;
}
