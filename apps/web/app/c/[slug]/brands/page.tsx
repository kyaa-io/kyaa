import type { Metadata } from "next";
import { FanAppFrame, FanContentContainer } from "@/components/fan-shell/fan-app-shell";
import { BrandListPage } from "@/features/commerce/ui/brand-pages";
import { commerceCopy } from "@/features/commerce/ui/commerce-copy";
import { CreatorCommerceSeed } from "@/features/commerce/ui/use-creator-commerce";
import { contentPageMetadata } from "@/seo/metadata";
import { loadBrandPage } from "./load-brand-page";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ locale?: string }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const { locale, celebrity } = await loadBrandPage(slug, query.locale);
  const title = `${celebrity.name} ${commerceCopy(locale).brands}`;
  return contentPageMetadata({ path: `/c/${slug}/brands`, locale, title: `${title} | kyaa`, description: title, image: celebrity.image.url, imageAlt: celebrity.image.alt, indexable: true });
}

export default async function CreatorBrandsPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { locale, celebrity, commerce } = await loadBrandPage(slug, (await searchParams).locale);
  return <FanAppFrame locale={locale} mainId="brand-list-main"><FanContentContainer as="main" id="brand-list-main" tabIndex={-1}>
    <CreatorCommerceSeed slug={slug} value={commerce}><BrandListPage slug={slug} creatorName={celebrity.name} locale={locale} /></CreatorCommerceSeed>
  </FanContentContainer></FanAppFrame>;
}
