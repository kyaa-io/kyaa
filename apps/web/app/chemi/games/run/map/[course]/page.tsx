import { notFound } from "next/navigation";
import { chemiEnabled } from "@/features/chemi/domain/availability";
import { parseAppLocale } from "@/i18n/locales";
import { COURSE_ID } from "../course-data";
import { CourseScreen } from "../course-screen";

export const dynamic = "force-dynamic";

export default async function CoursePage({ params, searchParams }: {
  params: Promise<{ course: string }>;
  searchParams: Promise<{ locale?: string }>;
}) {
  if (!chemiEnabled()) notFound();
  const [{ course }, { locale }] = await Promise.all([params, searchParams]);
  if (course !== COURSE_ID) notFound();
  return <CourseScreen locale={parseAppLocale(locale)} />;
}
