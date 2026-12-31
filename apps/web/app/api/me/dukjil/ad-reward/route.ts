import { adClickRewardEnabled } from "@/features/home/domain/availability";
import { createDukjilRouteHandlers } from "@/server/dukjil/dependencies";
import { dukjilFailure } from "@/server/dukjil/routes";
export const dynamic = "force-dynamic";
// 스위치(KYAA_AD_CLICK_REWARD_ENABLED)가 꺼져 있으면 없는 주소로 답한다: 로그인 확인·DB 호출 없이 지급도 조회도 하지 않는다.
const switchedOff = () => adClickRewardEnabled() ? null : new Response(null, { status: 404, headers: { "cache-control": "private, no-store" } });
export async function GET(request: Request) { try { return switchedOff() ?? await createDukjilRouteHandlers().adRewardToday(request); } catch (error) { return dukjilFailure(error); } }
export async function POST(request: Request) { try { return switchedOff() ?? await createDukjilRouteHandlers().adReward(request); } catch (error) { return dukjilFailure(error); } }
