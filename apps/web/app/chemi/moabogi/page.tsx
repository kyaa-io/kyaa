import { notFound } from "next/navigation";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { chemiEnabled, chemiPreview } from "@/features/chemi/domain/availability";
import { parseAppLocale } from "@/i18n/locales";
import { OverviewFlow } from "./flow";

export const dynamic = "force-dynamic";
export default async function OverviewPage({searchParams}: {searchParams:Promise<{locale?:string;c?:string}>}) {
  if (!chemiEnabled() || !chemiPreview()) notFound();
  const params = await searchParams;
  const locale = parseAppLocale(params.locale);
  const character = ["elina","yuna","dosa"].includes(params.c ?? "") ? params.c! : "changha";
  const copy = (await import(`@/features/chemi/i18n/locales/${locale}/chemi.json`)).default;
  return <FanAppFrame currentPath="/chemi" locale={locale} mainId="overview-main">
    <FanContentContainer as="main" id="overview-main"><FanHeading as="h1">{copy.home.overview}</FanHeading>
      <OverviewFlow locale={locale} character={character} copy={copy} />
    </FanContentContainer></FanAppFrame>;
}
