import { notFound } from "next/navigation";
import {
  FanAppFrame,
  FanContentContainer,
} from "@/components/fan-shell/fan-app-shell";
import { chemiEnabled } from "@/features/chemi/domain/availability";
import { parseAppLocale } from "@/i18n/locales";

import { ChemiHome } from "./chemi-home";

export const dynamic = "force-dynamic";
export default async function ChemiPage({
  searchParams,
}: {
  searchParams: Promise<{ locale?: string | string[]; tab?: string }>;
}) {
  if (!chemiEnabled()) notFound();
  const params = await searchParams;
  const locale = parseAppLocale(params.locale);
  return (
    <FanAppFrame locale={locale} currentPath="/chemi" mainId="chemi-main">
      <FanContentContainer
        as="main"
        id="chemi-main"
        tabIndex={-1}
        data-chemi-tab=""
      >
        <ChemiHome locale={locale} />
      </FanContentContainer>
    </FanAppFrame>
  );
}
