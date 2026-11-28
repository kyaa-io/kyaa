import { notFound } from "next/navigation";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { chemiEnabled } from "@/features/chemi/domain/availability";
import type { PersonalityCopy } from "@/features/chemi/personality/copy";
import { parseAppLocale } from "@/i18n/locales";
import { TypeScreen } from "./type-screen";

export const dynamic = "force-dynamic";

export default async function TypePage({ searchParams }: { searchParams: Promise<{ locale?: string | string[] }> }) {
  if (!chemiEnabled()) notFound();
  const locale = parseAppLocale((await searchParams).locale);
  const pack = (await import(`@/features/chemi/i18n/locales/${locale}/personality.json`)).default as Partial<PersonalityCopy> & Pick<PersonalityCopy, "ui" | "quiz">;
  // 궁합 문장은 한국어·영어만 갖췄다. 다른 언어는 영어 묶음을 쓴다.
  const match = pack.match ?? (await import("@/features/chemi/i18n/locales/en/personality.json")).default.match;
  const listLabel = (await import(`@/features/chemi/i18n/locales/${locale}/chemi.json`)).default.readingUi.chemiList as string;
  return (
    <FanAppFrame currentPath="/chemi" locale={locale} mainId="type-main">
      <FanContentContainer as="main" id="type-main">
        <div data-chemi-list-link=""><FanAction variant="text" href={`/chemi?locale=${locale}`}>← {listLabel}</FanAction></div>
        <TypeScreen locale={locale} copy={{ ui: pack.ui, quiz: pack.quiz, match }} />
      </FanContentContainer>
    </FanAppFrame>
  );
}
