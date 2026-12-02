import { createRankingsRouteHandlers } from "@/server/rankings/dependencies";
import { rankingFailure } from "@/server/rankings/routes";
import { publicResponseKey } from "@/server/cache/shared-public-response";
import { sharedHomeRankingAnswers } from "@/server/home/home-public-reads";
export const dynamic = "force-dynamic";
async function answer(request: Request) { try { return await createRankingsRouteHandlers().home(request); } catch (error) { return rankingFailure(error); } }
export async function GET(request: Request) {
  // A request with a token carries "my" values. Without one (the routes' own test for a signed-out reader) the answer depends only on the address,
  // so one task builds it once per 30 s however many home visitors ask (12/02 incident).
  if (request.headers.has("authorization")) return answer(request);
  return sharedHomeRankingAnswers.read(publicResponseKey(request), () => answer(request));
}
