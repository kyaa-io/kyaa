import type { Metadata } from "next";

import { legalLabels, resolveLegalLocale, termsRevision } from "@/components/legal-content";
import { previousTerms } from "@/components/legal-terms-archive";
import { LegalPage } from "@/components/legal-page";
import type { FanLocale } from "@/components/fan-shell/fan-app-shell";

type Props = { searchParams: Promise<{ locale?: string | string[] }> };

function archivedTerms(locale: FanLocale) {
  const document = locale === "ko" ? previousTerms.ko : previousTerms.en;
  return {
    ...document,
    lang: locale === "ko" || locale === "en" ? undefined : "en",
    versionLink: { href: `/terms?locale=${locale}` as const, label: legalLabels[locale].revisedTerms },
  };
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const document = archivedTerms(resolveLegalLocale((await searchParams).locale));
  // 보관본은 검색 결과에 올리지 않는다. 검색은 지금 약관 주소(/terms)로 간다.
  return { title: document.metadataTitle, description: document.metadataDescription, robots: { index: false, follow: true } };
}

export default async function PreviousTermsPage({ searchParams }: Props) {
  const locale = resolveLegalLocale((await searchParams).locale);
  return <LegalPage document={archivedTerms(locale)} documentId="terms" locale={locale} pathname={`/terms/${termsRevision.previousEffectiveDate}`} />;
}
