import type { NextRequest } from "next/server";
import type { Route } from "next";
import { redirectTo } from "@/lib/navigation/untyped";
import { parseAppLocale } from "@/i18n/locales";

export const dynamic = "force-dynamic";

/** 팬 랭킹은 팬페이지의 팬 목록 화면(`?tab=members`)으로 옮겼다. 예전 주소는 그 화면으로 보낸다.
 * A route handler, not a page: a redirect thrown inside the segment's loading boundary reaches the browser as a 200 with the redirect inside the stream. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const locale = parseAppLocale(request.nextUrl.searchParams.get("locale"));
  redirectTo(`/${encodeURIComponent(slug)}?tab=members&people=ranking&locale=${locale}` as Route);
}
