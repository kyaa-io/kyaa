import { z } from "zod";
import { readPastEvents } from "@/server/past-events/read-past-events";
import { withWaveAccess } from "@/server/wave/access";

export const dynamic = "force-dynamic";

export const GET = withWaveAccess(async (request: Request) => {
  const locale = z.enum(["ko", "en"]).safeParse(new URL(request.url).searchParams.get("locale") ?? "ko");
  if (!locale.success) return Response.json({ error: { code: "INVALID_QUERY" } }, { status: 400 });
  try {
    return Response.json(await readPastEvents(locale.data, new Date()), {
      headers: { "cache-control": "public, max-age=60, stale-while-revalidate=300" },
    });
  } catch (error) {
    console.error("past-events read failed", error instanceof Error ? error.message : (error as { code?: string })?.code);
    return Response.json({ error: { code: "PAST_EVENTS_UNAVAILABLE" } }, { status: 503, headers: { "cache-control": "no-store" } });
  }
});
