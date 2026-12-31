import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { dailyTabEnabled } from "@/features/daily/domain/availability";
import { dailyCategorySchema } from "@/features/daily/domain/daily";
import { DailyScreen } from "@/features/daily/ui/daily-screen";
import { dailyCopy } from "@/i18n/catalogs/features__daily";
import { parseAppLocale } from "@/i18n/locales";
import { celebritySlugSchema } from "@/features/fanpage/domain/community";

export const dynamic = "force-dynamic";
type Props = { searchParams: Promise<{ locale?: string | string[]; creator?: string | string[]; category?: string | string[] }> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  return { title: `${dailyCopy(parseAppLocale((await searchParams).locale))("title")} | kyaa` };
}

export default async function DailyPage({ searchParams }: Props) {
  if (!dailyTabEnabled()) notFound();
  const params = await searchParams;
  const locale = parseAppLocale(params.locale);
  const creator = celebritySlugSchema.safeParse(params.creator);
  const category = dailyCategorySchema.safeParse(params.category);
  return <FanAppFrame locale={locale} currentPath="/daily" mainId="daily-main">
    <FanContentContainer as="main" id="daily-main" tabIndex={-1}>
      <DailyScreen locale={locale} creator={creator.success ? creator.data : null} category={category.success ? category.data : null} />
    </FanContentContainer>
  </FanAppFrame>;
}
