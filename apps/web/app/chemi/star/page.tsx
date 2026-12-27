import { needsCreatorChoice } from "@/features/chemi/ui/creator-choice";
import { ChemiHome } from "@/app/chemi/chemi-home";
import { ReadingCreatorPicker } from "@/features/chemi/ui/reading-creator-picker";
import { FanAction } from "@/components/fan-ui/fan-action";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import { notFound } from "next/navigation";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { chemiEnabled } from "@/features/chemi/domain/availability";
import { parseStarStep } from "@/features/chemi/domain/star-step";
import { parseAppLocale } from "@/i18n/locales";
import { StarFlow } from "./flow";

export const dynamic = "force-dynamic";
export default async function StarPage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string; locale?: string; step?: string; r?: string }>;
}) {
  if (!chemiEnabled()) notFound();
  const params = await searchParams;
  const locale = parseAppLocale(params.locale);
  // 결과 주소를 새로 열면 저장된 결과를 불러오는 동안 입장 화면이 아니라 불러오는 모양을 보인다.
  const restoring = Boolean(params.r) && parseStarStep(params.step) !== "enter";
  const catalog = (await import(`@/features/chemi/i18n/locales/${locale}/chemi.json`)).default;
  return (
    <FanAppFrame currentPath="/chemi" locale={locale} mainId="star-main">
      <ReadingCopyProvider value={catalog}>
        <FanContentContainer as="main" id="star-main">
          <div data-chemi-list-link=""><FanAction variant="text" href={`/chemi?locale=${locale}`}>← {catalog.readingUi.chemiList}</FanAction></div>
          {needsCreatorChoice(params.c, restoring) ? <><ChemiHome locale={locale} behindChoice /><ReadingCreatorPicker content="star" locale={locale} /></> : <StarFlow locale={locale} initialCharacter={params.c} restoring={restoring} />}
        </FanContentContainer>
      </ReadingCopyProvider>
    </FanAppFrame>
  );
}
