import type { NextRequest } from "next/server";
import { redirect } from "next/navigation";
import { parseAppLocale } from "@/i18n/locales";

export const dynamic = "force-dynamic";

/** A route handler, not a page: a redirect thrown inside the segment's loading boundary reaches the browser as a 200 with the redirect inside the stream. */
export function GET(request: NextRequest) {
  redirect(`/connect/instagram?locale=${parseAppLocale(request.nextUrl.searchParams.get("locale"))}`);
}
