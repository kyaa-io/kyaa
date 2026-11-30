import { ScheduleDetail } from "@/features/schedules/ui/schedule-detail";
import { parseAppLocale } from "@/i18n/locales";
import { notFound } from "next/navigation";
import { uuid } from "@/features/schedules/domain/participation";
import { StructuredDataScript } from "@/seo/structured-data-script";
import { loadSeoConcert } from "@/server/seo/public-content";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ locale?: string }> }) {
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const locale = parseAppLocale((await searchParams).locale);
  const concert = await loadSeoConcert(id, locale);
  return <>
    {concert && <StructuredDataScript id="byus-concert-structured-data" data={concert} />}
    <ScheduleDetail id={id} locale={locale} />
  </>;
}
