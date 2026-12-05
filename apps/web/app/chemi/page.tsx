import { christmasAvailable } from "@/features/chemi/domain/christmas-season";
import { newYearAvailable } from "@/features/chemi/domain/newyear-season";
import { notFound } from "next/navigation";
import {
  FanAppFrame,
  FanContentContainer,
} from "@/components/fan-shell/fan-app-shell";
import { chemiEnabled, chemiPreview, chemiWeeklyRankingsEnabled } from "@/features/chemi/domain/availability";
import { parseAppLocale } from "@/i18n/locales";

import { getMatchPhotos } from "./games/match/photos";
import { ChemiHomeTabs } from "./home-tabs";

export const dynamic = "force-dynamic";
export default async function ChemiPage({
  searchParams,
}: {
  searchParams: Promise<{ locale?: string | string[]; tab?: string }>;
}) {
  if (!chemiEnabled()) notFound();
  const params = await searchParams;
  const locale = parseAppLocale(params.locale);
  const { home: copy, newyear, readingUi } = (
    await import(`@/features/chemi/i18n/locales/${locale}/chemi.json`)
  ).default;
  const preview = chemiPreview();
  return (
    <FanAppFrame locale={locale} currentPath="/chemi" mainId="chemi-main">
      <FanContentContainer
        as="main"
        id="chemi-main"
        tabIndex={-1}
        data-chemi-tab=""
      >
        <ChemiHomeTabs
          seasonalTitle={newYearAvailable(preview) ? newyear.title : undefined}
          christmas={christmasAvailable(preview)}
          matchAvailable={Boolean(getMatchPhotos())}
          preview={preview}
          weeklyRankings={chemiWeeklyRankingsEnabled()}
          copy={copy}
          choiceLabels={{ todayFortune: readingUi.todayFortune, favorite: readingUi.favorite, close: readingUi.close }}
          locale={locale}
        />
      </FanContentContainer>
    </FanAppFrame>
  );
}
