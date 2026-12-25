import type { NextRequest } from "next/server";
import { notFound } from "next/navigation";
import { redirectTo } from "@/lib/navigation/untyped";
import { parseAppLocale } from "@/i18n/locales";
import { boardHref } from "@/features/fanpage/domain/board-navigation";
import { loadSeoCreator } from "@/server/seo/public-content";

export const dynamic = "force-dynamic";

/** A route handler, not a page: a redirect thrown inside the segment's loading boundary reaches the browser as a 200 with the redirect inside the stream. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const locale = parseAppLocale(request.nextUrl.searchParams.get("locale"));
  const celebrity = await loadSeoCreator(slug, locale);
  if (!celebrity) notFound();
  redirectTo(boardHref(celebrity.slug, locale, { source: "fans" }));
}
