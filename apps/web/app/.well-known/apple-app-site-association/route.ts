// kyaa has no native app. An explicit empty association tells a phone that still has an old kyaa app to stop opening kyaa.io pages in it.
export const dynamic = "force-static";
export function GET() {
  return Response.json({ applinks: { details: [] } }, { headers: { "Cache-Control": "public, max-age=300" } });
}
