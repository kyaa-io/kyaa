import type { NextRequest } from "next/server";
import { notFound } from "next/navigation";
import type { Route } from "next";
import { permanentRedirectTo } from "@/lib/navigation/untyped";
import { isCreatorHandle } from "@/features/creator/domain/creator-navigation";

export const dynamic = "force-dynamic";

/** A route handler, not a page: a redirect thrown inside the segment's loading boundary reaches the browser as a 200 with the redirect inside the stream. */
export function GET(request: NextRequest) {
  const values = request.nextUrl.searchParams;
  const creators = values.getAll("creator");
  const slug = creators[0];
  if (creators.length > 1 || (slug !== undefined && !isCreatorHandle(slug))) notFound();
  const query = new URLSearchParams();
  for (const key of new Set(values.keys())) {
    if (key === "creator" || key === "tab") continue;
    for (const item of values.getAll(key)) query.append(key, item);
  }
  const tabs: Record<string, string> = { posts: "board", board: "board", fans: "leaderboard", members: "leaderboard", certifications: "certifications" };
  const requested = values.get("tab");
  const tab = requested === null ? undefined : tabs[requested];
  if (slug && tab) query.set("tab", tab);
  permanentRedirectTo(`${slug ? `/c/${encodeURIComponent(slug)}` : "/pages/groups"}${query.size ? `?${query}` : ""}` as Route);
}
