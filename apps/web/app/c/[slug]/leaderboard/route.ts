import type { NextRequest } from "next/server";
import type { Route } from "next";
import { redirectTo } from "@/lib/navigation/untyped";
import { parseAppLocale } from "@/i18n/locales";
import { creatorHomeHref } from "@/features/creator/domain/creator-navigation";

export const dynamic = "force-dynamic";

/** The canonical panel uses the server's membership gate, including direct links. A route handler, not a page: a redirect thrown
 * inside the segment's loading boundary reaches the browser as a 200 with the redirect inside the stream. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  redirectTo(`${creatorHomeHref(encodeURIComponent(slug))}?tab=leaderboard&locale=${parseAppLocale(request.nextUrl.searchParams.get("locale"))}#celebrity-content` as Route);
}
