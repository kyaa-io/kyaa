import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { isCreatorHandle } from "@/features/creator/domain/creator-navigation";
import { WAVE_FANPAGE_SLUG } from "@/features/fanpage/domain/wave-programs";
import { CreatorPageFrame } from "@/features/groups/ui/group-page-frame";
import { parseAppLocale, toContentLocale } from "@/i18n/locales";
import { loadPublicGroupDetailBySlug, loadPublicGroupHasArtists, loadPublicGroupPostsEmpty } from "@/server/groups/public-detail";
import { loadSeoCreator } from "@/server/seo/public-content";
import { loadCreatorGallerySeeds } from "@/server/fanpage/public-seeds";
import { PublicSeedProvider } from "@/features/fanpage/ui/public-seed";
import { BrandShopSeed } from "@/features/commerce/ui/use-brand-shop";
import { readBrandShopSeed } from "@/server/commerce/seed";
import { creatorFirstLikePrepaint } from "@/server/groups/creator-first-like";
import { CreatorFirstLikePrepaint } from "@/features/groups/ui/creator-first-like-prepaint";

/** 모임 기능이 켜진 페이지의 머리·접속 띠·탭. wave와 기능이 꺼진 경로는 프레임 없이 옛 화면을 그린다. */
export default async function CreatorPageLayout({ params, children }: { params: Promise<{ slug: string }>; children: ReactNode }) {
  const { slug } = await params;
  if (!isCreatorHandle(slug)) notFound();
  if (slug === WAVE_FANPAGE_SLUG || process.env.KYAA_GROUPS_ENABLED !== "true") return children;
  const locale = parseAppLocale((await headers()).get("x-byus-locale"));
  // 홈 갤러리의 공개 읽기도 함께 읽어 첫 HTML에 그림을 넣는다(LCP 후보가 hydration 뒤 조회를 기다리지 않게).
  // 공식몰 상품이 있으면 머리의 탭 줄에 '상품'이 첫 화면부터 있다.
  const [celebrity, detail, gallerySeeds, shopSeed] = await Promise.all([loadSeoCreator(slug, locale), loadPublicGroupDetailBySlug(slug, locale), loadCreatorGallerySeeds(slug, toContentLocale(locale)).catch(() => ({})), readBrandShopSeed(slug)]);
  if (!celebrity) notFound();
  // 비로그인 독자가 받는 공개 상세로 갤러리·머리를 서버 HTML에 그린다. 브라우저는 로그인 확인 뒤 그 사람의 상세로 바꾼다.
  const [publicPostsEmpty, artistTag] = detail ? await Promise.all([loadPublicGroupPostsEmpty(detail.page.id), loadPublicGroupHasArtists(detail.page.id)]) : [false, false];
  const signedIn = (await cookies()).has("privy-session");
  // 비로그인 브라우저의 팬페이지: 첫 그림 전에 인스타·SNS 첫 방문인지 정해, 큰 좋아요 자리가 처음부터 있거나 처음부터 없다.
  const firstLikePrepaint = (detail?.page.kind ?? (celebrity.roles.includes("brand") ? "brand" : "fan")) === "fan" ? await creatorFirstLikePrepaint() : null;
  return <BrandShopSeed slug={slug} value={shopSeed}>{firstLikePrepaint ? <CreatorFirstLikePrepaint script={firstLikePrepaint} /> : null}<CreatorPageFrame firstLikeCandidate={firstLikePrepaint !== null} slug={slug} celebrity={celebrity} celebrityLocale={toContentLocale(locale)} initialDetail={detail ?? undefined} reserveMenu={signedIn} publicPostsEmpty={publicPostsEmpty} artistTag={artistTag}><PublicSeedProvider seeds={gallerySeeds}>{children}</PublicSeedProvider></CreatorPageFrame></BrandShopSeed>;
}
