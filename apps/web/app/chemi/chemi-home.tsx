import { christmasAvailable } from "@/features/chemi/domain/christmas-season";
import { newYearAvailable } from "@/features/chemi/domain/newyear-season";
import { chemiPreview, chemiWeeklyRankingsEnabled } from "@/features/chemi/domain/availability";
import type { AppLocale } from "@/i18n/locales";

import { getMatchPhotos } from "./games/match/photos";
import { ChemiHomeTabs } from "./home-tabs";

/** 케미 입구 화면. 입구 주소와, 최애 고르기 창 뒤에 깔리는 배경이 같은 화면을 쓴다. */
export async function ChemiHome({ locale, behindChoice }: { locale: AppLocale; behindChoice?: boolean }) {
  const { home: copy, newyear, readingUi } = (
    await import(`@/features/chemi/i18n/locales/${locale}/chemi.json`)
  ).default;
  const preview = chemiPreview();
  const home = (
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
  );
  // 최애 고르기 창 뒤에 깔릴 때는 풀이 화면의 '← 케미 목록으로' 줄을 숨긴다(home.module.css).
  return behindChoice ? <div data-chemi-choice-backdrop="">{home}</div> : home;
}
