import codeBaseline from "../../../../../scripts/design-lint-baseline.json";
import screenBaseline from "../../../../../scripts/ds-runtime-lint-baseline.json";
import { DesignSystemScreen, type DesignTab, type LintDebt } from "../../../features/design-system/ui/design-system-screen";

const TABS: readonly DesignTab[] = ["tokens", "components", "rules", "screen-lint"];

// The baselines are the frozen lint debt in the repository. Only their totals go to the browser.
function lintDebt(): LintDebt {
  const byScreen: Record<string, number> = {};
  for (const [key, count] of Object.entries(screenBaseline.keys as Record<string, number>)) {
    const [screen, width] = key.split("|");
    byScreen[`${screen}@${width}`] = (byScreen[`${screen}@${width}`] ?? 0) + count;
  }
  return {
    code: { total: Object.values(codeBaseline.rules as Record<string, number>).reduce((sum, n) => sum + n, 0), byRule: codeBaseline.rules as Record<string, number> },
    screen: { total: screenBaseline.total, generatedAt: screenBaseline.generatedAt, byScreen },
  };
}

export default async function AdminDesignPage({ searchParams }: { searchParams: Promise<{ lang?: string; tab?: string }> }) {
  const { lang, tab } = await searchParams;
  const initialTab = TABS.find((item) => item === tab) ?? "tokens";
  return <DesignSystemScreen locale={lang === "en" ? "en" : "ko"} initialTab={initialTab} debt={lintDebt()} />;
}
