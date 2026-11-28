import { AuthError } from "@/features/auth/domain/auth-errors";
import { LOOP_CREATORS, loopStateSchema } from "@/features/chemi/domain/result-loop";
import { chemiClosedResponse } from "@/server/chemi/dependencies";
import { createFanpageDependencies } from "@/server/fanpage/dependencies";
import { resolveCreatorIds } from "@/server/dukjil/creator-id";
import { getMatchPhotos } from "@/app/chemi/games/match/photos";

export const dynamic = "force-dynamic";
const headers = { "cache-control": "private, no-store" };

/** 결과 끝 '다른 최애 · 다른 콘텐츠' 목록의 표시값. 로그인하지 않았으면 열린 콘텐츠만 알려 준다. */
export async function GET(request: Request) {
  const closed = chemiClosedResponse();
  if (closed) return closed;
  const matchAvailable = Boolean(getMatchPhotos());
  const authorization = request.headers.get("authorization");
  if (!authorization) return Response.json(loopStateSchema.parse({ matchAvailable }), { headers });
  try {
    const { authorize, rpc } = createFanpageDependencies();
    const { appUserId } = await authorize(authorization);
    const creators = await resolveCreatorIds([...LOOP_CREATORS]);
    const mine = await rpc("chemi_result_loop", { p_user: appUserId, p_creators: Object.fromEntries(creators) });
    return Response.json(loopStateSchema.parse({ ...(mine as object), matchAvailable }), { headers });
  } catch (error) {
    const status = error instanceof AuthError ? error.status : 503;
    return Response.json({ error: { code: error instanceof AuthError ? error.code : "CHEMI_UNAVAILABLE" } }, { status, headers });
  }
}
