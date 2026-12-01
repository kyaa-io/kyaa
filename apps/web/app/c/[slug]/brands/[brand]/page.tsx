import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { BrandDetailPage } from "@/features/commerce/ui/brand-pages";
import { CreatorCommerceSeed } from "@/features/commerce/ui/use-creator-commerce";
import { contentPageMetadata } from "@/seo/metadata";
import { loadBrandPage } from "../load-brand-page";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string; brand: string }>; searchParams: Promise<{ locale?: string }> };

async function load(slug: string, brandSlug: string, requested: string | undefined) {
  const page = await loadBrandPage(slug, requested);
  const brand = page.commerce?.brands.find(item => item.slug === brandSlug);
  // A failed server read leaves the answer to the browser's own read.
  if (page.commerce && !brand) notFound();
  return { ...page, brand };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug, brand: brandSlug }, query] = await Promise.all([params, searchParams]);
  const { locale, celebrity, brand } = await load(slug, brandSlug, query.locale);
  const name = brand?.name ?? brandSlug;
  return contentPageMetadata({ path: `/c/${slug}/brands/${brandSlug}`, locale, title: `${name} | ${celebrity.name} | kyaa`, description: brand?.summary.slice(0, 160) || name,
    image: celebrity.image.url, imageAlt: celebrity.image.alt, indexable: true });
}

export default async function CreatorBrandPage({ params, searchParams }: Props) {
  const { slug, brand } = await params;
  const { locale, commerce } = await load(slug, brand, (await searchParams).locale);
  return <FanAppFrame locale={locale} mainId="brand-detail-main"><FanContentContainer as="main" id="brand-detail-main" tabIndex={-1}>
    <CreatorCommerceSeed slug={slug} value={commerce}><BrandDetailPage slug={slug} brandSlug={brand} locale={locale} /></CreatorCommerceSeed>
  </FanContentContainer></FanAppFrame>;
}
