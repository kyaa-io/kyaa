import type { NextRequest } from "next/server";
import { redirect } from "next/navigation";
import { parseAppLocale } from "@/i18n/locales";

export const dynamic = "force-dynamic";

// New fan page applications all go through group_applications and /admin/groups.
/** A route handler, not a page: a redirect thrown inside the segment's loading boundary reaches the browser as a 200 with the redirect inside the stream. */
export function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const params = new URLSearchParams({ kind: "fan", locale: parseAppLocale(query.get("locale")) });
  const name = query.get("name")?.trim().slice(0, 100);
  if (name) params.set("name", name);
  redirect(`/pages/groups/apply?${params}`);
}
