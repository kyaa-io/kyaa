import type { NextRequest } from "next/server";
import { redirect } from "next/navigation";
import { parseAppLocale } from "@/i18n/locales";

export const dynamic = "force-dynamic";

/** 랭킹은 홈의 "오늘의 랭킹"에 있다. 예전 주소와 공유 링크는 그 구역으로 보낸다.
 * A route handler, not a page: a redirect thrown inside the segment's loading boundary reaches the browser as a 200 with the redirect inside the stream. */
export function GET(request: NextRequest) {
  redirect(`/?locale=${parseAppLocale(request.nextUrl.searchParams.get("locale"))}#home-ranking`);
}
