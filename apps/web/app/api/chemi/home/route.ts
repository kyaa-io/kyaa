import { chemiClosedResponse } from "@/server/chemi/dependencies";
import { createFanpageDependencies } from "@/server/fanpage/dependencies";

export const dynamic = "force-dynamic";

export async function GET() {
  const closed = chemiClosedResponse();
  if (closed) return closed;
  const { rpc } = createFanpageDependencies();
  const [participation, shared] = await Promise.all([
    rpc("chemi_participation", {}),
    // 공유한 사람 수를 세지 못하면 그 자리만 비우고 참여자 수는 그대로 돌려준다.
    rpc("chemi_share_participation", {}).catch(() => null),
  ]);
  return Response.json({ participation, shared }, { headers: { "cache-control": "public, max-age=60" } });
}
