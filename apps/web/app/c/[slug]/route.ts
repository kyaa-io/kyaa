import type { NextRequest } from "next/server";
import { notFound } from "next/navigation";
import type { Route } from "next";
import { permanentRedirectTo } from "@/lib/navigation/untyped";
import { parseAppLocale } from "@/i18n/locales";
import { creatorHomeHref, isCreatorHandle } from "@/features/creator/domain/creator-navigation";
import { creatorRafflesHref } from "@/features/benefit/domain/raffle-navigation";
import { sanitizeAuthIntentId } from "@/components/login-intent";

export const dynamic = "force-dynamic";

/** The old creator home address. It is a route handler, not a page: a page here sits inside the segment's loading boundary, and
 * a redirect thrown there reaches the browser as a 200 with the redirect inside the stream. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isCreatorHandle(slug)) notFound();
  const query = new URLSearchParams(request.nextUrl.searchParams);
  // These tabs already lead to a dedicated catalog, not to the home page.
  if (query.get("tab") === "raffles" || query.get("tab") === "benefits") {
    const locale = parseAppLocale(query.get("locale"));
    const intent = sanitizeAuthIntentId(query.get("authIntent"));
    permanentRedirectTo(`${creatorRafflesHref(slug, locale)}${intent ? `&authIntent=${intent}` : ""}` as Route);
  }
  permanentRedirectTo(`${creatorHomeHref(slug)}${query.size ? `?${query}` : ""}` as Route);
}
