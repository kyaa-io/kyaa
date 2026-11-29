import { FanRouteSkeleton } from "@/components/fan-ui/fan-route-skeleton";
import type { Metadata } from "next";
import { parseAppLocale } from "@/i18n/locales";
import { Suspense } from "react";
import { KyaaWaveParticipationScreen } from "@/features/connect/kyaa-wave-participation-screen";

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ locale?: string }> }): Promise<Metadata> {
  const ko = parseAppLocale((await searchParams).locale) === "ko";
  return { title: ko ? "kyaa wave | 참여 확인" : "kyaa wave | Participation check", robots: { index: false, follow: false } };
}

export default function KyaaWaveParticipationPage() {
  return <Suspense fallback={<FanRouteSkeleton layout="form" />}><KyaaWaveParticipationScreen /></Suspense>;
}
