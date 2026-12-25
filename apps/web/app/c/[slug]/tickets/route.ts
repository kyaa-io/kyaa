import type { NextRequest } from "next/server";
import type { Route } from "next";
import { redirectTo } from "@/lib/navigation/untyped";
import { parseAppLocale } from "@/i18n/locales";

export const dynamic = "force-dynamic";

/** The per-creator ticket history is the wallet history on /my/wallet (the 덕질 screen has no history section since the 4차 layout); old links land there.
 * A route handler, not a page: a redirect thrown inside the segment's loading boundary reaches the browser as a 200 with the redirect inside the stream. */
export async function GET(request: NextRequest) {
  redirectTo(`/my/wallet?locale=${parseAppLocale(request.nextUrl.searchParams.get("locale"))}` as Route);
}
