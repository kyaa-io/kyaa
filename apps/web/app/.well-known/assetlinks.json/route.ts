// kyaa has no native app. An empty statement list keeps an old Android app from claiming kyaa.io links.
export const dynamic = "force-static";
export function GET() {
  return Response.json([], { headers: { "Cache-Control": "public, max-age=300" } });
}
