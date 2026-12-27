import { notFound } from "next/navigation";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { chemiEnabled, chemiPreview } from "@/features/chemi/domain/availability";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import { needsCreatorChoice } from "@/features/chemi/ui/creator-choice";
import { ChemiHome } from "@/app/chemi/chemi-home";
import { ReadingCreatorPicker } from "@/features/chemi/ui/reading-creator-picker";
import { parseAppLocale } from "@/i18n/locales";
import { OverviewFlow } from "./flow";
import styles from "./page.module.css";

export const dynamic = "force-dynamic";
export default async function OverviewPage({searchParams}: {searchParams:Promise<{locale?:string;c?:string}>}) {
  if (!chemiEnabled() || !chemiPreview()) notFound();
  const params = await searchParams;
  const locale = parseAppLocale(params.locale);
  const copy = (await import(`@/features/chemi/i18n/locales/${locale}/chemi.json`)).default;
  return <FanAppFrame currentPath="/chemi" locale={locale} mainId="overview-main">
    <FanContentContainer as="main" id="overview-main">
      <div data-chemi-list-link=""><FanAction variant="text" href={`/chemi?locale=${locale}`}>← {copy.readingUi.chemiList}</FanAction></div>
      {needsCreatorChoice(params.c, false)
        // 다른 풀이처럼 최애를 먼저 고른다.
        ? <ReadingCopyProvider value={copy}><><ChemiHome locale={locale} behindChoice /><ReadingCreatorPicker content="moabogi" locale={locale} /></></ReadingCopyProvider>
        : <div className={styles.page}>
          <FanHeading as="h1">{copy.home.overview}</FanHeading>
          <OverviewFlow locale={locale} character={params.c!} copy={copy} />
        </div>}
    </FanContentContainer></FanAppFrame>;
}
