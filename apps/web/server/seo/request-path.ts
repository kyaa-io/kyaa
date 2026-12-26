import { headers } from "next/headers";

/** The address being answered, split into decoded segments ("/c/ifewknow/raffles/abc" → ["c", "ifewknow", "raffles", "abc"]).
 * proxy.ts writes x-byus-pathname on every page request. A layout reads it to see which page it wraps, because a layout never
 * receives the parameters of the segments below it. */
export async function requestPathSegments(): Promise<string[]> {
  const path = (await headers()).get("x-byus-pathname") ?? "";
  return path.split("/").filter(Boolean).map((segment) => {
    try { return decodeURIComponent(segment); } catch { return segment; }
  });
}
