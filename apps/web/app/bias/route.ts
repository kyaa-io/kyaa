import type { NextRequest } from "next/server";
import { redirect } from "next/navigation";
import { parseAppLocale } from "@/i18n/locales";

export const dynamic = "force-dynamic";

/** A route handler, not a page: a redirect thrown inside the segment's loading boundary reaches the browser as a 200 with the redirect inside the stream. */
export function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const query = new URLSearchParams({ locale: parseAppLocale(params.get("locale")) });
  const [celebrity, ...more] = params.getAll("celebrity");
  if (celebrity !== undefined && more.length === 0) query.set("celebrity", celebrity);
  redirect(`/bias/promotion?${query}`);
}
