"use client";

import { useState } from "react";
import { AdminAccessState } from "../../../components/admin/admin-access-state";
import { AdminOperationsShell, type AdminLocale } from "../../../components/admin/operations-shell";
import { useAdminSession } from "../../../components/admin/use-admin-session";
import { FanHeading } from "../../../components/fan-ui/fan-heading";
import { FanTabs } from "../../../components/fan-ui/fan-tabs";
import { FanText } from "../../../components/fan-ui/fan-text";
import designTokens from "../../../design-tokens/generated/tokens.json";
import lintCatalog from "../../../design-tokens/generated/lint-catalog.json";
import guide from "../component-guide.json";
import { DesignComponents } from "./design-system-components";
import { DesignRules, DesignScreenLint } from "./design-system-rules";
import { DesignTokens } from "./design-system-tokens";
import styles from "./design-system.module.css";

export type DesignTab = "tokens" | "components" | "rules" | "screen-lint";
export type LintDebt = {
  code: { total: number; byRule: Record<string, number> };
  screen: { total: number; generatedAt: string; byScreen: Record<string, number> };
};

const copy = {
  ko: { title: "디자인 시스템", tabs: "디자인 시스템 보기", tokens: "토큰", components: "부품", rules: "코드 규칙", screenLint: "화면 린트", tokenCount: "토큰", componentCount: "부품", ruleCount: "규칙" },
  en: { title: "Design system", tabs: "Design system views", tokens: "Tokens", components: "Components", rules: "Code rules", screenLint: "Screen lint", tokenCount: "tokens", componentCount: "components", ruleCount: "rules" },
} as const;

export function DesignSystemScreen({ locale, initialTab, debt }: { locale: AdminLocale; initialTab: DesignTab; debt: LintDebt }) {
  const session = useAdminSession();
  const [tab, setTab] = useState<DesignTab>(initialTab);
  if (session.status !== "authorized") return <AdminAccessState status={session.status} locale={locale} />;
  const t = copy[locale];
  const href = (key: DesignTab) => `/admin/design?tab=${key}${locale === "en" ? "&lang=en" : ""}`;
  const items = ([["tokens", t.tokens], ["components", t.components], ["rules", t.rules], ["screen-lint", t.screenLint]] as const)
    .map(([key, label]) => ({ key, label, href: href(key), shallowReplace: true, onSelect: () => setTab(key) }));
  const format = new Intl.NumberFormat(locale);
  return <AdminOperationsShell locale={locale} adminRole={session.admin.role}>
    <div className={styles.page}>
      <div className={styles.head}>
        <FanHeading as="h1">{t.title}</FanHeading>
        <FanText as="p" role="meta">{`${t.tokenCount} ${format.format(designTokens.tokens.length)} · ${t.componentCount} ${guide.components.length} · ${t.ruleCount} ${lintCatalog.rules.length + lintCatalog.screenRules.length}`}</FanText>
      </div>
      <FanTabs variant="underline" label={t.tabs} current={tab} items={items} />
      {tab === "tokens" ? <DesignTokens locale={locale} /> : null}
      {tab === "components" ? <DesignComponents locale={locale} /> : null}
      {tab === "rules" ? <DesignRules locale={locale} debt={debt.code} /> : null}
      {tab === "screen-lint" ? <DesignScreenLint locale={locale} debt={debt.screen} /> : null}
    </div>
  </AdminOperationsShell>;
}
